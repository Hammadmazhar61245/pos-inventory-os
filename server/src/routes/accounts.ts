import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb, withTransaction } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { buildUnifiedLedger, getLiveLiquidFunds, summarizeBalances } from '../services/financeService.js';
import { nextSequence } from '../services/sequenceService.js';
import { maskAccountNumber } from '../services/cipherService.js';

export const accountsRouter = Router();

// 1. Overview & Unified Financial Ledger
accountsRouter.get('/overview', requireAuth, (req, res) => {
  const db = getDb();
  const startDate = String(req.query.startDate || '').trim() || undefined;
  const endDate = String(req.query.endDate || '').trim() || undefined;
  const categoryFilter = String(req.query.category || 'All').trim();
  const tenderFilter = String(req.query.tender || 'All').trim();
  const search = String(req.query.search || '').trim().toLowerCase();

  const allInRange = buildUnifiedLedger(db, { startDate, endDate });
  const summary = summarizeBalances(allInRange);

  // Hourly revenue curve (09:00 .. 21:00)
  const buckets: Record<string, number> = {
    '09:00': 0,
    '11:00': 0,
    '13:00': 0,
    '15:00': 0,
    '17:00': 0,
    '19:00': 0,
    '21:00': 0,
  };
  for (const r of allInRange) {
    if (r.direction !== 'Inflow') continue;
    const hr = new Date(r.timestamp).getHours();
    const slot = hr < 11 ? '09:00' : hr < 13 ? '11:00' : hr < 15 ? '13:00' : hr < 17 ? '15:00' : hr < 19 ? '17:00' : hr < 21 ? '19:00' : '21:00';
    buckets[slot] += Math.abs(r.amount);
  }
  const revenueCurve = Object.entries(buckets).map(([time, amount]) => ({ time, amount }));

  // Category counts
  const counts = {
    all: allInRange.length,
    inflows: allInRange.filter((r) => r.direction === 'Inflow').length,
    outflows: allInRange.filter((r) => r.direction === 'Outflow').length,
    sales: allInRange.filter((r) => r.type === 'Sale').length,
    udhar: allInRange.filter((r) => r.type === 'Udhar Recovery').length,
    expenses: allInRange.filter((r) => r.type === 'Expense').length,
    suppliers: allInRange.filter((r) => r.type === 'Supplier Payment').length,
    salaries: allInRange.filter((r) => r.type === 'Salary').length,
    saleReturns: allInRange.filter((r) => r.type === 'Sale Return').length,
    warranty: allInRange.filter((r) => r.type === 'Warranty / Repair').length,
  };

  const filtered = allInRange.filter((r) => {
    if (categoryFilter === 'Inflows' && r.direction !== 'Inflow') return false;
    else if (categoryFilter === 'Outflows' && r.direction !== 'Outflow') return false;
    else if (categoryFilter !== 'All' && categoryFilter !== 'Inflows' && categoryFilter !== 'Outflows' && r.type !== categoryFilter) {
      return false;
    }
    if (tenderFilter !== 'All' && r.tender !== tenderFilter) return false;
    if (search && !`${r.voucherNumber} ${r.partyName} ${r.partyPhone} ${r.refNo} ${r.description}`.toLowerCase().includes(search)) {
      return false;
    }
    return true;
  });

  res.json({ summary, revenueCurve, counts, ledger: filtered });
});

// 2. Customer Credit (Udhar) Accounts & Khata Ledger
accountsRouter.get('/credit', requireAuth, (req, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim().toLowerCase();
  const status = String(req.query.status || 'All');

  const creditSales = db
    .prepare(`SELECT * FROM sales WHERE payment_method = 'Credit' OR credit_status != 'None' ORDER BY credit_due_date ASC, timestamp DESC`)
    .all() as any[];
  const payments = db
    .prepare(`SELECT * FROM customer_credit_payments ORDER BY timestamp DESC`)
    .all() as any[];

  const paymentsBySale = new Map<string, any[]>();
  for (const p of payments) {
    const arr = paymentsBySale.get(p.sale_invoice_id) || [];
    arr.push(p);
    paymentsBySale.set(p.sale_invoice_id, arr);
  }

  const today = new Date().toISOString().slice(0, 10);
  let totalOutstanding = 0;
  let totalRecovered = 0;
  let overdueAmount = 0;
  let overdueCount = 0;
  const activeCustomers = new Set<string>();

  const records = creditSales.map((s) => {
    const salePayments = paymentsBySale.get(s.id) || [];
    const recoveredFromCrp = salePayments.reduce((a, p) => a + Number(p.amount || 0), 0);
    const totalBill = Number(s.grand_total || 0);
    const paidSoFar = Math.min(totalBill, Number(s.upfront_paid_amount || 0) + recoveredFromCrp);
    const balanceDue = Math.max(0, totalBill - paidSoFar);
    const isSettled = balanceDue <= 0 || s.credit_status === 'Paid';
    const isOverdue = !isSettled && Boolean(s.credit_due_date) && s.credit_due_date < today;

    totalOutstanding += isSettled ? 0 : balanceDue;
    totalRecovered += paidSoFar;
    if (isOverdue) {
      overdueAmount += balanceDue;
      overdueCount++;
    }
    if (!isSettled) activeCustomers.add(s.customer_name);

    return {
      id: s.id,
      invoiceNumber: s.invoice_number,
      billNumber: s.bill_number,
      customerName: s.customer_name,
      customerPhone: s.customer_phone || '',
      saleDate: s.date,
      totalBill,
      paidSoFar,
      balanceDue: isSettled ? 0 : balanceDue,
      dueDate: s.credit_due_date || '',
      status: isSettled ? 'Settled' : isOverdue ? 'Overdue' : 'Pending',
      payments: salePayments,
    };
  });

  const filtered = records.filter((r) => {
    if (status === 'Due / Overdue' && r.status === 'Settled') return false;
    if (status === 'Overdue Only' && r.status !== 'Overdue') return false;
    if (status === 'Fully Settled' && r.status !== 'Settled') return false;
    if (search && !`${r.customerName} ${r.customerPhone} ${r.invoiceNumber} ${r.billNumber}`.toLowerCase().includes(search)) {
      return false;
    }
    return true;
  });

  res.json({
    items: filtered,
    khataEntries: payments,
    kpis: {
      totalOutstanding,
      totalRecovered,
      overdueAmount,
      overdueCount,
      activeCreditCustomers: activeCustomers.size,
      totalCreditInvoices: records.length,
    },
  });
});

// Receive Customer Credit (Udhar) Installment Payment -> CRP-YYYY-NNNN
accountsRouter.post('/credit/:saleId/receive', requireAuth, (req, res) => {
  const db = getDb();
  const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(String(req.params.saleId)) as any;
  if (!sale) {
    res.status(404).json({ error: 'Credit invoice not found' });
    return;
  }

  const amount = Number(req.body?.amount || 0);
  if (amount <= 0) {
    res.status(400).json({ error: 'Positive payment amount is required' });
    return;
  }

  const method = String(req.body?.paymentMethod || 'Cash');
  const bankAccountId = req.body?.bankAccountId || null;
  const date = String(req.body?.date || new Date().toISOString().slice(0, 10));
  const notes = String(req.body?.notes || `Credit installment received from ${sale.customer_name}`);

  const created = withTransaction(db, () => {
    const crpNo = nextSequence(db, 'CRP', 'CRP', { includeYear: true, padLength: 4 });
    const now = Date.now();

    let bankId = null;
    let bankName = null;
    let bankAccountMasked = null;
    if (method === 'Online' && bankAccountId) {
      const acc = db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(bankAccountId) as any;
      if (acc) {
        bankId = acc.bank_id;
        bankName = acc.bank_name;
        bankAccountMasked = maskAccountNumber(acc.account_number, acc.account_title);
        db.prepare('UPDATE bank_accounts SET current_balance = current_balance + ? WHERE id = ?').run(amount, bankAccountId);
      }
    }

    db.prepare(`
      INSERT INTO customer_credit_payments (
        id, receipt_number, sale_invoice_id, invoice_number, bill_number, customer_name,
        customer_phone, amount, payment_method, bank_id, bank_name, bank_account_id,
        bank_account_masked, date, notes, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `crp-${now}`,
      crpNo,
      sale.id,
      sale.invoice_number,
      sale.bill_number,
      sale.customer_name,
      sale.customer_phone,
      amount,
      method,
      bankId,
      bankName,
      bankAccountId,
      bankAccountMasked,
      date,
      notes,
      now
    );

    const newPaid = Number(sale.paid_amount || 0) + amount;
    const newCredit = Math.max(0, Number(sale.grand_total || 0) - newPaid);
    const nextStatus = newCredit <= 0 ? 'Paid' : 'Partial';
    db.prepare(`UPDATE sales SET paid_amount = ?, credit_amount = ?, credit_status = ? WHERE id = ?`).run(
      newPaid,
      newCredit,
      nextStatus,
      sale.id
    );

    return { receiptNumber: crpNo, amount, remainingBalance: newCredit, status: nextStatus };
  });

  res.status(201).json(created);
});

// 3. Expenses & Expense Categories
accountsRouter.get('/expenses', requireAuth, (_req, res) => {
  const db = getDb();
  const items = db.prepare('SELECT * FROM expenses ORDER BY timestamp DESC').all() as any[];
  const categories = db.prepare('SELECT * FROM expense_categories ORDER BY name ASC').all();
  const funds = getLiveLiquidFunds(db);
  const today = new Date().toISOString().slice(0, 10);

  let todayTotal = 0;
  let todayCash = 0;
  let todayBank = 0;
  let todayCount = 0;
  for (const e of items) {
    if (e.date === today) {
      todayTotal += Number(e.amount || 0);
      todayCount++;
      if (String(e.payment_method).toLowerCase() === 'online') todayBank += Number(e.amount || 0);
      else todayCash += Number(e.amount || 0);
    }
  }

  res.json({
    items,
    categories,
    funds,
    todaySummary: { date: today, total: todayTotal, cash: todayCash, bank: todayBank, count: todayCount },
  });
});

accountsRouter.post('/expenses', requireAuth, (req, res) => {
  const b = req.body || {};
  const title = String(b.title || '').trim();
  const category = String(b.category || 'General').trim();
  const amount = Number(b.amount || 0);
  const method = String(b.paymentMethod || 'Cash');
  const date = String(b.date || new Date().toISOString().slice(0, 10));

  if (!title || amount <= 0) {
    res.status(400).json({ error: 'Expense title and positive amount are required' });
    return;
  }

  const db = getDb();
  const funds = getLiveLiquidFunds(db);
  if (method === 'Cash' && amount > funds.cashAvailable) {
    res.status(400).json({ error: `Cash Drawer has PKR ${funds.cashAvailable.toLocaleString()} available; cannot deduct PKR ${amount.toLocaleString()}` });
    return;
  }

  const created = withTransaction(db, () => {
    const voucherNo = nextSequence(db, 'EXP', 'EXP', { includeYear: true, padLength: 4 });
    const now = Date.now();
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

    db.prepare(`
      INSERT INTO expenses (
        id, voucher_number, date, category, title, amount, payment_method,
        bank_id, bank_name, bank_account_id, bank_account_masked, notes, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `exp-${now}`,
      voucherNo,
      date,
      category,
      title,
      amount,
      method,
      bankId,
      bankName,
      bankAccountId,
      bankAccountMasked,
      String(b.notes || ''),
      now
    );

    return { id: `exp-${now}`, voucherNumber: voucherNo, title, category, amount, paymentMethod: method, date };
  });

  res.status(201).json(created);
});

accountsRouter.post('/expense-categories', requireAuth, (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Category name is required' });
    return;
  }
  const db = getDb();
  const id = `expcat-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare('INSERT INTO expense_categories (id, name, description, color) VALUES (?, ?, ?, ?)').run(
    id,
    name,
    String(req.body?.description || ''),
    String(req.body?.color || '#4F46E5')
  );
  res.status(201).json({ id, name });
});

accountsRouter.delete('/expense-categories/:id', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM expense_categories WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});

// 4. Bank Management (Commercial Banks + Bank Accounts)
accountsRouter.get('/banks', requireAuth, (_req, res) => {
  const db = getDb();
  const banks = db
    .prepare(
      `SELECT b.id, b.name, b.code, b.is_active as isActive, b.created_at as createdAt,
              (SELECT COUNT(*) FROM bank_accounts ba WHERE ba.bank_id = b.id) as accountCount
       FROM banks b ORDER BY b.name ASC`
    )
    .all();

  const accounts = db
    .prepare(
      `SELECT id, bank_id as bankId, bank_name as bankName, account_title as accountTitle,
              account_number as accountNumber, account_type as accountType, branch_name as branchName,
              opening_balance as openingBalance, current_balance as currentBalance, is_active as isActive
       FROM bank_accounts ORDER BY bank_name ASC, account_title ASC`
    )
    .all() as any[];

  const totalReserves = accounts.filter((a) => a.isActive).reduce((sum, a) => sum + Number(a.currentBalance || 0), 0);
  const bankTxCount = (
    db.prepare(`SELECT COUNT(*) as c FROM sales WHERE payment_method IN ('Online', 'Split') AND bank_account_id IS NOT NULL`).get() as any
  ).c +
    (db.prepare(`SELECT COUNT(*) as c FROM expenses WHERE payment_method = 'Online'`).get() as any).c +
    (db.prepare(`SELECT COUNT(*) as c FROM supplier_payments WHERE payment_method = 'Online'`).get() as any).c;

  res.json({
    banks,
    accounts: accounts.map((a) => ({ ...a, maskedLabel: `${a.bankName} - ${maskAccountNumber(a.accountNumber, a.accountTitle)}` })),
    kpis: { totalReserves, configuredBanks: banks.length, activeAccounts: accounts.filter((a) => a.isActive).length, bankTransactions: bankTxCount },
  });
});

accountsRouter.post('/banks', requireAuth, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const code = String(req.body?.code || '').trim().toUpperCase();
  if (!name || !code) {
    res.status(400).json({ error: 'Bank name and short code are required' });
    return;
  }
  const db = getDb();
  const id = `bank-${Date.now()}`;
  db.prepare('INSERT INTO banks (id, name, code, is_active) VALUES (?, ?, ?, 1)').run(id, name, code);
  res.status(201).json({ id, name, code });
});

accountsRouter.delete('/banks/:id', requireAuth, (req, res) => {
  const db = getDb();
  const linked = (db.prepare('SELECT COUNT(*) as c FROM bank_accounts WHERE bank_id = ?').get(String(req.params.id)) as any).c;
  if (linked > 0) {
    res.status(400).json({ error: 'Cannot delete a bank that still has linked accounts' });
    return;
  }
  db.prepare('DELETE FROM banks WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});

accountsRouter.post('/bank-accounts', requireAuth, (req, res) => {
  const b = req.body || {};
  const db = getDb();
  const bank = db.prepare('SELECT id, name FROM banks WHERE id = ?').get(b.bankId) as any;
  if (!bank || !b.accountTitle?.trim() || !b.accountNumber?.trim()) {
    res.status(400).json({ error: 'Bank, account title, and account number are required' });
    return;
  }
  const id = `acc-${Date.now()}`;
  const opening = Number(b.openingBalance || 0);
  db.prepare(`
    INSERT INTO bank_accounts (
      id, bank_id, bank_name, account_title, account_number, account_type, branch_name, opening_balance, current_balance, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(id, bank.id, bank.name, b.accountTitle.trim(), b.accountNumber.trim(), b.accountType || 'Current', b.branchName || '', opening, opening);
  res.status(201).json({ id });
});

accountsRouter.put('/bank-accounts/:id', requireAuth, (req, res) => {
  const b = req.body || {};
  const db = getDb();
  const cur = db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(String(req.params.id)) as any;
  if (!cur) {
    res.status(404).json({ error: 'Account not found' });
    return;
  }
  db.prepare(`
    UPDATE bank_accounts SET account_title = ?, account_number = ?, account_type = ?, branch_name = ?, current_balance = ?, is_active = ?
    WHERE id = ?
  `).run(
    b.accountTitle ?? cur.account_title,
    b.accountNumber ?? cur.account_number,
    b.accountType ?? cur.account_type,
    b.branchName ?? cur.branch_name,
    b.currentBalance !== undefined ? Number(b.currentBalance) : cur.current_balance,
    b.isActive !== undefined ? (b.isActive ? 1 : 0) : cur.is_active,
    cur.id
  );
  res.json({ ok: true });
});

accountsRouter.delete('/bank-accounts/:id', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM bank_accounts WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});

// 5. Real-Time Profit & Loss (P&L) Statement (Delivered COGS excluding returned units)
accountsRouter.get('/pnl', requireAuth, (req, res) => {
  const db = getDb();
  const startDate = String(req.query.startDate || '').trim();
  const endDate = String(req.query.endDate || '').trim();

  const saleWhere = ['1=1'];
  const saleParams: any[] = [];
  if (startDate) {
    saleWhere.push('date >= ?');
    saleParams.push(startDate);
  }
  if (endDate) {
    saleWhere.push('date <= ?');
    saleParams.push(endDate);
  }

  const sales = db.prepare(`SELECT * FROM sales WHERE ${saleWhere.join(' AND ')} ORDER BY timestamp DESC`).all(...saleParams) as any[];
  const saleReturns = db
    .prepare(`SELECT * FROM sale_returns WHERE ${saleWhere.join(' AND ')} ORDER BY timestamp DESC`)
    .all(...saleParams) as any[];
  const purchases = db
    .prepare(`SELECT * FROM purchases WHERE ${saleWhere.join(' AND ')} AND payment_status != 'Returned' ORDER BY timestamp DESC`)
    .all(...saleParams) as any[];
  const opExpenses = db
    .prepare(`SELECT * FROM expenses WHERE ${saleWhere.join(' AND ')} AND lower(category) NOT LIKE '%sale return%' AND voucher_number NOT LIKE 'REF-%'`)
    .all(...saleParams) as any[];

  const productMeta = new Map<string, { brand: string; category: string; costPrice: number }>();
  for (const p of db.prepare('SELECT id, brand, category, cost_price FROM products').all() as any[]) {
    productMeta.set(p.id, { brand: p.brand, category: p.category, costPrice: Number(p.cost_price || 0) });
  }

  let grossSales = 0;
  let refundsTotal = saleReturns.reduce((a, r) => a + Number(r.total_refund_amount || 0), 0);
  let totalCogs = 0;
  const byProduct = new Map<string, any>();

  for (const s of sales) {
    grossSales += Number(s.original_grand_total || s.grand_total || 0);
    const items = JSON.parse(s.items_json || '[]');
    for (const it of items) {
      const key = it.productId || it.productName;
      const meta = it.productId ? productMeta.get(it.productId) : undefined;
      const grossQty = Number(it.quantity || 0);
      const retQty = Number(it.returnedQuantity || 0);
      const netQty = Math.max(0, grossQty - retQty);
      const unitCost = Number(it.costPrice || meta?.costPrice || 0);
      const lineCogs = netQty * unitCost;
      const lineNetRev = grossQty > 0 ? Number(it.finalPrice || 0) * (netQty / grossQty) : 0;
      totalCogs += lineCogs;

      const cur = byProduct.get(key) || {
        productId: it.productId,
        productName: it.productName,
        brand: meta?.brand || '',
        category: meta?.category || '',
        barcodes: new Set<string>(),
        grossSold: 0,
        returned: 0,
        netSold: 0,
        unitCost,
        netCost: 0,
        netRevenue: 0,
      };
      if (it.barcode) cur.barcodes.add(it.barcode);
      cur.grossSold += grossQty;
      cur.returned += retQty;
      cur.netSold += netQty;
      cur.netCost += lineCogs;
      cur.netRevenue += lineNetRev;
      byProduct.set(key, cur);
    }
  }

  const netSales = Math.max(0, grossSales - refundsTotal);
  const netPurchases = purchases.reduce((a, p) => a + Number(p.total_amount || 0), 0);
  const operatingExpenses = opExpenses.reduce((a, e) => a + Number(e.amount || 0), 0);
  const grossProfit = netSales - totalCogs;
  const netProfit = grossProfit - operatingExpenses;

  const productProfit = Array.from(byProduct.values())
    .map((p) => {
      const gp = p.netRevenue - p.netCost;
      return {
        ...p,
        barcodes: Array.from(p.barcodes).join(', '),
        grossProfit: gp,
        marginPercent: p.netRevenue > 0 ? Number(((gp / p.netRevenue) * 100).toFixed(1)) : 0,
      };
    })
    .sort((a, b) => b.grossProfit - a.grossProfit);

  res.json({
    kpis: {
      grossSales,
      refundsTotal,
      netSales,
      netPurchases,
      cogs: totalCogs,
      grossProfit,
      grossMarginPercent: netSales > 0 ? Number(((grossProfit / netSales) * 100).toFixed(1)) : 0,
      operatingExpenses,
      operatingExpenseCount: opExpenses.length,
      netProfit,
      netMarginPercent: netSales > 0 ? Number(((netProfit / netSales) * 100).toFixed(1)) : 0,
    },
    productProfit,
    salesInvoices: sales,
    returns: saleReturns,
    purchases,
    expenses: opExpenses,
  });
});
