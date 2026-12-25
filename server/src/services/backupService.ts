import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../db/database.js';
import { extractTrailingNumber, setSequenceFloor } from './sequenceService.js';
import { maskAccountNumber } from './cipherService.js';

export interface ImportSummary {
  products: number;
  productSerials: number;
  duplicateSerialsDetected: string[];
  brands: number;
  categories: number;
  customers: number;
  suppliersActive: number;
  suppliersArchived: number;
  sales: number;
  saleItems: number;
  saleReturns: number;
  creditPayments: number;
  quotations: number;
  securityJobs: number;
  repairJobs: number;
  warrantyClaims: number;
  purchases: number;
  purchaseReturns: number;
  supplierPayments: number;
  staff: number;
  advances: number;
  attendance: number;
  salaries: number;
  banks: number;
  bankAccounts: number;
  expenseCategories: number;
  expenses: number;
  inventoryLogs: number;
  roles: number;
  users: number;
}

function asNumber(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function asString(v: unknown, fallback = ''): string {
  return v === null || v === undefined ? fallback : String(v);
}

function normalizeName(v: string): string {
  return v.trim().toLowerCase().replace(/\s+/g, ' ');
}

function hashPasswordIfNeeded(raw: string): string {
  if (!raw) return bcrypt.hashSync('admin123', 10);
  if (raw.startsWith('$2a$') || raw.startsWith('$2b$') || raw.startsWith('$2y$')) return raw;
  return bcrypt.hashSync(raw, 10);
}

export function importLegacyBackup(db: DatabaseSync, rawData: Record<string, any>): ImportSummary {
  const summary: ImportSummary = {
    products: 0,
    productSerials: 0,
    duplicateSerialsDetected: [],
    brands: 0,
    categories: 0,
    customers: 0,
    suppliersActive: 0,
    suppliersArchived: 0,
    sales: 0,
    saleItems: 0,
    saleReturns: 0,
    creditPayments: 0,
    quotations: 0,
    securityJobs: 0,
    repairJobs: 0,
    warrantyClaims: 0,
    purchases: 0,
    purchaseReturns: 0,
    supplierPayments: 0,
    staff: 0,
    advances: 0,
    attendance: 0,
    salaries: 0,
    banks: 0,
    bankAccounts: 0,
    expenseCategories: 0,
    expenses: 0,
    inventoryLogs: 0,
    roles: 0,
    users: 0,
  };

  withTransaction(db, () => {
    // Clear tables in reverse FK dependency order for clean idempotent re-import
    const tablesToClear = [
      'sale_items',
      'sale_returns',
      'customer_credit_payments',
      'sales',
      'quotations',
      'security_register',
      'repair_jobs',
      'warranty_claims',
      'purchase_returns',
      'supplier_payments',
      'purchases',
      'staff_attendance',
      'staff_advances',
      'staff_salaries',
      'staff',
      'expenses',
      'expense_categories',
      'bank_accounts',
      'banks',
      'inventory_logs',
      'product_serials',
      'products',
      'brands',
      'categories',
      'customers',
      'suppliers',
      'users',
      'roles',
      'sequences',
    ];
    for (const t of tablesToClear) {
      db.exec(`DELETE FROM ${t}`);
    }

    // 1. Settings
    const s = rawData.camera_pos_settings || {};
    db.prepare(`
      UPDATE store_settings SET
        shop_name = ?, shop_address = ?, contact_number = ?, whatsapp_number = ?,
        email_address = ?, website = ?, logo_url = ?, currency = ?, tax_rate = ?,
        receipt_header = ?, receipt_footer1 = ?, receipt_footer2 = ?,
        invoice_prefix = ?, bill_prefix = ?, invoice_notes = ?, terms_conditions = ?,
        quotation_prefix = ?, quotation_default_validity_days = ?, quotation_default_notes = ?,
        quotation_terms_conditions = ?, quotation_footer_note = ?,
        printer_brand = ?, printer_model = ?, printer_paper_width = ?, printer_speed = ?,
        auto_print_on_checkout = ?, updated_at = datetime('now')
      WHERE id = 1
    `).run(
      asString(s.shopName, 'Five Star Electronics Plus'),
      asString(s.shopAddress, ''),
      asString(s.contactNumber, ''),
      asString(s.whatsappNumber, ''),
      asString(s.emailAddress, ''),
      asString(s.website, ''),
      asString(s.logoUrl, ''),
      asString(s.currency, 'PKR'),
      asNumber(s.taxRate, 0),
      asString(s.receiptHeader, ''),
      asString(s.receiptFooter1, ''),
      asString(s.receiptFooter2, ''),
      asString(s.invoicePrefix, 'INV'),
      asString(s.billPrefix, 'BILL'),
      asString(s.invoiceNotes, ''),
      asString(s.termsConditions, ''),
      asString(s.quotationPrefix, 'QT'),
      asNumber(s.quotationDefaultValidityDays, 3),
      asString(s.quotationDefaultNotes, ''),
      asString(s.quotationTermsConditions, ''),
      asString(s.quotationFooterNote, ''),
      asString(s.printerBrand, 'Itech'),
      asString(s.printerModel, 'IT900U'),
      asString(s.printerPaperWidth, '80mm'),
      asString(s.printerSpeed, '200 MM/S'),
      s.autoPrintOnCheckout ? 1 : 0
    );

    // 2. Roles
    const insertRole = db.prepare(
      'INSERT OR REPLACE INTO roles (id, name, description, is_system, permissions_json) VALUES (?, ?, ?, ?, ?)'
    );
    const rolesArr = Array.isArray(rawData.camera_pos_roles) ? rawData.camera_pos_roles : [];
    for (const r of rolesArr) {
      insertRole.run(
        asString(r.id),
        asString(r.name),
        asString(r.description),
        r.isSystem ? 1 : 0,
        JSON.stringify(r.permissions || {})
      );
      summary.roles++;
    }
    if (summary.roles === 0) {
      insertRole.run('role-admin', 'Admin', 'Full system access', 1, JSON.stringify({ all: true }));
      summary.roles = 1;
    }

    // 3. Users
    const insertUser = db.prepare(
      'INSERT OR REPLACE INTO users (id, name, email, password_hash, role_id, status, avatar, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const validRoleIds = new Set(rolesArr.map((r: any) => String(r.id)));
    if (validRoleIds.size === 0) validRoleIds.add('role-admin');
    const usersArr = Array.isArray(rawData.camera_pos_users) ? rawData.camera_pos_users : [];
    for (const u of usersArr) {
      const roleId = validRoleIds.has(String(u.roleId)) ? String(u.roleId) : 'role-admin';
      insertUser.run(
        asString(u.id),
        asString(u.name),
        asString(u.email),
        hashPasswordIfNeeded(asString(u.password)),
        roleId,
        asString(u.status, 'Active'),
        asString(u.avatar),
        asString(u.createdAt, new Date().toISOString())
      );
      summary.users++;
    }

    // 4. Brands & Categories
    const insertBrand = db.prepare(
      'INSERT OR REPLACE INTO brands (id, name, normalized_name, created_at) VALUES (?, ?, ?, ?)'
    );
    for (const b of rawData.camera_pos_brands || []) {
      const name = asString(b.name).trim();
      insertBrand.run(asString(b.id), name, normalizeName(name), asString(b.createdAt, new Date().toISOString()));
      summary.brands++;
    }

    const insertCategory = db.prepare(
      'INSERT OR REPLACE INTO categories (id, name, normalized_name, created_at) VALUES (?, ?, ?, ?)'
    );
    for (const c of rawData.camera_pos_categories || []) {
      const name = asString(c.name).trim();
      insertCategory.run(asString(c.id), name, normalizeName(name), asString(c.createdAt, new Date().toISOString()));
      summary.categories++;
    }

    // 5. Suppliers (active + reconstruct archived suppliers referenced in purchases)
    const insertSupplier = db.prepare(`
      INSERT OR REPLACE INTO suppliers (
        id, name, brand_id, brand_name, contact_person, phone, email, address,
        opening_balance, opening_balance_type, credit_balance, debit_balance, is_archived, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const knownSupplierIds = new Set<string>();
    for (const sup of rawData.camera_pos_suppliers || []) {
      const id = asString(sup.id);
      knownSupplierIds.add(id);
      insertSupplier.run(
        id,
        asString(sup.name),
        sup.brandId ?? null,
        asString(sup.brandName),
        sup.contactPerson ?? null,
        sup.phone ?? null,
        sup.email ?? null,
        sup.address ?? null,
        asNumber(sup.openingBalance, 0),
        asString(sup.openingBalanceType, 'None'),
        asNumber(sup.creditBalance, 0),
        asNumber(sup.debitBalance, 0),
        0,
        asString(sup.createdAt, new Date().toISOString().slice(0, 10))
      );
      summary.suppliersActive++;
    }

    // Reconstruct archived suppliers referenced by historical purchases so referential integrity holds
    for (const pur of rawData.camera_pos_purchases || []) {
      const sid = pur.supplierId ? String(pur.supplierId) : '';
      if (sid && !knownSupplierIds.has(sid)) {
        knownSupplierIds.add(sid);
        insertSupplier.run(
          sid,
          asString(pur.supplierName, 'Historical Supplier'),
          null,
          asString(pur.brandName),
          null,
          null,
          null,
          null,
          0,
          'None',
          0,
          0,
          1,
          asString(pur.date, new Date().toISOString().slice(0, 10))
        );
        summary.suppliersArchived++;
      }
    }

    // 6. Products & Serialized Unit Barcodes
    const insertProduct = db.prepare(`
      INSERT OR REPLACE INTO products (
        id, name, sku, barcode, is_auto_barcode, has_serial_tracking, is_non_barcode,
        brand, category, cost_price, price, cost_code, stock, description,
        have_warranty, warranty_period_type, warranty_period_value,
        supplier_id, supplier_name, source_module, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertSerial = db.prepare(`
      INSERT INTO product_serials (id, product_id, serial_code, status)
      VALUES (?, ?, ?, 'IN_STOCK')
    `);

    const seenSerials = new Set<string>();
    const productCostMap = new Map<string, number>();

    for (const p of rawData.camera_pos_products || []) {
      const id = asString(p.id);
      const barcode = asString(p.barcode).trim();
      const unitBarcodes: string[] = Array.isArray(p.unitBarcodes)
        ? p.unitBarcodes.map((x: any) => String(x || '').trim()).filter(Boolean)
        : Array.isArray(p.barcodes)
          ? p.barcodes.map((x: any) => String(x || '').trim()).filter(Boolean)
          : [];
      const hasSerialTracking = Boolean(p.hasSerialTracking) || unitBarcodes.length > 0;
      const isNonBarcode = !barcode && unitBarcodes.length === 0;
      const costPrice = asNumber(p.costPrice, 0);
      productCostMap.set(id, costPrice);

      insertProduct.run(
        id,
        asString(p.name),
        asString(p.sku),
        barcode,
        p.isAutoBarcode ? 1 : 0,
        hasSerialTracking ? 1 : 0,
        isNonBarcode ? 1 : 0,
        asString(p.brand, 'NON BRANDED PRODUCT'),
        asString(p.category, 'Accessories'),
        costPrice,
        asNumber(p.price, 0),
        asString(p.costCode),
        asNumber(p.stock, 0),
        asString(p.description),
        p.haveWarranty ? 1 : 0,
        asString(p.warrantyPeriodType, 'year'),
        asNumber(p.warrantyPeriodValue, 0),
        p.supplierId ? String(p.supplierId) : null,
        asString(p.supplierName),
        barcode.startsWith('CUSTOM-') ? 'security_register' : 'catalog',
        asString(p.createdAt, new Date().toISOString().slice(0, 10))
      );
      summary.products++;

      for (const code of unitBarcodes) {
        if (seenSerials.has(code)) {
          summary.duplicateSerialsDetected.push(code);
        } else {
          seenSerials.add(code);
        }
        insertSerial.run(`ser-${crypto.randomUUID().slice(0, 12)}`, id, code);
        summary.productSerials++;
      }
    }

    // 7. Inventory Logs
    const insertLog = db.prepare(`
      INSERT OR REPLACE INTO inventory_logs (
        id, date_label, timestamp, action, product_id, product_name, previous_value, new_value, reason, actor_name
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const log of rawData.camera_pos_inventory_logs || []) {
      insertLog.run(
        asString(log.id),
        asString(log.date),
        asNumber(log.timestamp, Date.now()),
        asString(log.action),
        log.productId ? String(log.productId) : null,
        asString(log.productName),
        asString(log.previousValue),
        asString(log.newValue),
        asString(log.reason),
        'Admin'
      );
      summary.inventoryLogs++;
    }

    // 8. Customers
    const insertCustomer = db.prepare(`
      INSERT OR REPLACE INTO customers (id, name, phone, email, orders_count, total_spent, credit_balance, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of rawData.camera_pos_customers || []) {
      insertCustomer.run(
        asString(c.id),
        asString(c.name),
        asString(c.phone),
        asString(c.email),
        asNumber(c.ordersCount, 0),
        asNumber(c.totalSpent, 0),
        asNumber(c.creditBalance, 0),
        asString(c.createdAt, new Date().toISOString().slice(0, 10))
      );
      summary.customers++;
    }

    // 9. Banks & Bank Accounts
    const insertBank = db.prepare(
      'INSERT OR REPLACE INTO banks (id, name, code, is_active, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    for (const b of rawData.camera_pos_banks || []) {
      insertBank.run(
        asString(b.id),
        asString(b.name),
        asString(b.code),
        b.isActive === false ? 0 : 1,
        asString(b.createdAt, new Date().toISOString())
      );
      summary.banks++;
    }

    const insertBankAcc = db.prepare(`
      INSERT OR REPLACE INTO bank_accounts (
        id, bank_id, bank_name, account_title, account_number, account_type,
        branch_name, ifsc_code, opening_balance, current_balance, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const a of rawData.camera_pos_bank_accounts || []) {
      insertBankAcc.run(
        asString(a.id),
        asString(a.bankId),
        asString(a.bankName),
        asString(a.accountTitle),
        asString(a.accountNumber),
        asString(a.accountType, 'Current'),
        asString(a.branchName),
        a.ifscCode ?? null,
        asNumber(a.openingBalance, 0),
        asNumber(a.currentBalance, 0),
        a.isActive === false ? 0 : 1,
        asString(a.createdAt, new Date().toISOString())
      );
      summary.bankAccounts++;
    }

    // 10. Sales & Sale Items
    const insertSale = db.prepare(`
      INSERT OR REPLACE INTO sales (
        id, invoice_number, bill_number, date, timestamp, customer_name, customer_phone,
        cashier_name, subtotal, discount_total, tax_rate, tax_amount, original_grand_total,
        grand_total, payment_method, split_payments_json, bank_id, bank_name, bank_account_id,
        bank_account_masked, upfront_paid_amount, paid_amount, credit_amount, credit_due_date,
        credit_status, return_status, returned_amount, returned_items_log_json, items_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertSaleItem = db.prepare(`
      INSERT INTO sale_items (
        id, sale_id, product_id, product_name, barcode, serials_json, quantity, returned_quantity,
        cost_price, actual_price, selling_price, discount_percent, discount_amount, final_price,
        have_warranty, warranty_period_type, warranty_period_value, return_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    let maxInv = 0;
    let maxBill = 0;
    for (const sale of rawData.camera_pos_sales || []) {
      const id = asString(sale.id);
      const invNo = asString(sale.invoiceNumber);
      const billNo = asString(sale.billNumber, invNo.replace(/^INV/, 'BILL'));
      maxInv = Math.max(maxInv, extractTrailingNumber(invNo));
      maxBill = Math.max(maxBill, extractTrailingNumber(billNo));
      const items = Array.isArray(sale.items) ? sale.items : [];

      // Derive true returnStatus from returnedAmount / item quantities
      const returnedAmount = asNumber(sale.returnedAmount, 0);
      const allReturned = items.length > 0 && items.every((it: any) => asNumber(it.returnedQuantity, 0) >= asNumber(it.quantity, 0));
      const someReturned = returnedAmount > 0 || items.some((it: any) => asNumber(it.returnedQuantity, 0) > 0);
      const computedReturnStatus = allReturned ? 'Returned' : someReturned ? 'Partial' : asString(sale.returnStatus, 'None');

      insertSale.run(
        id,
        invNo,
        billNo,
        asString(sale.date),
        asNumber(sale.timestamp, Date.now()),
        asString(sale.customerName, 'Walk-In Customer'),
        asString(sale.customerPhone),
        asString(sale.cashierName, 'Admin'),
        asNumber(sale.subtotal, 0),
        asNumber(sale.discountTotal, 0),
        asNumber(sale.taxRate, 0),
        asNumber(sale.taxAmount, 0),
        asNumber(sale.originalGrandTotal, asNumber(sale.grandTotal, 0)),
        asNumber(sale.grandTotal, 0),
        asString(sale.paymentMethod, 'Cash'),
        sale.splitPayments ? JSON.stringify(sale.splitPayments) : null,
        sale.bankId ?? null,
        sale.bankName ?? null,
        sale.bankAccountId ?? null,
        sale.bankAccountMasked ?? null,
        asNumber(sale.upfrontPaidAmount, 0),
        asNumber(sale.paidAmount, 0),
        asNumber(sale.creditAmount, 0),
        sale.creditDueDate ?? null,
        asString(sale.creditStatus, 'None'),
        computedReturnStatus,
        returnedAmount,
        sale.returnedItemsLog ? JSON.stringify(sale.returnedItemsLog) : null,
        JSON.stringify(items)
      );
      summary.sales++;

      items.forEach((it: any, idx: number) => {
        const serialList = Array.isArray(it.selectedBarcodes)
          ? it.selectedBarcodes
          : it.barcode
            ? String(it.barcode)
                .split(',')
                .map((x: string) => x.trim())
                .filter(Boolean)
            : [];
        const prodId = it.productId ? String(it.productId) : null;
        const unitCost = prodId && productCostMap.has(prodId) ? productCostMap.get(prodId)! : asNumber(it.costPrice, 0);
        insertSaleItem.run(
          `si-${id}-${idx}`,
          id,
          prodId,
          asString(it.productName),
          asString(it.barcode),
          JSON.stringify(serialList),
          asNumber(it.quantity, 1),
          asNumber(it.returnedQuantity, 0),
          unitCost,
          asNumber(it.actualPrice, asNumber(it.sellingPrice, 0)),
          asNumber(it.sellingPrice, 0),
          asNumber(it.discountPercent, 0),
          asNumber(it.discountAmount, 0),
          asNumber(it.finalPrice, 0),
          it.haveWarranty ? 1 : 0,
          asString(it.warrantyPeriodType, 'year'),
          asNumber(it.warrantyPeriodValue, 0),
          asString(it.returnStatus, 'None')
        );
        summary.saleItems++;
      });
    }
    setSequenceFloor(db, 'INV', asString(s.invoicePrefix, 'INV'), maxInv, { includeYear: false, padLength: 6 });
    setSequenceFloor(db, 'BILL', asString(s.billPrefix, 'BILL'), maxBill, { includeYear: false, padLength: 6 });

    // 11. Sale Returns
    const insertSR = db.prepare(`
      INSERT OR REPLACE INTO sale_returns (
        id, return_number, sale_invoice_id, invoice_number, bill_number, customer_name,
        customer_phone, items_json, total_refund_amount, refund_method, bank_id, bank_name,
        bank_account_id, bank_account_masked, reason, date, timestamp, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let maxSR = 0;
    for (const sr of rawData.camera_pos_sale_returns_v1 || []) {
      const rno = asString(sr.returnNumber);
      maxSR = Math.max(maxSR, extractTrailingNumber(rno));
      insertSR.run(
        asString(sr.id),
        rno,
        asString(sr.saleInvoiceId),
        asString(sr.invoiceNumber),
        asString(sr.billNumber),
        asString(sr.customerName, 'Walk-In Customer'),
        asString(sr.customerPhone),
        JSON.stringify(sr.items || []),
        asNumber(sr.totalRefundAmount, 0),
        asString(sr.refundMethod, 'Cash'),
        sr.bankId ?? null,
        sr.bankName ?? null,
        sr.bankAccountId ?? null,
        sr.bankAccountMasked ?? null,
        asString(sr.reason, 'Customer Return'),
        asString(sr.date),
        asNumber(sr.timestamp, Date.now()),
        asString(sr.createdAt, new Date().toISOString())
      );
      summary.saleReturns++;
    }
    setSequenceFloor(db, 'SR', 'SR', maxSR, { includeYear: true, padLength: 4, year: '2026' });

    // 12. Customer Credit (Udhar) Payments
    const insertCRP = db.prepare(`
      INSERT OR REPLACE INTO customer_credit_payments (
        id, receipt_number, sale_invoice_id, invoice_number, bill_number, customer_name,
        customer_phone, amount, payment_method, bank_id, bank_name, bank_account_id,
        bank_account_masked, date, notes, timestamp, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let maxCRP = 0;
    for (const cp of rawData.camera_pos_customer_credit_payments_v1 || []) {
      const rno = asString(cp.receiptNumber);
      maxCRP = Math.max(maxCRP, extractTrailingNumber(rno));
      insertCRP.run(
        asString(cp.id),
        rno,
        asString(cp.saleInvoiceId),
        asString(cp.invoiceNumber),
        asString(cp.billNumber),
        asString(cp.customerName),
        asString(cp.customerPhone),
        asNumber(cp.amount, 0),
        asString(cp.paymentMethod, 'Cash'),
        cp.bankId ?? null,
        cp.bankName ?? null,
        cp.bankAccountId ?? null,
        cp.bankAccountMasked ?? null,
        asString(cp.date),
        asString(cp.notes),
        asNumber(cp.timestamp, Date.now()),
        asString(cp.createdAt, new Date().toISOString())
      );
      summary.creditPayments++;
    }
    setSequenceFloor(db, 'CRP', 'CRP', maxCRP, { includeYear: true, padLength: 4, year: '2026' });

    // 13. Quotations
    const insertQT = db.prepare(`
      INSERT OR REPLACE INTO quotations (
        id, quotation_number, date, valid_until, customer_name, customer_phone, customer_address,
        items_json, subtotal, discount_total, tax_percent, tax_amount, total_amount,
        terms_and_conditions, status, created_by_name, timestamp, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let maxQT = 0;
    for (const q of rawData.camera_pos_quotations_v1 || []) {
      const qno = asString(q.quotationNumber);
      maxQT = Math.max(maxQT, extractTrailingNumber(qno));
      insertQT.run(
        asString(q.id),
        qno,
        asString(q.date),
        asString(q.validUntil),
        asString(q.customerName),
        asString(q.customerPhone),
        asString(q.customerAddress),
        JSON.stringify(q.items || []),
        asNumber(q.subtotal, 0),
        asNumber(q.discountTotal, 0),
        asNumber(q.taxPercent, 0),
        asNumber(q.taxAmount, 0),
        asNumber(q.totalAmount, 0),
        asString(q.termsAndConditions),
        asString(q.status, 'Draft'),
        asString(q.createdByName, 'Admin'),
        asNumber(q.timestamp, Date.now()),
        asString(q.createdAt, new Date().toISOString())
      );
      summary.quotations++;
    }
    setSequenceFloor(db, 'QT', asString(s.quotationPrefix, 'QT'), maxQT, { includeYear: true, padLength: 4, year: '2026' });

    // 14. Security Register
    const insertSec = db.prepare(`
      INSERT OR REPLACE INTO security_register (
        id, register_number, date, customer_name, customer_phone, customer_address,
        technician_name, status, items_json, dispatched_total_amount, final_amount,
        amount_paid, payment_method, bank_id, bank_name, bank_account_id, bank_account_masked,
        sale_invoice_id, invoice_number, bill_number, completed_date, notes, timestamp, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let maxSec = 0;
    for (const sec of rawData.camera_pos_security_register_v1 || []) {
      const rno = asString(sec.registerNumber);
      maxSec = Math.max(maxSec, extractTrailingNumber(rno));
      insertSec.run(
        asString(sec.id),
        rno,
        asString(sec.date),
        asString(sec.customerName),
        asString(sec.customerPhone),
        asString(sec.customerAddress),
        asString(sec.technicianName, 'Store Technician'),
        asString(sec.status, 'Pending'),
        JSON.stringify(sec.items || []),
        asNumber(sec.dispatchedTotalAmount, 0),
        asNumber(sec.finalAmount, 0),
        asNumber(sec.amountPaid, 0),
        sec.paymentMethod ?? null,
        sec.bankId ?? null,
        sec.bankName ?? null,
        sec.bankAccountId ?? null,
        sec.bankAccountMasked ?? null,
        sec.saleInvoiceId ?? null,
        sec.invoiceNumber ?? null,
        sec.billNumber ?? null,
        sec.completedDate ?? null,
        asString(sec.notes),
        asNumber(sec.timestamp, Date.now()),
        asString(sec.createdAt, new Date().toISOString())
      );
      summary.securityJobs++;
    }
    setSequenceFloor(db, 'SEC', 'SEC', maxSec, { includeYear: true, padLength: 4, year: '2026' });

    // 15. Repair Jobs
    const insertRep = db.prepare(`
      INSERT OR REPLACE INTO repair_jobs (
        id, job_ticket_number, customer_name, customer_phone, customer_address,
        item_name, item_fault, accessories_received, estimated_cost, advance_paid,
        expected_delivery_date, status, booking_date, booking_time, completed_date,
        completed_time, final_amount, repair_expense, payment_method, sale_invoice_id,
        invoice_number, bill_number, timestamp, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let maxRep = 0;
    for (const rep of rawData.camera_pos_repair_jobs_v1 || []) {
      const tno = asString(rep.jobTicketNumber);
      maxRep = Math.max(maxRep, extractTrailingNumber(tno));
      insertRep.run(
        asString(rep.id),
        tno,
        asString(rep.customerName),
        asString(rep.customerPhone),
        asString(rep.customerAddress),
        asString(rep.itemName),
        asString(rep.itemFault),
        asString(rep.accessoriesReceived),
        asNumber(rep.estimatedCost, 0),
        asNumber(rep.advancePaid, 0),
        asString(rep.expectedDeliveryDate),
        asString(rep.status, 'Pending'),
        asString(rep.bookingDate),
        asString(rep.bookingTime),
        rep.completedDate ?? null,
        rep.completedTime ?? null,
        asNumber(rep.finalAmount, 0),
        asNumber(rep.repairExpense, 0),
        rep.paymentMethod ?? null,
        rep.saleInvoiceId ?? null,
        rep.invoiceNumber ?? null,
        rep.billNumber ?? null,
        asNumber(rep.timestamp, Date.now()),
        asString(rep.createdAt, new Date().toISOString())
      );
      summary.repairJobs++;
    }
    setSequenceFloor(db, 'REP', 'REP', maxRep, { includeYear: true, padLength: 4, year: '2026' });

    // 16. Warranty Claims (auto-cleans duplicate CLM-2026-CLM-2026 prefix if present!)
    const insertClaim = db.prepare(`
      INSERT OR REPLACE INTO warranty_claims (
        id, claim_number, sale_invoice_id, invoice_number, sale_date, customer_name,
        customer_phone, product_id, product_name, barcode, quantity, have_warranty,
        warranty_period_type, warranty_period_value, warranty_start_date, warranty_end_date,
        is_warranty_valid_at_claim, remaining_warranty_text, company_name, fault_description,
        sent_to_company_date, status, completed_date, completion_notes, repair_amount,
        cargo_charges, payment_status, timestamp, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let maxClm = 0;
    const usedClaimNos = new Set<string>();
    for (const c of rawData.camera_pos_warranty_claims_v1 || []) {
      let cno = asString(c.claimNumber).replace(/^(CLM-\d{4}-)+/, 'CLM-2026-');
      if (usedClaimNos.has(cno)) {
        cno = `CLM-2026-${String(maxClm + 1).padStart(4, '0')}`;
      }
      usedClaimNos.add(cno);
      maxClm = Math.max(maxClm, extractTrailingNumber(cno));
      insertClaim.run(
        asString(c.id),
        cno,
        c.saleInvoiceId ?? null,
        asString(c.invoiceNumber),
        asString(c.saleDate),
        asString(c.customerName, 'Walk-in'),
        asString(c.customerPhone),
        c.productId ?? null,
        asString(c.productName),
        asString(c.barcode),
        asNumber(c.quantity, 1),
        c.haveWarranty ? 1 : 0,
        asString(c.warrantyPeriodType, 'year'),
        asNumber(c.warrantyPeriodValue, 0),
        asString(c.warrantyStartDate),
        asString(c.warrantyEndDate),
        c.isWarrantyValidAtClaim ? 1 : 0,
        asString(c.remainingWarrantyText),
        asString(c.companyName),
        asString(c.faultDescription),
        asString(c.sentToCompanyDate),
        asString(c.status, 'in_progress'),
        c.completedDate ?? null,
        asString(c.completionNotes),
        asNumber(c.repairAmount, 0),
        asNumber(c.cargoCharges, 0),
        asString(c.paymentStatus, 'free'),
        asNumber(c.timestamp, Date.now()),
        asString(c.createdAt, new Date().toISOString())
      );
      summary.warrantyClaims++;
    }
    setSequenceFloor(db, 'CLM', 'CLM', maxClm, { includeYear: true, padLength: 4, year: '2026' });

    // 17. Purchases, Purchase Returns, Supplier Payments
    const insertPurchase = db.prepare(`
      INSERT OR REPLACE INTO purchases (
        id, purchase_number, bill_number, builty_number, builty_company, supplier_id,
        supplier_name, brand_name, date, purchase_date, items_json, total_amount,
        upfront_paid_amount, paid_amount, remaining_balance, payment_method, payment_status,
        bank_id, bank_name, bank_account_id, bank_account_masked, notes, timestamp, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let maxPur = 0;
    for (const p of rawData.camera_pos_purchases || []) {
      const pno = asString(p.purchaseNumber);
      maxPur = Math.max(maxPur, extractTrailingNumber(pno));
      const items = Array.isArray(p.items) && p.items.length > 0
        ? p.items
        : [
            {
              productId: p.productId,
              productName: p.productName,
              barcode: p.productBarcode || p.barcode || '',
              quantity: asNumber(p.quantity, 1),
              costPrice: asNumber(p.costPrice, 0),
              sellingPrice: asNumber(p.sellingPrice, 0),
              totalCost: asNumber(p.totalAmount, 0),
              serialNumbers: p.serialNumbers || [],
            },
          ];
      insertPurchase.run(
        asString(p.id),
        pno,
        asString(p.billNumber),
        asString(p.builtyNumber),
        asString(p.builtyCompany),
        p.supplierId ?? null,
        asString(p.supplierName),
        asString(p.brandName),
        asString(p.date, asString(p.purchaseDate)),
        asString(p.purchaseDate, asString(p.date)),
        JSON.stringify(items),
        asNumber(p.totalAmount, 0),
        asNumber(p.upfrontPaidAmount, 0),
        asNumber(p.paidAmount, 0),
        asNumber(p.remainingBalance, 0),
        asString(p.paymentMethod, 'Credit'),
        asString(p.paymentStatus, 'Credit'),
        p.bankId ?? null,
        p.bankName ?? null,
        p.bankAccountId ?? null,
        p.bankAccountMasked ?? null,
        asString(p.notes),
        asNumber(p.timestamp, Date.now()),
        asString(p.createdAt, new Date().toISOString())
      );
      summary.purchases++;
    }
    setSequenceFloor(db, 'PUR', 'PUR', maxPur, { includeYear: true, padLength: 4, year: '2026' });

    const insertPR = db.prepare(`
      INSERT OR REPLACE INTO purchase_returns (
        id, return_number, purchase_id, purchase_number, supplier_id, supplier_name,
        items_json, total_refund_amount, resolution_method, reason, date, timestamp, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let maxPR = 0;
    for (const pr of rawData.camera_pos_purchase_returns_v1 || []) {
      const rno = asString(pr.returnNumber);
      maxPR = Math.max(maxPR, extractTrailingNumber(rno));
      insertPR.run(
        asString(pr.id),
        rno,
        asString(pr.purchaseId),
        asString(pr.purchaseNumber),
        pr.supplierId ?? null,
        asString(pr.supplierName),
        JSON.stringify(pr.items || []),
        asNumber(pr.totalRefundAmount, 0),
        asString(pr.resolutionMethod, 'Supplier Balance'),
        asString(pr.reason, 'Return to Supplier'),
        asString(pr.date),
        asNumber(pr.timestamp, Date.now()),
        asString(pr.createdAt, new Date().toISOString())
      );
      summary.purchaseReturns++;
    }
    setSequenceFloor(db, 'PR', 'PR', maxPR, { includeYear: true, padLength: 4, year: '2026' });

    const insertSPV = db.prepare(`
      INSERT OR REPLACE INTO supplier_payments (
        id, voucher_number, date, supplier_id, supplier_name, amount, payment_method,
        bank_id, bank_name, bank_account_id, bank_account_masked, reference_number,
        notes, previous_balance, new_balance, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let maxSPV = 0;
    for (const sp of rawData.camera_pos_supplier_payments || []) {
      const vno = asString(sp.voucherNumber);
      maxSPV = Math.max(maxSPV, extractTrailingNumber(vno));
      insertSPV.run(
        asString(sp.id),
        vno,
        asString(sp.date),
        asString(sp.supplierId),
        asString(sp.supplierName),
        asNumber(sp.amount, 0),
        asString(sp.paymentMethod, 'Cash'),
        sp.bankId ?? null,
        sp.bankName ?? null,
        sp.bankAccountId ?? null,
        sp.bankAccountMasked ?? null,
        sp.referenceNumber ?? null,
        sp.notes ?? null,
        asNumber(sp.previousBalance, 0),
        asNumber(sp.newBalance, 0),
        asString(sp.createdAt, new Date().toISOString())
      );
      summary.supplierPayments++;
    }
    setSequenceFloor(db, 'SPV', 'SPV', maxSPV, { includeYear: true, padLength: 4, year: '2026' });

    // 18. Staff, Advances, Attendance, Salaries
    const insertStaff = db.prepare(`
      INSERT OR REPLACE INTO staff (
        id, name, phone, email, position, role, base_salary, joining_date, status,
        cnic, address, emergency_contact, bank_account, avatar, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const st of rawData.camera_pos_staff || []) {
      insertStaff.run(
        asString(st.id),
        asString(st.name),
        asString(st.phone),
        asString(st.email),
        asString(st.position),
        asString(st.role, 'Sales'),
        asNumber(st.baseSalary, 0),
        asString(st.joiningDate),
        asString(st.status, 'Active'),
        asString(st.cnic),
        asString(st.address),
        asString(st.emergencyContact),
        asString(st.bankAccount),
        asString(st.avatar),
        asString(st.notes),
        asString(st.createdAt)
      );
      summary.staff++;
    }

    const insertAdv = db.prepare(`
      INSERT OR REPLACE INTO staff_advances (
        id, staff_id, staff_name, amount, date, reason, status, month_to_deduct
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const adv of rawData.camera_pos_advances || []) {
      insertAdv.run(
        asString(adv.id),
        asString(adv.staffId),
        asString(adv.staffName),
        asNumber(adv.amount, 0),
        asString(adv.date),
        asString(adv.reason),
        asString(adv.status, 'Pending'),
        asString(adv.monthToDeduct)
      );
      summary.advances++;
    }

    // 19. Expense Categories & Expenses
    const insertExpCat = db.prepare(`
      INSERT OR REPLACE INTO expense_categories (id, name, description, color, is_default, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const ec of rawData.camera_pos_expense_categories || []) {
      insertExpCat.run(
        asString(ec.id),
        asString(ec.name),
        asString(ec.description),
        asString(ec.color, '#4F46E5'),
        ec.isDefault ? 1 : 0,
        asString(ec.createdAt, new Date().toISOString())
      );
      summary.expenseCategories++;
    }

    const insertExp = db.prepare(`
      INSERT OR REPLACE INTO expenses (
        id, voucher_number, date, category, title, amount, payment_method,
        bank_id, bank_name, bank_account_id, bank_account_masked, notes, timestamp, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let maxExp = 0;
    let maxRef = 0;
    for (const ex of rawData.camera_pos_expenses || []) {
      const vno = asString(ex.voucherNumber);
      if (vno.startsWith('REF-')) maxRef = Math.max(maxRef, extractTrailingNumber(vno));
      else maxExp = Math.max(maxExp, extractTrailingNumber(vno));
      insertExp.run(
        asString(ex.id),
        vno,
        asString(ex.date),
        asString(ex.category),
        asString(ex.title),
        asNumber(ex.amount, 0),
        asString(ex.paymentMethod, 'Cash'),
        ex.bankId ?? null,
        ex.bankName ?? null,
        ex.bankAccountId ?? null,
        ex.bankAccountMasked ?? null,
        asString(ex.notes),
        asNumber(ex.timestamp, Date.now()),
        asString(ex.createdAt, new Date().toISOString())
      );
      summary.expenses++;
    }
    setSequenceFloor(db, 'EXP', 'EXP', Math.max(maxExp, maxRef), { includeYear: true, padLength: 4, year: '2026' });
    setSequenceFloor(db, 'REF', 'REF', maxRef, { includeYear: true, padLength: 4, year: '2026' });
  });

  return summary;
}

export function exportFullBackup(db: DatabaseSync): Record<string, any> {
  const settings = db.prepare('SELECT * FROM store_settings WHERE id = 1').get() as any;
  const serialsByProduct = new Map<string, string[]>();
  const serialRows = db
    .prepare("SELECT product_id, serial_code FROM product_serials WHERE status = 'IN_STOCK'")
    .all() as { product_id: string; serial_code: string }[];
  for (const row of serialRows) {
    const arr = serialsByProduct.get(row.product_id) || [];
    arr.push(row.serial_code);
    serialsByProduct.set(row.product_id, arr);
  }

  const products = (db.prepare('SELECT * FROM products WHERE archived_at IS NULL').all() as any[]).map((p) => {
    const ub = serialsByProduct.get(p.id) || [];
    return {
      id: p.id,
      name: p.name,
      sku: p.sku,
      barcode: p.barcode,
      isAutoBarcode: Boolean(p.is_auto_barcode),
      hasSerialTracking: Boolean(p.has_serial_tracking),
      brand: p.brand,
      category: p.category,
      costPrice: p.cost_price,
      price: p.price,
      costCode: p.cost_code,
      stock: p.stock,
      description: p.description,
      haveWarranty: Boolean(p.have_warranty),
      warrantyPeriodType: p.warranty_period_type,
      warrantyPeriodValue: p.warranty_period_value,
      unitBarcodes: ub,
      barcodes: ub,
      supplierId: p.supplier_id,
      supplierName: p.supplier_name,
      createdAt: p.created_at,
    };
  });

  return {
    exportedAt: new Date().toISOString(),
    version: '2.0-sqlite',
    camera_pos_settings: settings
      ? {
          shopName: settings.shop_name,
          shopAddress: settings.shop_address,
          contactNumber: settings.contact_number,
          whatsappNumber: settings.whatsapp_number,
          emailAddress: settings.email_address,
          website: settings.website,
          logoUrl: settings.logo_url,
          currency: settings.currency,
          taxRate: settings.tax_rate,
          receiptHeader: settings.receipt_header,
          receiptFooter1: settings.receipt_footer1,
          receiptFooter2: settings.receipt_footer2,
          invoicePrefix: settings.invoice_prefix,
          billPrefix: settings.bill_prefix,
          invoiceNotes: settings.invoice_notes,
          termsConditions: settings.terms_conditions,
          quotationPrefix: settings.quotation_prefix,
          quotationDefaultValidityDays: settings.quotation_default_validity_days,
          quotationDefaultNotes: settings.quotation_default_notes,
          quotationTermsConditions: settings.quotation_terms_conditions,
          quotationFooterNote: settings.quotation_footer_note,
          printerBrand: settings.printer_brand,
          printerModel: settings.printer_model,
          printerPaperWidth: settings.printer_paper_width,
          printerSpeed: settings.printer_speed,
          autoPrintOnCheckout: Boolean(settings.auto_print_on_checkout),
        }
      : {},
    camera_pos_products: products,
    camera_pos_brands: db.prepare('SELECT id, name, created_at as createdAt FROM brands').all(),
    camera_pos_categories: db.prepare('SELECT id, name, created_at as createdAt FROM categories').all(),
    camera_pos_customers: db
      .prepare('SELECT id, name, phone, email, orders_count as ordersCount, total_spent as totalSpent, credit_balance as creditBalance, created_at as createdAt FROM customers')
      .all(),
    camera_pos_suppliers: db
      .prepare('SELECT id, name, brand_id as brandId, brand_name as brandName, contact_person as contactPerson, phone, email, address, opening_balance as openingBalance, opening_balance_type as openingBalanceType, credit_balance as creditBalance, debit_balance as debitBalance, created_at as createdAt FROM suppliers WHERE is_archived = 0')
      .all(),
    camera_pos_banks: db.prepare('SELECT id, name, code, is_active as isActive, created_at as createdAt FROM banks').all(),
    camera_pos_bank_accounts: db
      .prepare('SELECT id, bank_id as bankId, bank_name as bankName, account_title as accountTitle, account_number as accountNumber, account_type as accountType, branch_name as branchName, ifsc_code as ifscCode, opening_balance as openingBalance, current_balance as currentBalance, is_active as isActive, created_at as createdAt FROM bank_accounts')
      .all(),
    camera_pos_sales: (db.prepare('SELECT * FROM sales ORDER BY timestamp DESC').all() as any[]).map((s) => ({
      id: s.id,
      invoiceNumber: s.invoice_number,
      billNumber: s.bill_number,
      date: s.date,
      timestamp: s.timestamp,
      customerName: s.customer_name,
      customerPhone: s.customer_phone,
      cashierName: s.cashier_name,
      subtotal: s.subtotal,
      discountTotal: s.discount_total,
      taxRate: s.tax_rate,
      taxAmount: s.tax_amount,
      originalGrandTotal: s.original_grand_total,
      grandTotal: s.grand_total,
      paymentMethod: s.payment_method,
      splitPayments: s.split_payments_json ? JSON.parse(s.split_payments_json) : undefined,
      bankId: s.bank_id,
      bankName: s.bank_name,
      bankAccountId: s.bank_account_id,
      bankAccountMasked: s.bank_account_masked,
      upfrontPaidAmount: s.upfront_paid_amount,
      paidAmount: s.paid_amount,
      creditAmount: s.credit_amount,
      creditDueDate: s.credit_due_date,
      creditStatus: s.credit_status,
      returnStatus: s.return_status,
      returnedAmount: s.returned_amount,
      returnedItemsLog: s.returned_items_log_json ? JSON.parse(s.returned_items_log_json) : undefined,
      items: JSON.parse(s.items_json || '[]'),
    })),
    camera_pos_sale_returns_v1: db.prepare('SELECT * FROM sale_returns').all(),
    camera_pos_customer_credit_payments_v1: db.prepare('SELECT * FROM customer_credit_payments').all(),
    camera_pos_quotations_v1: db.prepare('SELECT * FROM quotations').all(),
    camera_pos_security_register_v1: db.prepare('SELECT * FROM security_register').all(),
    camera_pos_repair_jobs_v1: db.prepare('SELECT * FROM repair_jobs').all(),
    camera_pos_warranty_claims_v1: db.prepare('SELECT * FROM warranty_claims').all(),
    camera_pos_purchases: db.prepare('SELECT * FROM purchases').all(),
    camera_pos_purchase_returns_v1: db.prepare('SELECT * FROM purchase_returns').all(),
    camera_pos_supplier_payments: db.prepare('SELECT * FROM supplier_payments').all(),
    camera_pos_staff: db.prepare('SELECT * FROM staff').all(),
    camera_pos_advances: db.prepare('SELECT * FROM staff_advances').all(),
    camera_pos_attendance: db.prepare('SELECT * FROM staff_attendance').all(),
    camera_pos_salaries: db.prepare('SELECT * FROM staff_salaries').all(),
    camera_pos_expense_categories: db.prepare('SELECT * FROM expense_categories').all(),
    camera_pos_expenses: db.prepare('SELECT * FROM expenses').all(),
    camera_pos_inventory_logs: db.prepare('SELECT * FROM inventory_logs ORDER BY timestamp DESC').all(),
    camera_pos_roles: (db.prepare('SELECT * FROM roles').all() as any[]).map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isSystem: Boolean(r.is_system),
      permissions: JSON.parse(r.permissions_json || '{}'),
    })),
    camera_pos_users: (db.prepare('SELECT * FROM users').all() as any[]).map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      password: u.password_hash,
      roleId: u.role_id,
      status: u.status,
      avatar: u.avatar,
      createdAt: u.created_at,
    })),
    _meta: { maskExample: maskAccountNumber('0004', 'Demo') },
  };
}
