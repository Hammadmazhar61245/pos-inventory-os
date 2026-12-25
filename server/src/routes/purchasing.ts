import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb, withTransaction } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { nextSequence } from '../services/sequenceService.js';
import { addSerialsToStock, logInventoryChange } from '../services/inventoryService.js';
import { getLiveLiquidFunds } from '../services/financeService.js';
import { maskAccountNumber } from '../services/cipherService.js';

export const purchasingRouter = Router();

function computeSupplierBalance(db: ReturnType<typeof getDb>, sup: any) {
  const bills = (
    db.prepare(`SELECT COALESCE(SUM(total_amount - upfront_paid_amount), 0) as s FROM purchases WHERE supplier_id = ?`).get(sup.id) as any
  ).s;
  const returns = (
    db.prepare(`SELECT COALESCE(SUM(total_refund_amount), 0) as s FROM purchase_returns WHERE supplier_id = ?`).get(sup.id) as any
  ).s;
  const payments = (
    db.prepare(`SELECT COALESCE(SUM(amount), 0) as s FROM supplier_payments WHERE supplier_id = ?`).get(sup.id) as any
  ).s;

  const opening =
    sup.opening_balance_type === 'Credit'
      ? Number(sup.opening_balance || 0)
      : sup.opening_balance_type === 'Debit'
        ? -Number(sup.opening_balance || 0)
        : 0;

  // Positive = Payable (Credit owed to supplier); Negative = Advance (Debit prepaid)
  const netPayable = opening + Number(bills) - Number(returns) - Number(payments);
  return {
    payable: netPayable > 0 ? netPayable : 0,
    advance: netPayable < 0 ? Math.abs(netPayable) : 0,
    net: netPayable,
  };
}

// Suppliers & Balances (active by default, optional includeArchived)
purchasingRouter.get('/suppliers', requireAuth, (req, res) => {
  const db = getDb();
  const includeArchived = req.query.includeArchived === 'true';
  const rows = db
    .prepare(`SELECT * FROM suppliers ${includeArchived ? '' : 'WHERE is_archived = 0'} ORDER BY name COLLATE NOCASE ASC`)
    .all() as any[];

  const enriched = rows.map((s) => {
    const bal = computeSupplierBalance(db, s);
    return {
      id: s.id,
      name: s.name,
      brandId: s.brand_id,
      brandName: s.brand_name || '',
      contactPerson: s.contact_person || '',
      phone: s.phone || '',
      email: s.email || '',
      address: s.address || '',
      openingBalance: Number(s.opening_balance || 0),
      openingBalanceType: s.opening_balance_type || 'None',
      payableBalance: bal.payable,
      advanceBalance: bal.advance,
      netBalance: bal.net,
      isArchived: Boolean(s.is_archived),
      createdAt: s.created_at,
    };
  });

  const kpis = {
    totalSuppliers: enriched.filter((s) => !s.isArchived).length,
    payableTotal: enriched.reduce((a, s) => a + s.payableBalance, 0),
    advanceTotal: enriched.reduce((a, s) => a + s.advanceBalance, 0),
    totalPurchasesCount: (db.prepare('SELECT COUNT(*) as c FROM purchases').get() as any).c,
    totalPurchasesValue: (db.prepare('SELECT COALESCE(SUM(total_amount), 0) as s FROM purchases').get() as any).s,
  };

  res.json({ items: enriched, kpis });
});

purchasingRouter.post('/suppliers', requireAuth, (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Supplier name is required' });
    return;
  }
  const db = getDb();
  const id = `sup-${Date.now()}-${crypto.randomUUID().slice(0, 4)}`;
  const createdAt = new Date().toISOString().slice(0, 10);
  db.prepare(`
    INSERT INTO suppliers (
      id, name, brand_name, contact_person, phone, email, address,
      opening_balance, opening_balance_type, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    name,
    String(b.brandName || ''),
    b.contactPerson || null,
    b.phone || null,
    b.email || null,
    b.address || null,
    Number(b.openingBalance || 0),
    String(b.openingBalanceType || 'None'),
    createdAt
  );
  res.status(201).json({ id, name, createdAt });
});

purchasingRouter.put('/suppliers/:id', requireAuth, (req, res) => {
  const db = getDb();
  const cur = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(String(req.params.id)) as any;
  if (!cur) {
    res.status(404).json({ error: 'Supplier not found' });
    return;
  }
  const b = req.body || {};
  db.prepare(`
    UPDATE suppliers SET name = ?, brand_name = ?, contact_person = ?, phone = ?, email = ?,
      address = ?, opening_balance = ?, opening_balance_type = ?
    WHERE id = ?
  `).run(
    b.name ?? cur.name,
    b.brandName ?? cur.brand_name,
    b.contactPerson ?? cur.contact_person,
    b.phone ?? cur.phone,
    b.email ?? cur.email,
    b.address ?? cur.address,
    b.openingBalance !== undefined ? Number(b.openingBalance) : cur.opening_balance,
    b.openingBalanceType ?? cur.opening_balance_type,
    cur.id
  );
  res.json({ ok: true });
});

purchasingRouter.delete('/suppliers/:id', requireAuth, (req, res) => {
  const db = getDb();
  // Soft-archive so historical Purchase Ledger never loses referential integrity!
  db.prepare('UPDATE suppliers SET is_archived = 1 WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});

// Purchase History
purchasingRouter.get('/orders', requireAuth, (req, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim();
  const supplierId = String(req.query.supplierId || '').trim();
  const status = String(req.query.status || '').trim();
  const startDate = String(req.query.startDate || '').trim();
  const endDate = String(req.query.endDate || '').trim();

  const where: string[] = ['1=1'];
  const params: any[] = [];
  if (search) {
    const like = `%${search}%`;
    where.push('(purchase_number LIKE ? OR bill_number LIKE ? OR builty_number LIKE ? OR builty_company LIKE ? OR supplier_name LIKE ? OR items_json LIKE ?)');
    params.push(like, like, like, like, like, like);
  }
  if (supplierId && supplierId !== 'all') {
    where.push('supplier_id = ?');
    params.push(supplierId);
  }
  if (status && status !== 'all') {
    where.push('payment_status = ?');
    params.push(status);
  }
  if (startDate) {
    where.push('date >= ?');
    params.push(startDate);
  }
  if (endDate) {
    where.push('date <= ?');
    params.push(endDate);
  }

  const rows = db
    .prepare(`SELECT * FROM purchases WHERE ${where.join(' AND ')} ORDER BY timestamp DESC`)
    .all(...params) as any[];

  res.json(
    rows.map((p) => ({
      id: p.id,
      purchaseNumber: p.purchase_number,
      billNumber: p.bill_number,
      builtyNumber: p.builty_number,
      builtyCompany: p.builty_company,
      supplierId: p.supplier_id,
      supplierName: p.supplier_name,
      brandName: p.brand_name,
      date: p.date,
      purchaseDate: p.purchase_date,
      items: JSON.parse(p.items_json || '[]'),
      totalAmount: Number(p.total_amount || 0),
      upfrontPaidAmount: Number(p.upfront_paid_amount || 0),
      paidAmount: Number(p.paid_amount || 0),
      remainingBalance: Number(p.remaining_balance || 0),
      paymentMethod: p.payment_method,
      paymentStatus: p.payment_status,
      bankName: p.bank_name,
      bankAccountMasked: p.bank_account_masked,
      notes: p.notes || '',
      timestamp: p.timestamp,
    }))
  );
});

// Create New Purchase Intake (with Builty # & Builty Co., Serial Intake, Cost Update, Credit/Cash/Cheque/Online)
purchasingRouter.post('/orders', requireAuth, (req, res) => {
  const b = req.body || {};
  const items: any[] = Array.isArray(b.items) ? b.items : [];
  if (items.length === 0) {
    res.status(400).json({ error: 'Add at least one product to the purchase order' });
    return;
  }

  const db = getDb();
  const created = withTransaction(db, () => {
    const purNo = nextSequence(db, 'PUR', 'PUR', { includeYear: true, padLength: 4 });
    const purId = `pur-${Date.now()}-${crypto.randomUUID().slice(0, 4)}`;
    const now = Date.now();
    const date = String(b.purchaseDate || b.date || new Date().toISOString().slice(0, 10));

    const sup = b.supplierId ? (db.prepare('SELECT * FROM suppliers WHERE id = ?').get(b.supplierId) as any) : null;
    const supplierName = String(sup?.name || b.supplierName || 'WALKING SELLER');
    const brandName = String(b.brandName || sup?.brand_name || items[0]?.brand || '');

    let totalAmount = 0;
    const processedItems: any[] = [];

    for (const it of items) {
      const qty = Math.max(1, Number(it.quantity || 1));
      const costPrice = Math.max(0, Number(it.costPrice || 0));
      const lineTotal = Number((qty * costPrice).toFixed(2));
      totalAmount += lineTotal;

      const serials: string[] = Array.isArray(it.serialNumbers)
        ? it.serialNumbers.map((x: any) => String(x || '').trim()).filter(Boolean)
        : [];

      const prod = it.productId ? (db.prepare('SELECT * FROM products WHERE id = ?').get(it.productId) as any) : null;
      if (prod) {
        const beforeStock = Number(prod.stock || 0);
        if (serials.length > 0) {
          addSerialsToStock(db, prod.id, serials, purId);
        } else {
          db.prepare('UPDATE products SET stock = stock + ?, updated_at = datetime(\'now\') WHERE id = ?').run(qty, prod.id);
        }

        if (costPrice > 0) {
          db.prepare('UPDATE products SET cost_price = ?, supplier_id = ?, supplier_name = ? WHERE id = ?').run(
            costPrice,
            sup?.id || b.supplierId || prod.supplier_id,
            supplierName,
            prod.id
          );
        }
        if (it.sellingPrice && Number(it.sellingPrice) > 0) {
          db.prepare('UPDATE products SET price = ? WHERE id = ?').run(Number(it.sellingPrice), prod.id);
        }

        logInventoryChange(db, {
          action: 'Purchase Intake',
          productId: prod.id,
          productName: prod.name,
          previousValue: String(beforeStock),
          newValue: String(beforeStock + qty),
          reason: `Purchased from ${supplierName}${serials.length ? ` (Serials/Barcodes: ${serials.slice(0, 5).join(', ')}${serials.length > 5 ? '...' : ''})` : ''}`,
          actorName: req.user?.name || 'Admin',
        });
      }

      processedItems.push({
        productId: prod?.id || it.productId || null,
        productName: String(it.productName || prod?.name || 'Item'),
        barcode: serials[0] || String(it.barcode || prod?.barcode || ''),
        brand: String(it.brand || prod?.brand || ''),
        category: String(it.category || prod?.category || ''),
        quantity: qty,
        costPrice,
        sellingPrice: Number(it.sellingPrice ?? prod?.price ?? 0),
        totalCost: lineTotal,
        serialNumbers: serials,
      });
    }

    const finalTotal = b.totalAmount !== undefined && Number(b.totalAmount) > 0 ? Number(b.totalAmount) : totalAmount;
    const paymentMethod = String(b.paymentMethod || 'Credit');
    const paidAmount = Math.min(finalTotal, Math.max(0, Number(b.paidAmount || 0)));
    const remaining = Math.max(0, finalTotal - paidAmount);
    const paymentStatus = remaining <= 0 ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Credit';

    let bankId = null;
    let bankName = null;
    let bankAccountId = b.bankAccountId || null;
    let bankAccountMasked = null;
    if (paymentMethod === 'Online' && bankAccountId && paidAmount > 0) {
      const acc = db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(bankAccountId) as any;
      if (acc) {
        bankId = acc.bank_id;
        bankName = acc.bank_name;
        bankAccountMasked = maskAccountNumber(acc.account_number, acc.account_title);
        db.prepare('UPDATE bank_accounts SET current_balance = current_balance - ? WHERE id = ?').run(paidAmount, bankAccountId);
      }
    }

    db.prepare(`
      INSERT INTO purchases (
        id, purchase_number, bill_number, builty_number, builty_company, supplier_id,
        supplier_name, brand_name, date, purchase_date, items_json, total_amount,
        upfront_paid_amount, paid_amount, remaining_balance, payment_method, payment_status,
        bank_id, bank_name, bank_account_id, bank_account_masked, notes, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      purId,
      purNo,
      String(b.billNumber || ''),
      String(b.builtyNumber || ''),
      String(b.builtyCompany || ''),
      sup?.id || b.supplierId || null,
      supplierName,
      brandName,
      date,
      date,
      JSON.stringify(processedItems),
      finalTotal,
      paidAmount,
      paidAmount,
      remaining,
      paymentMethod,
      paymentStatus,
      bankId,
      bankName,
      bankAccountId,
      bankAccountMasked,
      String(b.notes || ''),
      now
    );

    return { id: purId, purchaseNumber: purNo, totalAmount: finalTotal, paidAmount, remainingBalance: remaining, paymentStatus };
  });

  res.status(201).json(created);
});

// Return a Purchase Order back to Supplier (PR-YYYY-NNNN)
purchasingRouter.post('/orders/:id/return', requireAuth, (req, res) => {
  const db = getDb();
  const pur = db.prepare('SELECT * FROM purchases WHERE id = ?').get(String(req.params.id)) as any;
  if (!pur) {
    res.status(404).json({ error: 'Purchase order not found' });
    return;
  }
  if (pur.payment_status === 'Returned') {
    res.status(400).json({ error: 'Purchase order is already returned' });
    return;
  }

  const created = withTransaction(db, () => {
    const items: any[] = JSON.parse(pur.items_json || '[]');
    const prNo = nextSequence(db, 'PR', 'PR', { includeYear: true, padLength: 4 });
    const now = Date.now();
    const today = new Date().toISOString().slice(0, 10);

    for (const it of items) {
      if (!it.productId) continue;
      const prod = db.prepare('SELECT stock, name FROM products WHERE id = ?').get(it.productId) as any;
      if (!prod) continue;
      const qty = Number(it.quantity || 0);
      const serials: string[] = Array.isArray(it.serialNumbers) ? it.serialNumbers : [];
      if (serials.length > 0) {
        const delStmt = db.prepare(`UPDATE product_serials SET status = 'RETURNED' WHERE product_id = ? AND serial_code = ? AND status = 'IN_STOCK'`);
        for (const s of serials) delStmt.run(it.productId, s);
      }
      const nextStock = Math.max(0, Number(prod.stock) - qty);
      db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(nextStock, it.productId);
      logInventoryChange(db, {
        action: 'Purchase Return',
        productId: it.productId,
        productName: prod.name,
        previousValue: String(prod.stock),
        newValue: String(nextStock),
        reason: `Returned to ${pur.supplier_name} (${prNo})`,
        actorName: req.user?.name || 'Admin',
      });
    }

    db.prepare(`UPDATE purchases SET payment_status = 'Returned', remaining_balance = 0 WHERE id = ?`).run(pur.id);
    db.prepare(`
      INSERT INTO purchase_returns (
        id, return_number, purchase_id, purchase_number, supplier_id, supplier_name,
        items_json, total_refund_amount, resolution_method, reason, date, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `pr-${now}`,
      prNo,
      pur.id,
      pur.purchase_number,
      pur.supplier_id,
      pur.supplier_name,
      pur.items_json,
      Number(pur.total_amount || 0),
      String(req.body?.resolutionMethod || 'Supplier Balance'),
      String(req.body?.reason || 'Return to Supplier'),
      today,
      now
    );

    return { returnNumber: prNo, totalRefundAmount: Number(pur.total_amount || 0) };
  });

  res.status(201).json(created);
});

// Unified Purchase Ledger (Bills + Returns + Supplier Payments)
purchasingRouter.get('/ledger', requireAuth, (req, res) => {
  const db = getDb();
  const supplierId = String(req.query.supplierId || '').trim();
  const brand = String(req.query.brand || '').trim();
  const type = String(req.query.type || '').trim();
  const search = String(req.query.search || '').trim().toLowerCase();
  const startDate = String(req.query.startDate || '').trim();
  const endDate = String(req.query.endDate || '').trim();

  const entries: any[] = [];

  for (const p of db.prepare('SELECT * FROM purchases').all() as any[]) {
    const items = JSON.parse(p.items_json || '[]');
    const builty = p.builty_number ? `[Builty #${p.builty_number}${p.builty_company ? ` (${p.builty_company})` : ''}] ` : '';
    const itemDesc = items.map((i: any) => `${i.productName} ×${i.quantity}`).join(', ');
    entries.push({
      id: `pl-pur-${p.id}`,
      date: p.date,
      timestamp: p.timestamp,
      type: 'Purchase Bill',
      voucherNumber: `PO #${p.purchase_number}${p.bill_number ? ` (Bill: ${p.bill_number})` : ''}`,
      supplierId: p.supplier_id,
      supplierName: p.supplier_name,
      brandName: p.brand_name || '',
      particulars: `${builty}${itemDesc} · Mode: ${p.payment_method}`,
      billDebit: Number(p.total_amount || 0),
      returnCredit: 0,
      paymentCredit: Number(p.upfront_paid_amount || 0),
    });
  }

  for (const pr of db.prepare('SELECT * FROM purchase_returns').all() as any[]) {
    entries.push({
      id: `pl-pr-${pr.id}`,
      date: pr.date,
      timestamp: pr.timestamp,
      type: 'Purchase Return',
      voucherNumber: `PR #${pr.return_number} (PO #${pr.purchase_number})`,
      supplierId: pr.supplier_id,
      supplierName: pr.supplier_name,
      brandName: '',
      particulars: `${pr.reason} · Mode: ${pr.resolution_method}`,
      billDebit: 0,
      returnCredit: Number(pr.total_refund_amount || 0),
      paymentCredit: 0,
    });
  }

  for (const sp of db.prepare('SELECT * FROM supplier_payments').all() as any[]) {
    entries.push({
      id: `pl-spv-${sp.id}`,
      date: sp.date,
      timestamp: new Date(sp.created_at || sp.date).getTime() || Date.now(),
      type: 'Supplier Payment',
      voucherNumber: `SPV #${sp.voucher_number}`,
      supplierId: sp.supplier_id,
      supplierName: sp.supplier_name,
      brandName: '',
      particulars: `${sp.notes || 'Balance clearance payment'} · Mode: ${sp.payment_method} Payment`,
      billDebit: 0,
      returnCredit: 0,
      paymentCredit: Number(sp.amount || 0),
    });
  }

  const filtered = entries
    .filter((e) => {
      if (supplierId && supplierId !== 'all' && e.supplierId !== supplierId) return false;
      if (brand && brand !== 'all' && !String(e.brandName).toLowerCase().includes(brand.toLowerCase())) return false;
      if (type && type !== 'all' && e.type !== type) return false;
      if (startDate && e.date < startDate) return false;
      if (endDate && e.date > endDate) return false;
      if (search && !`${e.voucherNumber} ${e.supplierName} ${e.particulars}`.toLowerCase().includes(search)) return false;
      return true;
    })
    .sort((a, b) => a.timestamp - b.timestamp);

  let running = 0;
  let totalBills = 0;
  let totalReturns = 0;
  let totalPaid = 0;
  const withRunning = filtered.map((e, i) => {
    totalBills += e.billDebit;
    totalReturns += e.returnCredit;
    totalPaid += e.paymentCredit;
    running += e.billDebit - e.returnCredit - e.paymentCredit;
    return { ...e, index: i + 1, runningBalance: running };
  });

  res.json({
    items: withRunning,
    summary: {
      totalBills,
      totalReturns,
      totalPaid,
      netBalance: totalBills - totalReturns - totalPaid,
    },
  });
});

// Supplier Payments & Vouchers (SPV-YYYY-NNNN)
purchasingRouter.get('/payments', requireAuth, (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM supplier_payments ORDER BY date DESC, rowid DESC').all();
  const funds = getLiveLiquidFunds(db);
  res.json({ items: rows, funds });
});

purchasingRouter.post('/payments', requireAuth, (req, res) => {
  const b = req.body || {};
  const supplierId = String(b.supplierId || '').trim();
  const amount = Number(b.amount || 0);
  if (!supplierId || amount <= 0) {
    res.status(400).json({ error: 'Supplier and positive payment amount are required' });
    return;
  }

  const db = getDb();
  const sup = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(supplierId) as any;
  if (!sup) {
    res.status(404).json({ error: 'Supplier not found' });
    return;
  }

  const method = String(b.paymentMethod || 'Cash');
  const funds = getLiveLiquidFunds(db);
  if (method === 'Cash' && amount > funds.cashAvailable) {
    res.status(400).json({ error: `Insufficient Cash in Drawer (Available: PKR ${funds.cashAvailable.toLocaleString()})` });
    return;
  }

  const created = withTransaction(db, () => {
    const prevBal = computeSupplierBalance(db, sup).net;
    const voucherNo = nextSequence(db, 'SPV', 'SPV', { includeYear: true, padLength: 4 });
    const id = `spv-${Date.now()}`;
    const date = String(b.date || new Date().toISOString().slice(0, 10));

    let bankId = null;
    let bankName = null;
    let bankAccountId = b.bankAccountId || null;
    let bankAccountMasked = null;
    if (method === 'Online' && bankAccountId) {
      const acc = db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(bankAccountId) as any;
      if (acc) {
        bankId = acc.bank_id;
        bankName = acc.bank_name;
        bankAccountMasked = maskAccountNumber(acc.account_number, acc.account_title);
        db.prepare('UPDATE bank_accounts SET current_balance = current_balance - ? WHERE id = ?').run(amount, bankAccountId);
      }
    }

    const newBal = prevBal - amount;
    db.prepare(`
      INSERT INTO supplier_payments (
        id, voucher_number, date, payment_time, supplier_id, supplier_name, amount, payment_method,
        bank_id, bank_name, bank_account_id, bank_account_masked, reference_number, cheque_date,
        notes, previous_balance, new_balance
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      voucherNo,
      date,
      String(b.paymentTime || ''),
      sup.id,
      sup.name,
      amount,
      method,
      bankId,
      bankName,
      bankAccountId,
      bankAccountMasked,
      b.referenceNumber || null,
      b.chequeDate || null,
      b.notes || null,
      prevBal,
      newBal
    );

    return { id, voucherNumber: voucherNo, supplierName: sup.name, amount, previousBalance: prevBal, newBalance: newBal };
  });

  res.status(201).json(created);
});
