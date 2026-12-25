import type { DatabaseSync } from 'node:sqlite';

export interface UnifiedLedgerRow {
  id: string;
  voucherNumber: string;
  type:
    | 'Sale'
    | 'Udhar Recovery'
    | 'Expense'
    | 'Supplier Payment'
    | 'Salary'
    | 'Sale Return'
    | 'Purchase Return'
    | 'Warranty / Repair';
  direction: 'Inflow' | 'Outflow';
  date: string;
  timestamp: number;
  partyName: string;
  partyPhone: string;
  refNo: string;
  tender: 'Cash' | 'Card' | 'Online' | 'Cheque';
  bankName: string;
  bankAccountMasked: string;
  category: string;
  description: string;
  amount: number; // positive for inflow, negative for outflow
  sourceId: string;
  actionType: 'Receipt' | 'Voucher';
}

export interface BalancesSummary {
  cashInflows: number;
  cashOutflows: number;
  cashNet: number;
  cardInflows: number;
  cardNet: number;
  onlineInflows: number;
  onlineOutflows: number;
  onlineNet: number;
  totalInflows: number;
  totalOutflows: number;
  netBalance: number;
  udharRecovered: number;
  warrantyAndRepairInflows: number;
  operatingExpenses: number;
  returnsTotal: number;
  returnsCount: number;
  supplierPaymentsTotal: number;
  supplierPaymentsCount: number;
}

function normalizeTender(method: string | null | undefined): 'Cash' | 'Card' | 'Online' | 'Cheque' {
  const m = String(method || 'Cash').toLowerCase();
  if (m.includes('online') || m.includes('bank')) return 'Online';
  if (m.includes('card')) return 'Card';
  if (m.includes('cheque') || m.includes('check')) return 'Cheque';
  return 'Cash';
}

export function buildUnifiedLedger(
  db: DatabaseSync,
  filters: { startDate?: string; endDate?: string } = {}
): UnifiedLedgerRow[] {
  const rows: UnifiedLedgerRow[] = [];
  const inRange = (dateStr: string) => {
    const d = (dateStr || '').slice(0, 10);
    if (filters.startDate && d < filters.startDate) return false;
    if (filters.endDate && d > filters.endDate) return false;
    return true;
  };

  // 1. Sales (cash, card, online, split, or upfront portion of credit)
  const sales = db.prepare('SELECT * FROM sales ORDER BY timestamp DESC').all() as any[];
  for (const s of sales) {
    if (!inRange(s.date)) continue;
    const items = (() => {
      try {
        return JSON.parse(s.items_json || '[]');
      } catch {
        return [];
      }
    })();
    const itemCount = items.length;

    if (s.payment_method === 'Split' && s.split_payments_json) {
      let splits: any[] = [];
      try {
        splits = JSON.parse(s.split_payments_json);
      } catch {
        splits = [];
      }
      if (Array.isArray(splits) && splits.length > 0) {
        splits.forEach((sp: any, idx: number) => {
          const amt = Number(sp.amount || 0);
          if (amt <= 0) return;
          const tender = normalizeTender(sp.method);
          rows.push({
            id: `led-sale-${s.id}-${idx}`,
            voucherNumber: s.invoice_number,
            type: 'Sale',
            direction: 'Inflow',
            date: s.date,
            timestamp: s.timestamp,
            partyName: s.customer_name || 'Walk-In Customer',
            partyPhone: s.customer_phone || '',
            refNo: s.bill_number || '',
            tender,
            bankName: tender === 'Online' ? s.bank_name || '' : '',
            bankAccountMasked: tender === 'Online' ? s.bank_account_masked || '' : '',
            category: 'Sale (Split)',
            description: `Sale · ${itemCount} items (Split ${sp.method})`,
            amount: amt,
            sourceId: s.id,
            actionType: 'Receipt',
          });
        });
        continue;
      }
    }

    if (s.payment_method === 'Credit') {
      const upfront = Number(s.upfront_paid_amount || 0);
      if (upfront > 0) {
        rows.push({
          id: `led-sale-${s.id}`,
          voucherNumber: s.invoice_number,
          type: 'Sale',
          direction: 'Inflow',
          date: s.date,
          timestamp: s.timestamp,
          partyName: s.customer_name || 'Walk-In Customer',
          partyPhone: s.customer_phone || '',
          refNo: s.bill_number || '',
          tender: 'Cash',
          bankName: '',
          bankAccountMasked: '',
          category: 'Credit Upfront',
          description: `Sale · ${itemCount} items (Upfront Cash on Udhar)`,
          amount: upfront,
          sourceId: s.id,
          actionType: 'Receipt',
        });
      }
      continue;
    }

    const grossCollected = Number(s.original_grand_total || s.grand_total || 0);
    if (grossCollected > 0) {
      const tender = normalizeTender(s.payment_method);
      rows.push({
        id: `led-sale-${s.id}`,
        voucherNumber: s.invoice_number,
        type: 'Sale',
        direction: 'Inflow',
        date: s.date,
        timestamp: s.timestamp,
        partyName: s.customer_name || 'Walk-In Customer',
        partyPhone: s.customer_phone || '',
        refNo: s.bill_number || '',
        tender,
        bankName: s.bank_name || '',
        bankAccountMasked: s.bank_account_masked || '',
        category: 'Sale',
        description: `Sale · ${itemCount} items`,
        amount: grossCollected,
        sourceId: s.id,
        actionType: 'Receipt',
      });
    }
  }

  // 2. Customer Credit (Udhar) Recoveries
  const crps = db.prepare('SELECT * FROM customer_credit_payments ORDER BY timestamp DESC').all() as any[];
  for (const cp of crps) {
    if (!inRange(cp.date)) continue;
    const tender = normalizeTender(cp.payment_method);
    rows.push({
      id: `led-crp-${cp.id}`,
      voucherNumber: cp.receipt_number,
      type: 'Udhar Recovery',
      direction: 'Inflow',
      date: cp.date,
      timestamp: cp.timestamp,
      partyName: cp.customer_name,
      partyPhone: cp.customer_phone || '',
      refNo: cp.invoice_number || '',
      tender,
      bankName: cp.bank_name || '',
      bankAccountMasked: cp.bank_account_masked || '',
      category: 'Udhar Recovery',
      description: cp.notes || `Customer Credit Installment Recovery (${cp.invoice_number})`,
      amount: Number(cp.amount || 0),
      sourceId: cp.id,
      actionType: 'Voucher',
    });
  }

  // 3. Sale Returns (Outflow)
  const saleReturns = db.prepare('SELECT * FROM sale_returns ORDER BY timestamp DESC').all() as any[];
  for (const sr of saleReturns) {
    if (!inRange(sr.date)) continue;
    const tender = normalizeTender(sr.refund_method);
    rows.push({
      id: `led-sr-${sr.id}`,
      voucherNumber: sr.return_number,
      type: 'Sale Return',
      direction: 'Outflow',
      date: sr.date,
      timestamp: sr.timestamp,
      partyName: sr.customer_name || 'Walk-In Customer',
      partyPhone: sr.customer_phone || '',
      refNo: sr.invoice_number || '',
      tender,
      bankName: sr.bank_name || '',
      bankAccountMasked: sr.bank_account_masked || '',
      category: 'Sale Return',
      description: `Customer Return & Refund Disbursed (${sr.reason || 'Return'})`,
      amount: -Math.abs(Number(sr.total_refund_amount || 0)),
      sourceId: sr.id,
      actionType: 'Voucher',
    });
  }

  // 4. Operating Expenses (exclude mirrored Sale Return / Customer Refund rows so we never double-deduct!)
  const expenses = db.prepare('SELECT * FROM expenses ORDER BY timestamp DESC').all() as any[];
  for (const ex of expenses) {
    if (!inRange(ex.date)) continue;
    if (String(ex.category).toLowerCase().includes('sale return') || String(ex.voucher_number).startsWith('REF-')) {
      continue;
    }
    const tender = normalizeTender(ex.payment_method);
    rows.push({
      id: `led-exp-${ex.id}`,
      voucherNumber: ex.voucher_number,
      type: 'Expense',
      direction: 'Outflow',
      date: ex.date,
      timestamp: ex.timestamp,
      partyName: ex.title,
      partyPhone: '',
      refNo: ex.category,
      tender,
      bankName: ex.bank_name || '',
      bankAccountMasked: ex.bank_account_masked || '',
      category: ex.category,
      description: ex.notes || ex.title,
      amount: -Math.abs(Number(ex.amount || 0)),
      sourceId: ex.id,
      actionType: 'Voucher',
    });
  }

  // 5. Supplier Payments (Outflow)
  const spvs = db.prepare('SELECT * FROM supplier_payments ORDER BY date DESC').all() as any[];
  for (const sp of spvs) {
    if (!inRange(sp.date)) continue;
    const tender = normalizeTender(sp.payment_method);
    rows.push({
      id: `led-spv-${sp.id}`,
      voucherNumber: sp.voucher_number,
      type: 'Supplier Payment',
      direction: 'Outflow',
      date: sp.date,
      timestamp: new Date(sp.created_at || sp.date).getTime() || Date.now(),
      partyName: sp.supplier_name,
      partyPhone: '',
      refNo: sp.reference_number || '',
      tender,
      bankName: sp.bank_name || '',
      bankAccountMasked: sp.bank_account_masked || '',
      category: 'Supplier Payment',
      description: sp.notes || `Supplier payment to ${sp.supplier_name}`,
      amount: -Math.abs(Number(sp.amount || 0)),
      sourceId: sp.id,
      actionType: 'Voucher',
    });
  }

  // 6. Upfront Cash/Online Paid Purchases (when not already covered by separate SPV)
  const purchases = db.prepare('SELECT * FROM purchases WHERE upfront_paid_amount > 0').all() as any[];
  for (const p of purchases) {
    if (!inRange(p.date)) continue;
    if (p.payment_status === 'Returned') continue;
    const tender = normalizeTender(p.payment_method);
    rows.push({
      id: `led-pur-${p.id}`,
      voucherNumber: p.purchase_number,
      type: 'Supplier Payment',
      direction: 'Outflow',
      date: p.date,
      timestamp: p.timestamp,
      partyName: p.supplier_name,
      partyPhone: '',
      refNo: p.bill_number || '',
      tender,
      bankName: p.bank_name || '',
      bankAccountMasked: p.bank_account_masked || '',
      category: 'Purchase Upfront',
      description: `Upfront purchase payment (${p.purchase_number})`,
      amount: -Math.abs(Number(p.upfront_paid_amount || 0)),
      sourceId: p.id,
      actionType: 'Voucher',
    });
  }

  // 7. Staff Salaries Paid & Advances
  const salaries = db.prepare(`SELECT * FROM staff_salaries WHERE paid_amount > 0`).all() as any[];
  for (const sal of salaries) {
    const salDate = (sal.paid_at || sal.created_at || '').slice(0, 10);
    if (!inRange(salDate)) continue;
    const tender = normalizeTender(sal.payment_method);
    rows.push({
      id: `led-sal-${sal.id}`,
      voucherNumber: sal.slip_number,
      type: 'Salary',
      direction: 'Outflow',
      date: salDate,
      timestamp: new Date(sal.paid_at || sal.created_at).getTime() || Date.now(),
      partyName: sal.staff_name,
      partyPhone: '',
      refNo: sal.month_key,
      tender,
      bankName: '',
      bankAccountMasked: '',
      category: 'Staff Salary',
      description: `Monthly Payroll (${sal.month_key})`,
      amount: -Math.abs(Number(sal.paid_amount || 0)),
      sourceId: sal.id,
      actionType: 'Voucher',
    });
  }

  // 8. Paid Warranty Claims & Completed Repairs (not already tied to a POS sale invoice)
  const paidClaims = db.prepare(`SELECT * FROM warranty_claims WHERE payment_status = 'paid' AND repair_amount > 0`).all() as any[];
  for (const clm of paidClaims) {
    const cdate = clm.completed_date || clm.sent_to_company_date || clm.sale_date;
    if (!inRange(cdate)) continue;
    const tender = normalizeTender(clm.payment_method);
    rows.push({
      id: `led-clm-${clm.id}`,
      voucherNumber: clm.claim_number,
      type: 'Warranty / Repair',
      direction: 'Inflow',
      date: cdate,
      timestamp: clm.timestamp,
      partyName: clm.customer_name,
      partyPhone: clm.customer_phone || '',
      refNo: clm.invoice_number || '',
      tender,
      bankName: '',
      bankAccountMasked: '',
      category: 'Warranty Repair Fee',
      description: `Paid repair fee for ${clm.product_name}`,
      amount: Math.abs(Number(clm.repair_amount || 0)),
      sourceId: clm.id,
      actionType: 'Voucher',
    });
  }

  const repairs = db
    .prepare(`SELECT * FROM repair_jobs WHERE status = 'Completed' AND final_amount > 0 AND (sale_invoice_id IS NULL OR sale_invoice_id = '')`)
    .all() as any[];
  for (const rep of repairs) {
    const rdate = rep.completed_date || rep.booking_date;
    if (!inRange(rdate)) continue;
    const tender = normalizeTender(rep.payment_method);
    rows.push({
      id: `led-rep-${rep.id}`,
      voucherNumber: rep.job_ticket_number,
      type: 'Warranty / Repair',
      direction: 'Inflow',
      date: rdate,
      timestamp: rep.timestamp,
      partyName: rep.customer_name,
      partyPhone: rep.customer_phone || '',
      refNo: rep.job_ticket_number,
      tender,
      bankName: rep.bank_name || '',
      bankAccountMasked: rep.bank_account_masked || '',
      category: 'Repairing Lab',
      description: `Repair billed: ${rep.item_name}`,
      amount: Math.abs(Number(rep.final_amount || 0)),
      sourceId: rep.id,
      actionType: 'Voucher',
    });
  }

  rows.sort((a, b) => b.timestamp - a.timestamp);
  return rows;
}

export function summarizeBalances(rows: UnifiedLedgerRow[]): BalancesSummary {
  const s: BalancesSummary = {
    cashInflows: 0,
    cashOutflows: 0,
    cashNet: 0,
    cardInflows: 0,
    cardNet: 0,
    onlineInflows: 0,
    onlineOutflows: 0,
    onlineNet: 0,
    totalInflows: 0,
    totalOutflows: 0,
    netBalance: 0,
    udharRecovered: 0,
    warrantyAndRepairInflows: 0,
    operatingExpenses: 0,
    returnsTotal: 0,
    returnsCount: 0,
    supplierPaymentsTotal: 0,
    supplierPaymentsCount: 0,
  };

  for (const r of rows) {
    const abs = Math.abs(r.amount);
    if (r.direction === 'Inflow') {
      s.totalInflows += abs;
      if (r.tender === 'Cash') s.cashInflows += abs;
      else if (r.tender === 'Card') s.cardInflows += abs;
      else if (r.tender === 'Online') s.onlineInflows += abs;

      if (r.type === 'Udhar Recovery') s.udharRecovered += abs;
      if (r.type === 'Warranty / Repair') s.warrantyAndRepairInflows += abs;
    } else {
      s.totalOutflows += abs;
      if (r.tender === 'Cash') s.cashOutflows += abs;
      else if (r.tender === 'Online') s.onlineOutflows += abs;

      if (r.type === 'Expense') s.operatingExpenses += abs;
      if (r.type === 'Sale Return') {
        s.returnsTotal += abs;
        s.returnsCount++;
      }
      if (r.type === 'Supplier Payment') {
        s.supplierPaymentsTotal += abs;
        s.supplierPaymentsCount++;
      }
    }
  }

  s.cashNet = s.cashInflows - s.cashOutflows;
  s.cardNet = s.cardInflows;
  s.onlineNet = s.onlineInflows - s.onlineOutflows;
  s.netBalance = s.totalInflows - s.totalOutflows;
  return s;
}

export function getLiveLiquidFunds(db: DatabaseSync): { cashAvailable: number; bankAvailable: number } {
  const allLedger = buildUnifiedLedger(db);
  const summary = summarizeBalances(allLedger);
  const bankSum = db
    .prepare(`SELECT COALESCE(SUM(current_balance), 0) as total FROM bank_accounts WHERE is_active = 1`)
    .get() as { total: number };
  return {
    cashAvailable: Math.max(0, summary.cashNet),
    bankAvailable: Math.max(0, bankSum.total || summary.onlineNet),
  };
}
