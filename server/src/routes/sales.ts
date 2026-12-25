import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb, withTransaction } from '../db/database.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { nextSequence } from '../services/sequenceService.js';
import { consumeStockForSale, logInventoryChange, restoreStockFromReturn } from '../services/inventoryService.js';
import { maskAccountNumber } from '../services/cipherService.js';

export const salesRouter = Router();

function formatSale(row: any) {
  let items: any[] = [];
  let splitPayments: any[] | undefined;
  let returnedItemsLog: any[] | undefined;
  try {
    items = JSON.parse(row.items_json || '[]');
  } catch {
    items = [];
  }
  try {
    if (row.split_payments_json) splitPayments = JSON.parse(row.split_payments_json);
  } catch {
    splitPayments = undefined;
  }
  try {
    if (row.returned_items_log_json) returnedItemsLog = JSON.parse(row.returned_items_log_json);
  } catch {
    returnedItemsLog = undefined;
  }

  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    billNumber: row.bill_number,
    date: row.date,
    timestamp: row.timestamp,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    cashierName: row.cashier_name,
    subtotal: Number(row.subtotal || 0),
    discountTotal: Number(row.discount_total || 0),
    taxRate: Number(row.tax_rate || 0),
    taxAmount: Number(row.tax_amount || 0),
    originalGrandTotal: Number(row.original_grand_total || row.grand_total || 0),
    grandTotal: Number(row.grand_total || 0),
    paymentMethod: row.payment_method,
    splitPayments,
    bankId: row.bank_id,
    bankName: row.bank_name,
    bankAccountId: row.bank_account_id,
    bankAccountMasked: row.bank_account_masked,
    upfrontPaidAmount: Number(row.upfront_paid_amount || 0),
    paidAmount: Number(row.paid_amount || 0),
    creditAmount: Number(row.credit_amount || 0),
    creditDueDate: row.credit_due_date,
    creditStatus: row.credit_status,
    replacedInvoiceId: row.replaced_invoice_id,
    returnStatus: row.return_status,
    returnedAmount: Number(row.returned_amount || 0),
    returnedItemsLog,
    items,
    notes: row.notes || '',
  };
}

// Customers list & quick-add (used in POS Terminal, Quotations, Security Register, Repair Lab)
salesRouter.get('/customers', requireAuth, (req, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim();
  const where = search ? 'WHERE name LIKE ? OR phone LIKE ?' : '';
  const params = search ? [`%${search}%`, `%${search}%`] : [];
  const rows = db
    .prepare(
      `SELECT id, name, phone, email, address, orders_count as ordersCount,
              total_spent as totalSpent, credit_balance as creditBalance, created_at as createdAt
       FROM customers ${where}
       ORDER BY name COLLATE NOCASE ASC LIMIT 300`
    )
    .all(...params);
  res.json(rows);
});

salesRouter.post('/customers', requireAuth, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const address = String(req.body?.address || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Customer name is required' });
    return;
  }
  const db = getDb();
  const id = `cust-${Date.now()}-${crypto.randomUUID().slice(0, 4)}`;
  const createdAt = new Date().toISOString().slice(0, 10);
  db.prepare(
    `INSERT INTO customers (id, name, phone, address, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run(id, name, phone, address, createdAt);
  res.status(201).json({ id, name, phone, address, ordersCount: 0, totalSpent: 0, creditBalance: 0, createdAt });
});

// List Sale History with date presets, barcode/serial/invoice search, hideReturned filter, KPIs
salesRouter.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim();
  const startDate = String(req.query.startDate || '').trim();
  const endDate = String(req.query.endDate || '').trim();
  const paymentMethod = String(req.query.paymentMethod || '').trim();
  const hideReturned = req.query.hideReturned === 'true';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(500, Math.max(1, Number(req.query.limit || 50)));
  const offset = (page - 1) * limit;

  const where: string[] = ['1=1'];
  const params: any[] = [];
  if (search) {
    const like = `%${search}%`;
    where.push(
      `(invoice_number LIKE ? OR bill_number LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ? OR items_json LIKE ?)`
    );
    params.push(like, like, like, like, like);
  }
  if (startDate) {
    where.push('date >= ?');
    params.push(startDate);
  }
  if (endDate) {
    where.push('date <= ?');
    params.push(endDate);
  }
  if (paymentMethod && paymentMethod !== 'all') {
    where.push('payment_method = ?');
    params.push(paymentMethod);
  }
  if (hideReturned) {
    where.push(`return_status != 'Returned' AND grand_total > 0`);
  }

  const whereSql = where.join(' AND ');
  const allMatched = db.prepare(`SELECT * FROM sales WHERE ${whereSql} ORDER BY timestamp DESC`).all(...params) as any[];
  const total = allMatched.length;

  let totalRevenue = 0;
  let totalItemsSold = 0;
  for (const s of allMatched) {
    totalRevenue += Number(s.grand_total || 0);
    const items = (() => {
      try {
        return JSON.parse(s.items_json || '[]');
      } catch {
        return [];
      }
    })();
    for (const it of items) {
      const netQty = Math.max(0, Number(it.quantity || 0) - Number(it.returnedQuantity || 0));
      totalItemsSold += hideReturned ? netQty : Number(it.quantity || 0);
    }
  }

  const paged = allMatched.slice(offset, offset + limit).map(formatSale);

  res.json({
    items: paged,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    kpis: {
      invoicesCount: total,
      totalRevenue,
      itemsSold: totalItemsSold,
      avgTicket: total > 0 ? totalRevenue / total : 0,
    },
  });
});

salesRouter.get('/:id', requireAuth, (req, res) => {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM sales WHERE id = ? OR invoice_number = ?')
    .get(String(req.params.id), String(req.params.id)) as any;
  if (!row) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }
  res.json(formatSale(row));
});

// Atomic POS Sale Creation (supports Cash, Card, Online, Credit/Udhar, Replace/Trade-In, Split Payment)
salesRouter.post('/', requireAuth, requirePermission('pos', 'createSale'), (req, res) => {
  const b = req.body || {};
  const rawItems: any[] = Array.isArray(b.items) ? b.items : [];
  if (rawItems.length === 0) {
    res.status(400).json({ error: 'Cart cannot be empty' });
    return;
  }

  const db = getDb();
  const settings = db.prepare('SELECT invoice_prefix, bill_prefix, tax_rate FROM store_settings WHERE id = 1').get() as any;

  const paymentMethod: string = String(b.paymentMethod || 'Cash');
  const discountTotal = Math.max(0, Number(b.discountTotal || 0));
  const taxRate = b.taxRate !== undefined ? Number(b.taxRate) : Number(settings?.tax_rate || 0);

  let subtotal = 0;
  for (const it of rawItems) {
    const qty = Math.max(0.01, Number(it.quantity || 1));
    const unitPrice = Math.max(0, Number(it.sellingPrice ?? it.price ?? 0));
    const lineDisc = Math.max(0, Number(it.discountAmount || 0));
    subtotal += Math.max(0, qty * unitPrice - lineDisc);
  }
  const afterDiscount = Math.max(0, subtotal - discountTotal);
  const taxAmount = Number(((afterDiscount * taxRate) / 100).toFixed(2));
  const grandTotal = Number((afterDiscount + taxAmount).toFixed(2));

  // Validate Split Payment exact match
  let splitPayments: Array<{ method: string; amount: number }> | null = null;
  if (paymentMethod === 'Split') {
    const parsedSplits: Array<{ method: string; amount: number }> = Array.isArray(b.splitPayments) ? b.splitPayments : [];
    const splitSum = parsedSplits.reduce((acc, s) => acc + Number(s.amount || 0), 0);
    if (parsedSplits.length < 2 || Math.abs(splitSum - grandTotal) > 0.01) {
      res.status(400).json({
        error: `Split payment total (${splitSum}) must exactly match Grand Total (${grandTotal})`,
      });
      return;
    }
    splitPayments = parsedSplits;
  }

  // Validate Credit (Udhar)
  const upfrontPaid =
    paymentMethod === 'Credit'
      ? Math.min(grandTotal, Math.max(0, Number(b.upfrontPaidAmount || 0)))
      : grandTotal;
  const creditAmount = paymentMethod === 'Credit' ? Math.max(0, grandTotal - upfrontPaid) : 0;
  const creditStatus =
    paymentMethod === 'Credit' ? (creditAmount <= 0 ? 'Paid' : 'Unpaid') : 'None';

  const result = withTransaction(db, () => {
    const invPrefix = settings?.invoice_prefix || 'INV';
    const billPrefix = settings?.bill_prefix || 'BILL';
    const invoiceNumber = nextSequence(db, 'INV', invPrefix, { includeYear: false, padLength: 6 });
    const billNumber = nextSequence(db, 'BILL', billPrefix, { includeYear: false, padLength: 6 });
    const saleId = `sale-${Date.now()}-${crypto.randomUUID().slice(0, 4)}`;
    const now = Date.now();
    const saleDate = String(b.date || new Date().toISOString().slice(0, 10));

    // Resolve bank account details if Online or Split includes Online
    let bankId: string | null = b.bankId || null;
    let bankName: string | null = b.bankName || null;
    let bankAccountId: string | null = b.bankAccountId || null;
    let bankAccountMasked: string | null = b.bankAccountMasked || null;

    if (bankAccountId) {
      const acc = db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(bankAccountId) as any;
      if (acc) {
        bankId = acc.bank_id;
        bankName = acc.bank_name;
        bankAccountMasked = maskAccountNumber(acc.account_number, acc.account_title);
      }
    }

    const processedItems: any[] = [];
    const serialsByItem: string[][] = [];
    const insertSaleItem = db.prepare(`
      INSERT INTO sale_items (
        id, sale_id, product_id, product_name, barcode, serials_json, quantity, returned_quantity,
        cost_price, actual_price, selling_price, discount_percent, discount_amount, final_price,
        have_warranty, warranty_period_type, warranty_period_value, return_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'None')
    `);

    rawItems.forEach((it) => {
      const qty = Math.max(0.01, Number(it.quantity || 1));
      const prod = it.productId
        ? (db.prepare('SELECT * FROM products WHERE id = ?').get(it.productId) as any)
        : null;
      const requestedSerials: string[] = Array.isArray(it.selectedBarcodes)
        ? it.selectedBarcodes
        : it.barcode
          ? String(it.barcode)
              .split(',')
              .map((x: string) => x.trim())
              .filter(Boolean)
          : [];

      const consumedSerials = prod
        ? consumeStockForSale(db, prod.id, qty, requestedSerials, saleId)
        : requestedSerials;

      const unitPrice = Number(it.sellingPrice ?? it.price ?? prod?.price ?? 0);
      const actualPrice = Number(it.actualPrice ?? prod?.price ?? unitPrice);
      const lineDisc = Number(it.discountAmount || 0);
      const finalPrice = Math.max(0, qty * unitPrice - lineDisc);
      const barcodeStr = consumedSerials.length > 0 ? consumedSerials.join(', ') : String(it.barcode || prod?.barcode || '');

      const processed = {
        productId: prod?.id || it.productId || null,
        productName: String(it.productName || prod?.name || 'Custom Item'),
        barcode: barcodeStr,
        selectedBarcodes: consumedSerials,
        quantity: qty,
        costPrice: Number(prod?.cost_price ?? it.costPrice ?? 0),
        actualPrice,
        sellingPrice: unitPrice,
        discountPercent: actualPrice > 0 ? Number(((lineDisc / (actualPrice * qty)) * 100).toFixed(2)) : 0,
        discountAmount: lineDisc,
        finalPrice,
        haveWarranty: Boolean(it.haveWarranty ?? prod?.have_warranty),
        warrantyPeriodType: String(it.warrantyPeriodType || prod?.warranty_period_type || 'year'),
        warrantyPeriodValue: Number(it.warrantyPeriodValue ?? prod?.warranty_period_value ?? 0),
        returnedQuantity: 0,
        returnStatus: 'None',
      };
      processedItems.push(processed);
      serialsByItem.push(consumedSerials);

      if (prod) {
        logInventoryChange(db, {
          action: 'Sale',
          productId: prod.id,
          productName: prod.name,
          previousValue: String(prod.stock),
          newValue: String(Math.max(0, Number(prod.stock) - qty)),
          reason: `Sold via ${invoiceNumber}${consumedSerials.length ? ` (SN: ${consumedSerials.join(', ')})` : ''}`,
          actorName: req.user?.name || 'Admin',
        });
      }
    });

    // Insert parent sale row FIRST so sale_items FK constraint succeeds
    db.prepare(`
      INSERT INTO sales (
        id, invoice_number, bill_number, date, timestamp, customer_id, customer_name, customer_phone,
        cashier_name, subtotal, discount_total, tax_rate, tax_amount, original_grand_total, grand_total,
        payment_method, split_payments_json, bank_id, bank_name, bank_account_id, bank_account_masked,
        upfront_paid_amount, paid_amount, credit_amount, credit_due_date, credit_status,
        replaced_invoice_id, return_status, returned_amount, items_json, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'None', 0, ?, ?)
    `).run(
      saleId,
      invoiceNumber,
      billNumber,
      saleDate,
      now,
      b.customerId || null,
      String(b.customerName || 'Walk-In Customer'),
      String(b.customerPhone || ''),
      req.user?.name || 'Admin',
      subtotal,
      discountTotal,
      taxRate,
      taxAmount,
      grandTotal,
      grandTotal,
      paymentMethod,
      splitPayments ? JSON.stringify(splitPayments) : null,
      bankId,
      bankName,
      bankAccountId,
      bankAccountMasked,
      upfrontPaid,
      upfrontPaid,
      creditAmount,
      b.creditDueDate || null,
      creditStatus,
      b.replacedInvoiceId || null,
      JSON.stringify(processedItems),
      String(b.notes || '')
    );

    processedItems.forEach((processed, idx) => {
      insertSaleItem.run(
        `si-${saleId}-${idx}`,
        saleId,
        processed.productId,
        processed.productName,
        processed.barcode,
        JSON.stringify(serialsByItem[idx]),
        processed.quantity,
        processed.costPrice,
        processed.actualPrice,
        processed.sellingPrice,
        processed.discountPercent,
        processed.discountAmount,
        processed.finalPrice,
        processed.haveWarranty ? 1 : 0,
        processed.warrantyPeriodType,
        processed.warrantyPeriodValue
      );
    });

    // Update Bank Account balance if Online or Split Online
    if (bankAccountId) {
      let onlinePortion = 0;
      if (paymentMethod === 'Online') onlinePortion = grandTotal;
      else if (paymentMethod === 'Split' && splitPayments) {
        onlinePortion = splitPayments
          .filter((sp) => String(sp.method).toLowerCase() === 'online')
          .reduce((a, sp) => a + Number(sp.amount || 0), 0);
      }
      if (onlinePortion > 0) {
        db.prepare('UPDATE bank_accounts SET current_balance = current_balance + ? WHERE id = ?').run(
          onlinePortion,
          bankAccountId
        );
      }
    }

    // Update customer metrics if linked
    if (b.customerId) {
      db.prepare(
        `UPDATE customers SET orders_count = orders_count + 1, total_spent = total_spent + ?, credit_balance = credit_balance + ? WHERE id = ?`
      ).run(grandTotal, creditAmount, b.customerId);
    }

    return db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
  });

  res.status(201).json(formatSale(result));
});

// Process Customer Sale Return (restores stock/serials, deducts cash/bank, logs SR & REF)
salesRouter.post('/:id/return', requireAuth, requirePermission('pos', 'editSale'), (req, res) => {
  const db = getDb();
  const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(String(req.params.id)) as any;
  if (!sale) {
    res.status(404).json({ error: 'Sale invoice not found' });
    return;
  }

  const b = req.body || {};
  const returnItems: any[] = Array.isArray(b.items) ? b.items : [];
  if (returnItems.length === 0) {
    res.status(400).json({ error: 'Select at least one item to return' });
    return;
  }

  const refundMethod = String(b.refundMethod || 'Cash');
  const reason = String(b.reason || 'Customer Return');
  const bankAccountId = b.bankAccountId || null;

  const created = withTransaction(db, () => {
    const saleItems: any[] = JSON.parse(sale.items_json || '[]');
    let totalRefund = 0;
    const processedReturns: any[] = [];

    for (const reqItem of returnItems) {
      const qtyToReturn = Math.max(0, Number(reqItem.quantity || 0));
      if (qtyToReturn <= 0) continue;

      const idx = saleItems.findIndex(
        (si) => (reqItem.productId && si.productId === reqItem.productId) || si.productName === reqItem.productName
      );
      if (idx === -1) continue;

      const orig = saleItems[idx];
      const maxReturnable = Math.max(0, Number(orig.quantity || 0) - Number(orig.returnedQuantity || 0));
      const actualQty = Math.min(qtyToReturn, maxReturnable);
      if (actualQty <= 0) continue;

      const unitPrice = Number(orig.sellingPrice || 0);
      const refundAmt =
        reqItem.refundAmount !== undefined ? Number(reqItem.refundAmount) : Number((actualQty * unitPrice).toFixed(2));
      totalRefund += refundAmt;

      orig.returnedQuantity = Number(orig.returnedQuantity || 0) + actualQty;
      orig.returnStatus = orig.returnedQuantity >= Number(orig.quantity || 0) ? 'Returned' : 'Partial';

      const serials: string[] = Array.isArray(reqItem.selectedBarcodes)
        ? reqItem.selectedBarcodes
        : Array.isArray(orig.selectedBarcodes)
          ? orig.selectedBarcodes.slice(0, Math.round(actualQty))
          : orig.barcode
            ? String(orig.barcode)
                .split(',')
                .map((x: string) => x.trim())
                .filter(Boolean)
                .slice(0, Math.round(actualQty))
            : [];

      if (orig.productId) {
        const before = db.prepare('SELECT stock, name FROM products WHERE id = ?').get(orig.productId) as any;
        restoreStockFromReturn(db, orig.productId, actualQty, serials);
        if (before) {
          logInventoryChange(db, {
            action: 'Sale Return',
            productId: orig.productId,
            productName: before.name,
            previousValue: String(before.stock),
            newValue: String(Number(before.stock) + actualQty),
            reason: `Returned from ${sale.invoice_number} (${reason})`,
            actorName: req.user?.name || 'Admin',
          });
        }
        db.prepare(
          `UPDATE sale_items SET returned_quantity = ?, return_status = ? WHERE sale_id = ? AND product_id = ?`
        ).run(orig.returnedQuantity, orig.returnStatus, sale.id, orig.productId);
      }

      processedReturns.push({
        productId: orig.productId,
        productName: orig.productName,
        barcode: serials.join(', '),
        selectedBarcodes: serials,
        quantity: actualQty,
        unitPrice,
        refundAmount: refundAmt,
      });
    }

    if (processedReturns.length === 0) {
      throw new Error('No returnable quantities remaining on selected items');
    }

    const nextReturnedAmt = Number(sale.returned_amount || 0) + totalRefund;
    const nextGrandTotal = Math.max(0, Number(sale.original_grand_total || sale.grand_total || 0) - nextReturnedAmt);
    const allReturned = saleItems.every((si) => Number(si.returnedQuantity || 0) >= Number(si.quantity || 0));
    const nextReturnStatus = allReturned ? 'Returned' : 'Partial';

    db.prepare(
      `UPDATE sales SET grand_total = ?, returned_amount = ?, return_status = ?, items_json = ? WHERE id = ?`
    ).run(nextGrandTotal, nextReturnedAmt, nextReturnStatus, JSON.stringify(saleItems), sale.id);

    let bankId = null;
    let bankName = null;
    let bankAccountMasked = null;
    if (refundMethod === 'Online' && bankAccountId) {
      const acc = db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(bankAccountId) as any;
      if (acc) {
        bankId = acc.bank_id;
        bankName = acc.bank_name;
        bankAccountMasked = maskAccountNumber(acc.account_number, acc.account_title);
        db.prepare('UPDATE bank_accounts SET current_balance = current_balance - ? WHERE id = ?').run(
          totalRefund,
          bankAccountId
        );
      }
    }

    const now = Date.now();
    const today = new Date().toISOString().slice(0, 10);
    const srNumber = nextSequence(db, 'SR', 'SR', { includeYear: true, padLength: 4 });
    const refNumber = nextSequence(db, 'REF', 'REF', { includeYear: true, padLength: 4 });

    db.prepare(`
      INSERT INTO sale_returns (
        id, return_number, sale_invoice_id, invoice_number, bill_number, customer_name,
        customer_phone, items_json, total_refund_amount, refund_method, bank_id, bank_name,
        bank_account_id, bank_account_masked, reason, date, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `sr-${now}`,
      srNumber,
      sale.id,
      sale.invoice_number,
      sale.bill_number,
      sale.customer_name,
      sale.customer_phone,
      JSON.stringify(processedReturns),
      totalRefund,
      refundMethod,
      bankId,
      bankName,
      bankAccountId,
      bankAccountMasked,
      reason,
      today,
      now
    );

    // Also record refund voucher in expenses feed for exact parity with screenshot #39
    db.prepare(`
      INSERT INTO expenses (
        id, voucher_number, date, category, title, amount, payment_method,
        bank_id, bank_name, bank_account_id, bank_account_masked, notes, timestamp
      ) VALUES (?, ?, ?, 'Sale Return / Customer Refund', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `exp-ret-${now}`,
      refNumber,
      today,
      `Refund: Inv #${sale.invoice_number} (${sale.customer_name})`,
      totalRefund,
      refundMethod,
      bankId,
      bankName,
      bankAccountId,
      bankAccountMasked,
      `Returned items from #${sale.invoice_number}. Method: ${refundMethod}. ${reason}`,
      now
    );

    return { returnNumber: srNumber, refundVoucher: refNumber, totalRefund, returnStatus: nextReturnStatus };
  });

  res.status(201).json(created);
});
