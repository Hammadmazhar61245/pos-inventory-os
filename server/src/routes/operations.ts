import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb, withTransaction } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { nextSequence } from '../services/sequenceService.js';
import { consumeStockForSale, logInventoryChange } from '../services/inventoryService.js';

export const operationsRouter = Router();

// ==================== 1. QUOTATIONS (QT) ====================
operationsRouter.get('/quotations', requireAuth, (req, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim().toLowerCase();
  const status = String(req.query.status || 'All');

  const rows = db.prepare('SELECT * FROM quotations ORDER BY timestamp DESC').all() as any[];
  const mapped = rows.map((q) => ({
    id: q.id,
    quotationNumber: q.quotation_number,
    date: q.date,
    validUntil: q.valid_until,
    customerName: q.customer_name,
    customerPhone: q.customer_phone,
    customerAddress: q.customer_address,
    items: JSON.parse(q.items_json || '[]'),
    subtotal: Number(q.subtotal || 0),
    discountTotal: Number(q.discount_total || 0),
    taxPercent: Number(q.tax_percent || 0),
    taxAmount: Number(q.tax_amount || 0),
    totalAmount: Number(q.total_amount || 0),
    termsAndConditions: q.terms_and_conditions || '',
    notes: q.notes || '',
    status: q.status,
    convertedSaleId: q.converted_sale_id,
    createdByName: q.created_by_name,
    timestamp: q.timestamp,
  }));

  const filtered = mapped.filter((q) => {
    if (status !== 'All' && status !== 'All Statuses' && q.status !== status) return false;
    if (search && !`${q.quotationNumber} ${q.customerName} ${q.customerPhone}`.toLowerCase().includes(search)) return false;
    return true;
  });

  const kpis = {
    totalQuotations: mapped.length,
    totalQuotedValue: mapped.reduce((a, q) => a + q.totalAmount, 0),
    approvedConverted: mapped.filter((q) => q.status === 'Approved' || q.status === 'Converted').length,
    openPending: mapped.filter((q) => q.status === 'Draft' || q.status === 'Pending').length,
  };

  res.json({ items: filtered, kpis });
});

operationsRouter.post('/quotations', requireAuth, (req, res) => {
  const b = req.body || {};
  if (!b.customerName?.trim()) {
    res.status(400).json({ error: 'Customer name is required' });
    return;
  }
  const items = Array.isArray(b.items) ? b.items : [];
  const db = getDb();
  const settings = db.prepare('SELECT quotation_prefix FROM store_settings WHERE id = 1').get() as any;

  const created = withTransaction(db, () => {
    const qNo = nextSequence(db, 'QT', settings?.quotation_prefix || 'QT', { includeYear: true, padLength: 4 });
    const id = `qt-${Date.now()}-${crypto.randomUUID().slice(0, 4)}`;
    const now = Date.now();
    const date = String(b.date || new Date().toISOString().slice(0, 10));
    const validUntil = String(b.validUntil || date);
    const subtotal = items.reduce((a: number, i: any) => a + Number(i.quantity || 1) * Number(i.unitPrice || 0), 0);
    const discountTotal = items.reduce((a: number, i: any) => a + Number(i.discountAmount || 0), 0);
    const taxPercent = Number(b.taxPercent || 0);
    const taxable = Math.max(0, subtotal - discountTotal);
    const taxAmount = Number(((taxable * taxPercent) / 100).toFixed(2));
    const totalAmount = Number((taxable + taxAmount).toFixed(2));

    db.prepare(`
      INSERT INTO quotations (
        id, quotation_number, date, valid_until, customer_name, customer_phone, customer_address,
        items_json, subtotal, discount_total, tax_percent, tax_amount, total_amount,
        terms_and_conditions, notes, status, created_by_name, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Draft', ?, ?)
    `).run(
      id,
      qNo,
      date,
      validUntil,
      b.customerName.trim(),
      String(b.customerPhone || ''),
      String(b.customerAddress || ''),
      JSON.stringify(items),
      subtotal,
      discountTotal,
      taxPercent,
      taxAmount,
      totalAmount,
      String(b.termsAndConditions || ''),
      String(b.notes || ''),
      req.user?.name || 'Admin',
      now
    );

    return { id, quotationNumber: qNo, totalAmount };
  });

  res.status(201).json(created);
});

operationsRouter.put('/quotations/:id', requireAuth, (req, res) => {
  const db = getDb();
  const cur = db.prepare('SELECT * FROM quotations WHERE id = ?').get(String(req.params.id)) as any;
  if (!cur) {
    res.status(404).json({ error: 'Quotation not found' });
    return;
  }
  const b = req.body || {};
  db.prepare(`
    UPDATE quotations SET
      customer_name = ?, customer_phone = ?, customer_address = ?, valid_until = ?,
      items_json = ?, subtotal = ?, discount_total = ?, tax_percent = ?, tax_amount = ?,
      total_amount = ?, terms_and_conditions = ?, notes = ?, status = ?
    WHERE id = ?
  `).run(
    b.customerName ?? cur.customer_name,
    b.customerPhone ?? cur.customer_phone,
    b.customerAddress ?? cur.customer_address,
    b.validUntil ?? cur.valid_until,
    b.items ? JSON.stringify(b.items) : cur.items_json,
    b.subtotal !== undefined ? Number(b.subtotal) : cur.subtotal,
    b.discountTotal !== undefined ? Number(b.discountTotal) : cur.discount_total,
    b.taxPercent !== undefined ? Number(b.taxPercent) : cur.tax_percent,
    b.taxAmount !== undefined ? Number(b.taxAmount) : cur.tax_amount,
    b.totalAmount !== undefined ? Number(b.totalAmount) : cur.total_amount,
    b.termsAndConditions ?? cur.terms_and_conditions,
    b.notes ?? cur.notes,
    b.status ?? cur.status,
    cur.id
  );
  res.json({ ok: true });
});

operationsRouter.delete('/quotations/:id', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM quotations WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});

// ==================== 2. SECURITY REGISTER (SEC) ====================
operationsRouter.get('/security-register', requireAuth, (req, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim().toLowerCase();
  const status = String(req.query.status || 'All');

  const rows = db.prepare('SELECT * FROM security_register ORDER BY timestamp DESC').all() as any[];
  const mapped = rows.map((r) => ({
    id: r.id,
    registerNumber: r.register_number,
    date: r.date,
    customerName: r.customer_name,
    customerPhone: r.customer_phone,
    customerAddress: r.customer_address,
    technicianName: r.technician_name,
    status: r.status,
    items: JSON.parse(r.items_json || '[]'),
    dispatchedTotalAmount: Number(r.dispatched_total_amount || 0),
    finalAmount: Number(r.final_amount || 0),
    amountPaid: Number(r.amount_paid || 0),
    paymentMethod: r.payment_method,
    invoiceNumber: r.invoice_number,
    billNumber: r.bill_number,
    completedDate: r.completed_date,
    notes: r.notes || '',
    timestamp: r.timestamp,
  }));

  const kpis = {
    totalRegistered: mapped.length,
    pendingOnSite: mapped.filter((j) => j.status === 'Pending').length,
    pendingGoodsValue: mapped.filter((j) => j.status === 'Pending').reduce((a, j) => a + j.dispatchedTotalAmount, 0),
    completedInvoiced: mapped.filter((j) => j.status !== 'Pending').reduce((a, j) => a + (j.finalAmount || j.dispatchedTotalAmount), 0),
  };

  const filtered = mapped.filter((j) => {
    if (status === 'Pending' && j.status !== 'Pending') return false;
    if (status === 'Completed' && j.status === 'Pending') return false;
    if (search && !`${j.registerNumber} ${j.customerName} ${j.customerPhone} ${j.technicianName} ${j.invoiceNumber || ''}`.toLowerCase().includes(search)) {
      return false;
    }
    return true;
  });

  res.json({ items: filtered, kpis });
});

operationsRouter.post('/security-register', requireAuth, (req, res) => {
  const b = req.body || {};
  if (!b.customerName?.trim()) {
    res.status(400).json({ error: 'Client / Office name is required' });
    return;
  }
  const items: any[] = Array.isArray(b.items) ? b.items : [];
  if (items.length === 0) {
    res.status(400).json({ error: 'Add at least one equipment item to dispatch' });
    return;
  }

  const db = getDb();
  const created = withTransaction(db, () => {
    const regNo = nextSequence(db, 'SEC', 'SEC', { includeYear: true, padLength: 4 });
    const id = `sec-${Date.now()}`;
    const now = Date.now();
    const date = String(b.date || new Date().toISOString().slice(0, 10));

    const processedItems = items.map((it) => {
      const qty = Math.max(1, Number(it.dispatchedQuantity ?? it.quantity ?? 1));
      const unitPrice = Number(it.unitPrice ?? it.sellingPrice ?? 0);
      const costPrice = Number(it.costPrice ?? 0);
      let productId = it.productId || null;
      let barcode = String(it.barcode || '');

      // Save custom accessory to catalog if requested (matching screenshot #17 behavior!)
      if (it.isCustomAccessory && !productId && it.saveToCatalog !== false) {
        productId = `prod-${Date.now()}-${crypto.randomUUID().slice(0, 4)}`;
        barcode = barcode || `CUSTOM-${Math.floor(100000 + Math.random() * 900000)}`;
        db.prepare(`
          INSERT INTO products (
            id, name, sku, barcode, has_serial_tracking, is_non_barcode, brand, category,
            cost_price, price, stock, description, source_module, created_at
          ) VALUES (?, ?, ?, ?, 0, 0, 'Custom', 'Accessories', ?, ?, 0, ?, 'security_register', ?)
        `).run(
          productId,
          String(it.productName),
          barcode,
          barcode,
          costPrice,
          unitPrice,
          `Custom Accessory saved from Security Register (${regNo})`,
          date
        );
      }

      return {
        id: it.id || `secitem-${crypto.randomUUID().slice(0, 8)}`,
        productId,
        productName: String(it.productName),
        barcode,
        costPrice,
        unitPrice,
        dispatchedQuantity: qty,
        installedQuantity: qty,
        returnedQuantity: 0,
        totalPrice: qty * unitPrice,
        isCustomAccessory: Boolean(it.isCustomAccessory),
      };
    });

    const dispatchedTotal = processedItems.reduce((a, i) => a + i.totalPrice, 0);

    db.prepare(`
      INSERT INTO security_register (
        id, register_number, date, customer_name, customer_phone, customer_address,
        technician_name, status, items_json, dispatched_total_amount, notes, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?, ?, ?)
    `).run(
      id,
      regNo,
      date,
      b.customerName.trim(),
      String(b.customerPhone || ''),
      String(b.customerAddress || ''),
      String(b.technicianName || 'Store Technician'),
      JSON.stringify(processedItems),
      dispatchedTotal,
      String(b.notes || ''),
      now
    );

    return { id, registerNumber: regNo, dispatchedTotalAmount: dispatchedTotal };
  });

  res.status(201).json(created);
});

// Complete & Settle Security Register job -> reconciles installed vs returned and creates real POS Invoice
operationsRouter.post('/security-register/:id/settle', requireAuth, (req, res) => {
  const db = getDb();
  const job = db.prepare('SELECT * FROM security_register WHERE id = ?').get(String(req.params.id)) as any;
  if (!job) {
    res.status(404).json({ error: 'Security Register job not found' });
    return;
  }
  if (job.status !== 'Pending') {
    res.status(400).json({ error: 'Job is already settled/invoiced' });
    return;
  }

  const b = req.body || {};
  const reconciledItems: any[] = Array.isArray(b.items) ? b.items : JSON.parse(job.items_json || '[]');
  const paymentMethod = String(b.paymentMethod || 'Cash');
  const discount = Math.max(0, Number(b.discountTotal || 0));

  const settled = withTransaction(db, () => {
    const settings = db.prepare('SELECT invoice_prefix, bill_prefix FROM store_settings WHERE id = 1').get() as any;
    const invoiceNumber = nextSequence(db, 'INV', settings?.invoice_prefix || 'INV', { includeYear: false, padLength: 6 });
    const billNumber = nextSequence(db, 'BILL', settings?.bill_prefix || 'BILL', { includeYear: false, padLength: 6 });
    const saleId = `sale-${Date.now()}-${crypto.randomUUID().slice(0, 4)}`;
    const now = Date.now();
    const today = new Date().toISOString().slice(0, 10);

    const saleItems: any[] = [];
    let subtotal = 0;

    for (const it of reconciledItems) {
      const installedQty = Math.max(0, Number(it.installedQuantity ?? it.dispatchedQuantity ?? 0));
      const unitPrice = Number(it.unitPrice || 0);
      if (installedQty <= 0) continue;
      const lineTotal = installedQty * unitPrice;
      subtotal += lineTotal;

      if (it.productId) {
        consumeStockForSale(db, it.productId, installedQty, it.selectedBarcodes || [], saleId);
      }

      saleItems.push({
        productId: it.productId || null,
        productName: it.productName,
        barcode: it.barcode || '',
        quantity: installedQty,
        costPrice: Number(it.costPrice || 0),
        actualPrice: unitPrice,
        sellingPrice: unitPrice,
        discountPercent: 0,
        discountAmount: 0,
        finalPrice: lineTotal,
        haveWarranty: false,
        warrantyPeriodType: 'year',
        warrantyPeriodValue: 0,
        returnedQuantity: 0,
        returnStatus: 'None',
      });
    }

    const finalAmount = Math.max(0, subtotal - discount);

    db.prepare(`
      INSERT INTO sales (
        id, invoice_number, bill_number, date, timestamp, customer_name, customer_phone,
        cashier_name, subtotal, discount_total, tax_rate, tax_amount, original_grand_total,
        grand_total, payment_method, upfront_paid_amount, paid_amount, credit_amount,
        credit_status, return_status, returned_amount, items_json, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, 0, 'None', 'None', 0, ?, ?)
    `).run(
      saleId,
      invoiceNumber,
      billNumber,
      today,
      now,
      job.customer_name,
      job.customer_phone,
      req.user?.name || 'Admin',
      subtotal,
      discount,
      finalAmount,
      finalAmount,
      paymentMethod,
      finalAmount,
      finalAmount,
      JSON.stringify(saleItems),
      `Settled from Security Register ${job.register_number}`
    );

    db.prepare(`
      UPDATE security_register
      SET status = 'Invoiced', items_json = ?, final_amount = ?, amount_paid = ?,
          payment_method = ?, sale_invoice_id = ?, invoice_number = ?, bill_number = ?, completed_date = ?
      WHERE id = ?
    `).run(
      JSON.stringify(reconciledItems),
      finalAmount,
      finalAmount,
      paymentMethod,
      saleId,
      invoiceNumber,
      billNumber,
      today,
      job.id
    );

    return { invoiceNumber, billNumber, saleId, finalAmount };
  });

  res.json(settled);
});

operationsRouter.delete('/security-register/:id', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM security_register WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});

// ==================== 3. REPAIRING LAB (REP) ====================
operationsRouter.get('/repairs', requireAuth, (req, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim().toLowerCase();
  const status = String(req.query.status || 'All');

  const rows = db.prepare('SELECT * FROM repair_jobs ORDER BY timestamp DESC').all() as any[];
  const mapped = rows.map((r) => ({
    id: r.id,
    jobTicketNumber: r.job_ticket_number,
    customerName: r.customer_name,
    customerPhone: r.customer_phone,
    customerAddress: r.customer_address,
    itemName: r.item_name,
    serialNumber: r.serial_number || '',
    itemFault: r.item_fault,
    accessoriesReceived: r.accessories_received,
    estimatedCost: Number(r.estimated_cost || 0),
    advancePaid: Number(r.advance_paid || 0),
    expectedDeliveryDate: r.expected_delivery_date,
    technicianName: r.technician_name || '',
    internalNotes: r.internal_notes || '',
    status: r.status,
    bookingDate: r.booking_date,
    bookingTime: r.booking_time,
    completedDate: r.completed_date,
    finalAmount: Number(r.final_amount || 0),
    repairExpense: Number(r.repair_expense || 0),
    netProfit: Number(r.final_amount || 0) - Number(r.repair_expense || 0),
    paymentMethod: r.payment_method,
    invoiceNumber: r.invoice_number,
    timestamp: r.timestamp,
  }));

  const completed = mapped.filter((r) => r.status === 'Completed');
  const kpis = {
    totalTickets: mapped.length,
    pendingRepairs: mapped.filter((r) => r.status === 'Pending').length,
    completedDelivered: completed.length,
    repairRevenue: completed.reduce((a, r) => a + r.finalAmount, 0),
    netProfit: completed.reduce((a, r) => a + (r.finalAmount - r.repairExpense), 0),
  };

  const filtered = mapped.filter((r) => {
    if (status !== 'All' && r.status !== status) return false;
    if (search && !`${r.jobTicketNumber} ${r.customerName} ${r.customerPhone} ${r.itemName} ${r.serialNumber} ${r.itemFault}`.toLowerCase().includes(search)) {
      return false;
    }
    return true;
  });

  res.json({ items: filtered, kpis });
});

operationsRouter.post('/repairs', requireAuth, (req, res) => {
  const b = req.body || {};
  if (!b.customerName?.trim() || !b.itemName?.trim() || !b.itemFault?.trim()) {
    res.status(400).json({ error: 'Customer name, item name, and fault description are required' });
    return;
  }

  const db = getDb();
  const created = withTransaction(db, () => {
    const ticketNo = nextSequence(db, 'REP', 'REP', { includeYear: true, padLength: 4 });
    const id = `rep-${Date.now()}`;
    const now = new Date();
    const bookingDate = now.toISOString().slice(0, 10);
    const bookingTime = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

    db.prepare(`
      INSERT INTO repair_jobs (
        id, job_ticket_number, customer_name, customer_phone, customer_address,
        item_name, serial_number, item_fault, accessories_received, estimated_cost,
        advance_paid, expected_delivery_date, technician_name, internal_notes,
        status, booking_date, booking_time, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?, ?)
    `).run(
      id,
      ticketNo,
      b.customerName.trim(),
      String(b.customerPhone || ''),
      String(b.customerAddress || ''),
      b.itemName.trim(),
      String(b.serialNumber || ''),
      b.itemFault.trim(),
      String(b.accessoriesReceived || ''),
      Number(b.estimatedCost || 0),
      Number(b.advancePaid || 0),
      String(b.expectedDeliveryDate || ''),
      String(b.technicianName || ''),
      String(b.internalNotes || ''),
      bookingDate,
      bookingTime,
      now.getTime()
    );

    return { id, jobTicketNumber: ticketNo, bookingDate, bookingTime };
  });

  res.status(201).json(created);
});

operationsRouter.post('/repairs/:id/complete', requireAuth, (req, res) => {
  const db = getDb();
  const job = db.prepare('SELECT * FROM repair_jobs WHERE id = ?').get(String(req.params.id)) as any;
  if (!job) {
    res.status(404).json({ error: 'Repair ticket not found' });
    return;
  }
  const b = req.body || {};
  const finalAmount = Number(b.finalAmount ?? job.estimated_cost ?? 0);
  const repairExpense = Number(b.repairExpense ?? 0);
  const paymentMethod = String(b.paymentMethod || 'Cash');
  const now = new Date();
  const completedDate = now.toISOString().slice(0, 10);
  const completedTime = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

  db.prepare(`
    UPDATE repair_jobs
    SET status = 'Completed', final_amount = ?, repair_expense = ?, payment_method = ?,
        completed_date = ?, completed_time = ?
    WHERE id = ?
  `).run(finalAmount, repairExpense, paymentMethod, completedDate, completedTime, job.id);

  res.json({ ok: true, finalAmount, repairExpense, netProfit: finalAmount - repairExpense });
});

operationsRouter.delete('/repairs/:id', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM repair_jobs WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});

// ==================== 4. WARRANTY CLAIM & RMA (CLM) ====================
function computeWarrantyValidity(saleDate: string, haveWarranty: boolean, type: string, value: number) {
  if (!haveWarranty || !value || value <= 0) {
    return { isActive: false, expiresOn: saleDate, periodLabel: '0 Year', remainingText: 'No Warranty' };
  }
  const start = new Date(`${saleDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) {
    return { isActive: false, expiresOn: saleDate, periodLabel: '0 Year', remainingText: 'No Warranty' };
  }
  const end = new Date(start);
  const t = String(type || 'year').toLowerCase();
  if (t.startsWith('month')) end.setUTCMonth(end.getUTCMonth() + value);
  else if (t.startsWith('day')) end.setUTCDate(end.getUTCDate() + value);
  else end.setUTCFullYear(end.getUTCFullYear() + value);

  const expiresOn = end.toISOString().slice(0, 10);
  const now = new Date();
  const diffDays = Math.ceil((end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  const unitLabel = t.startsWith('month') ? (value === 1 ? 'Month' : 'Months') : t.startsWith('day') ? 'Days' : value === 1 ? 'Year' : 'Years';
  const periodLabel = `${value} ${unitLabel}`;

  if (diffDays <= 0) {
    return { isActive: false, expiresOn, periodLabel, remainingText: 'Expired' };
  }
  const months = Math.floor(diffDays / 30);
  const days = diffDays % 30;
  const remainingText = months > 0 ? `${months} Months ${days} Days remaining` : `${days} Days remaining`;
  return { isActive: true, expiresOn, periodLabel, remainingText };
}

operationsRouter.get('/warranty/sold-items', requireAuth, (req, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim().toLowerCase();
  const filter = String(req.query.filter || 'all'); // all | active | expired

  const sales = db.prepare('SELECT * FROM sales ORDER BY timestamp DESC').all() as any[];
  const soldItems: any[] = [];

  for (const s of sales) {
    const items = JSON.parse(s.items_json || '[]');
    items.forEach((it: any, idx: number) => {
      if (Number(it.returnedQuantity || 0) >= Number(it.quantity || 1)) return;
      const w = computeWarrantyValidity(
        s.date,
        Boolean(it.haveWarranty),
        it.warrantyPeriodType || 'year',
        Number(it.warrantyPeriodValue || 0)
      );
      soldItems.push({
        key: `${s.id}-${idx}`,
        saleId: s.id,
        invoiceNumber: s.invoice_number,
        saleDate: s.date,
        customerName: s.customer_name,
        customerPhone: s.customer_phone || '',
        productId: it.productId || null,
        productName: it.productName,
        barcode: it.barcode || '',
        quantity: Number(it.quantity || 1),
        haveWarranty: Boolean(it.haveWarranty),
        warrantyPeriodType: it.warrantyPeriodType || 'year',
        warrantyPeriodValue: Number(it.warrantyPeriodValue || 0),
        ...w,
      });
    });
  }

  const filtered = soldItems.filter((item) => {
    if (filter === 'active' && !item.isActive) return false;
    if (filter === 'expired' && item.isActive) return false;
    if (search && !`${item.productName} ${item.barcode} ${item.customerName} ${item.customerPhone} ${item.invoiceNumber}`.toLowerCase().includes(search)) {
      return false;
    }
    return true;
  });

  res.json({
    items: filtered.slice(0, 120),
    counts: {
      all: soldItems.length,
      active: soldItems.filter((x) => x.isActive).length,
      expired: soldItems.filter((x) => !x.isActive).length,
    },
  });
});

operationsRouter.get('/warranty/claims', requireAuth, (req, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim().toLowerCase();
  const status = String(req.query.status || 'All');

  const rows = db.prepare('SELECT * FROM warranty_claims ORDER BY timestamp DESC').all() as any[];
  const mapped = rows.map((c) => ({
    id: c.id,
    claimNumber: c.claim_number,
    saleInvoiceId: c.sale_invoice_id,
    invoiceNumber: c.invoice_number,
    saleDate: c.sale_date,
    customerName: c.customer_name,
    customerPhone: c.customer_phone,
    productId: c.product_id,
    productName: c.product_name,
    barcode: c.barcode,
    quantity: Number(c.quantity || 1),
    haveWarranty: Boolean(c.have_warranty),
    isWarrantyValidAtClaim: Boolean(c.is_warranty_valid_at_claim),
    remainingWarrantyText: c.remaining_warranty_text,
    companyName: c.company_name,
    faultDescription: c.fault_description,
    sentToCompanyDate: c.sent_to_company_date,
    status: c.status,
    completedDate: c.completed_date,
    completionNotes: c.completion_notes,
    repairAmount: Number(c.repair_amount || 0),
    cargoCharges: Number(c.cargo_charges || 0),
    paymentStatus: c.payment_status,
    paymentMethod: c.payment_method || 'Cash',
    timestamp: c.timestamp,
  }));

  const kpis = {
    activeInRepair: mapped.filter((c) => c.status !== 'completed').length,
    completedRepairs: mapped.filter((c) => c.status === 'completed').length,
    totalClaims: mapped.length,
    expiredRepairFees: mapped.reduce((a, c) => a + c.repairAmount, 0),
    totalPaid: mapped.filter((c) => c.paymentStatus === 'paid').reduce((a, c) => a + c.repairAmount, 0),
    paidCount: mapped.filter((c) => c.paymentStatus === 'paid').length,
    pendingCharges: mapped.filter((c) => c.paymentStatus === 'pending').reduce((a, c) => a + c.repairAmount, 0),
    pendingCount: mapped.filter((c) => c.paymentStatus === 'pending').length,
    cashInflows: mapped.filter((c) => c.paymentStatus === 'paid' && c.paymentMethod === 'Cash').reduce((a, c) => a + c.repairAmount, 0),
    bankInflows: mapped.filter((c) => c.paymentStatus === 'paid' && c.paymentMethod !== 'Cash').reduce((a, c) => a + c.repairAmount, 0),
  };

  const filtered = mapped.filter((c) => {
    if (status === 'In Progress' && c.status === 'completed') return false;
    if (status === 'Completed' && c.status !== 'completed') return false;
    if (search && !`${c.claimNumber} ${c.invoiceNumber} ${c.customerName} ${c.productName} ${c.barcode} ${c.companyName}`.toLowerCase().includes(search)) {
      return false;
    }
    return true;
  });

  res.json({ items: filtered, kpis });
});

operationsRouter.post('/warranty/claims', requireAuth, (req, res) => {
  const b = req.body || {};
  if (!b.productName?.trim() || !b.companyName?.trim()) {
    res.status(400).json({ error: 'Product name and RMA company/service center are required' });
    return;
  }

  const db = getDb();
  const created = withTransaction(db, () => {
    const claimNo = nextSequence(db, 'CLM', 'CLM', { includeYear: true, padLength: 4 });
    const id = `claim-${Date.now()}`;
    const now = Date.now();
    const today = new Date().toISOString().slice(0, 10);
    const isValid = Boolean(b.isWarrantyValidAtClaim);
    const repairAmount = isValid ? 0 : Number(b.repairAmount || 0);
    const paymentStatus = isValid || repairAmount <= 0 ? 'free' : String(b.paymentStatus || 'pending');

    db.prepare(`
      INSERT INTO warranty_claims (
        id, claim_number, sale_invoice_id, invoice_number, sale_date, customer_name, customer_phone,
        product_id, product_name, barcode, quantity, have_warranty, warranty_period_type,
        warranty_period_value, warranty_start_date, warranty_end_date, is_warranty_valid_at_claim,
        remaining_warranty_text, company_name, fault_description, sent_to_company_date, status,
        repair_amount, cargo_charges, payment_status, payment_method, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_progress', ?, ?, ?, ?, ?)
    `).run(
      id,
      claimNo,
      b.saleInvoiceId || null,
      String(b.invoiceNumber || ''),
      String(b.saleDate || today),
      String(b.customerName || 'Walk-in'),
      String(b.customerPhone || ''),
      b.productId || null,
      b.productName.trim(),
      String(b.barcode || ''),
      Number(b.quantity || 1),
      b.haveWarranty ? 1 : 0,
      String(b.warrantyPeriodType || 'year'),
      Number(b.warrantyPeriodValue || 0),
      String(b.saleDate || today),
      String(b.warrantyEndDate || today),
      isValid ? 1 : 0,
      String(b.remainingWarrantyText || ''),
      b.companyName.trim(),
      String(b.faultDescription || ''),
      String(b.sentToCompanyDate || today),
      repairAmount,
      Number(b.cargoCharges || 0),
      paymentStatus,
      String(b.paymentMethod || 'Cash'),
      now
    );

    if (b.productId && b.barcode) {
      db.prepare(`UPDATE product_serials SET status = 'RMA_SENT' WHERE product_id = ? AND serial_code = ?`).run(
        b.productId,
        String(b.barcode)
      );
      logInventoryChange(db, {
        action: 'Warranty RMA',
        productId: b.productId,
        productName: b.productName.trim(),
        previousValue: 'Sold',
        newValue: `RMA -> ${b.companyName.trim()}`,
        reason: `Claim ${claimNo}: ${b.faultDescription || 'Dispatched to service center'}`,
        actorName: req.user?.name || 'Admin',
      });
    }

    return { id, claimNumber: claimNo };
  });

  res.status(201).json(created);
});

operationsRouter.post('/warranty/claims/:id/complete', requireAuth, (req, res) => {
  const db = getDb();
  const clm = db.prepare('SELECT * FROM warranty_claims WHERE id = ?').get(String(req.params.id)) as any;
  if (!clm) {
    res.status(404).json({ error: 'Warranty claim not found' });
    return;
  }
  const b = req.body || {};
  const today = new Date().toISOString().slice(0, 10);
  const nextPayStatus = b.paymentStatus || (Number(clm.repair_amount || 0) > 0 ? 'paid' : 'free');
  db.prepare(`
    UPDATE warranty_claims
    SET status = 'completed', completed_date = ?, completion_notes = ?, payment_status = ?, payment_method = ?
    WHERE id = ?
  `).run(today, String(b.completionNotes || 'Returned to customer'), nextPayStatus, String(b.paymentMethod || clm.payment_method || 'Cash'), clm.id);

  res.json({ ok: true });
});

operationsRouter.delete('/warranty/claims/:id', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM warranty_claims WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});
