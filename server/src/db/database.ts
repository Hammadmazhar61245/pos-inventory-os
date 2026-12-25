import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'pos.db');

let dbInstance: DatabaseSync | null = null;

export function getDbPath(): string {
  if (process.env.POS_DB_PATH === ':memory:') return ':memory:';
  return process.env.POS_DB_PATH ? path.resolve(process.env.POS_DB_PATH) : DEFAULT_DB_PATH;
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  const dbPath = getDbPath();
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  initSchema(db);
  dbInstance = db;
  return db;
}

export function resetDbForTests(customPath = ':memory:'): DatabaseSync {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors
    }
    dbInstance = null;
  }
  process.env.POS_DB_PATH = customPath;
  return getDb();
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    -- 1. Store Settings (singleton row id = 1)
    CREATE TABLE IF NOT EXISTS store_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      shop_name TEXT NOT NULL DEFAULT 'POS & Inventory OS',
      shop_address TEXT NOT NULL DEFAULT '',
      contact_number TEXT NOT NULL DEFAULT '',
      whatsapp_number TEXT NOT NULL DEFAULT '',
      email_address TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      logo_url TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL DEFAULT 'PKR',
      tax_rate REAL NOT NULL DEFAULT 0,
      receipt_header TEXT NOT NULL DEFAULT '',
      receipt_footer1 TEXT NOT NULL DEFAULT '',
      receipt_footer2 TEXT NOT NULL DEFAULT '',
      invoice_prefix TEXT NOT NULL DEFAULT 'INV',
      bill_prefix TEXT NOT NULL DEFAULT 'BILL',
      invoice_notes TEXT NOT NULL DEFAULT '',
      terms_conditions TEXT NOT NULL DEFAULT '',
      quotation_prefix TEXT NOT NULL DEFAULT 'QT',
      quotation_default_validity_days INTEGER NOT NULL DEFAULT 3,
      quotation_default_notes TEXT NOT NULL DEFAULT '',
      quotation_terms_conditions TEXT NOT NULL DEFAULT '',
      quotation_footer_note TEXT NOT NULL DEFAULT '',
      printer_brand TEXT NOT NULL DEFAULT 'Itech',
      printer_model TEXT NOT NULL DEFAULT 'IT900U',
      printer_paper_width TEXT NOT NULL DEFAULT '80mm',
      printer_speed TEXT NOT NULL DEFAULT '200 MM/S',
      auto_print_on_checkout INTEGER NOT NULL DEFAULT 0,
      cipher_map_json TEXT NOT NULL DEFAULT '{"0":"Y","1":"D","2":"J","3":"V","4":"S","5":"T","6":"G","7":"K","8":"M","9":"W"}',
      label_sheet_rows INTEGER NOT NULL DEFAULT 3,
      label_sheet_cols INTEGER NOT NULL DEFAULT 3,
      low_stock_threshold INTEGER NOT NULL DEFAULT 5,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 2. Sequences (atomic gap-safe document numbering)
    CREATE TABLE IF NOT EXISTS sequences (
      seq_key TEXT PRIMARY KEY,
      prefix TEXT NOT NULL,
      year_part TEXT NOT NULL DEFAULT '',
      last_number INTEGER NOT NULL DEFAULT 0,
      pad_length INTEGER NOT NULL DEFAULT 4
    );

    -- 3. Roles & RBAC
    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      is_system INTEGER NOT NULL DEFAULT 0,
      permissions_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 4. Users
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role_id TEXT NOT NULL REFERENCES roles(id),
      status TEXT NOT NULL DEFAULT 'Active',
      avatar TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(lower(email));

    -- 5. Brands & Categories
    CREATE TABLE IF NOT EXISTS brands (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_brands_norm ON brands(normalized_name);

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_categories_norm ON categories(normalized_name);

    -- 6. Suppliers (supports active + archived historical suppliers)
    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      brand_id TEXT,
      brand_name TEXT NOT NULL DEFAULT '',
      contact_person TEXT,
      phone TEXT,
      email TEXT,
      address TEXT,
      opening_balance REAL NOT NULL DEFAULT 0,
      opening_balance_type TEXT NOT NULL DEFAULT 'None',
      credit_balance REAL NOT NULL DEFAULT 0,
      debit_balance REAL NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 7. Products (supports 4 barcode modes: 0-stock catalog, non-barcode bulk, single-barcode, serialized multi-unit)
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      sku TEXT NOT NULL DEFAULT '',
      barcode TEXT NOT NULL DEFAULT '',
      is_auto_barcode INTEGER NOT NULL DEFAULT 0,
      has_serial_tracking INTEGER NOT NULL DEFAULT 0,
      is_non_barcode INTEGER NOT NULL DEFAULT 0,
      brand TEXT NOT NULL DEFAULT 'NON BRANDED PRODUCT',
      category TEXT NOT NULL DEFAULT 'Accessories',
      cost_price REAL NOT NULL DEFAULT 0,
      price REAL NOT NULL DEFAULT 0,
      cost_code TEXT NOT NULL DEFAULT '',
      stock REAL NOT NULL DEFAULT 0,
      low_stock_threshold INTEGER NOT NULL DEFAULT 5,
      description TEXT NOT NULL DEFAULT '',
      have_warranty INTEGER NOT NULL DEFAULT 0,
      warranty_period_type TEXT NOT NULL DEFAULT 'year',
      warranty_period_value INTEGER NOT NULL DEFAULT 0,
      supplier_id TEXT,
      supplier_name TEXT NOT NULL DEFAULT '',
      source_module TEXT NOT NULL DEFAULT 'catalog',
      created_at TEXT NOT NULL DEFAULT (date('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      archived_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);
    CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
    CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand);
    CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
    CREATE INDEX IF NOT EXISTS idx_products_stock ON products(stock);

    -- 8. Per-Unit Serialized Barcodes (1:1 tracking with physical units)
    CREATE TABLE IF NOT EXISTS product_serials (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      serial_code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'IN_STOCK', -- IN_STOCK | DISPATCHED | SOLD | RETURNED | RMA_SENT | VOID
      purchase_id TEXT,
      sale_id TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_serials_code ON product_serials(serial_code);
    CREATE INDEX IF NOT EXISTS idx_serials_product_status ON product_serials(product_id, status);

    -- 9. Inventory Audit Logs (also powers Topbar Notifications)
    CREATE TABLE IF NOT EXISTS inventory_logs (
      id TEXT PRIMARY KEY,
      date_label TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      action TEXT NOT NULL,
      product_id TEXT,
      product_name TEXT NOT NULL,
      previous_value TEXT NOT NULL DEFAULT '',
      new_value TEXT NOT NULL DEFAULT '',
      reason TEXT NOT NULL DEFAULT '',
      actor_name TEXT NOT NULL DEFAULT 'Admin'
    );
    CREATE INDEX IF NOT EXISTS idx_inv_logs_ts ON inventory_logs(timestamp DESC);

    -- 10. Customers
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      orders_count INTEGER NOT NULL DEFAULT 0,
      total_spent REAL NOT NULL DEFAULT 0,
      credit_balance REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (date('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
    CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);

    -- 11. Banks & Bank Accounts
    CREATE TABLE IF NOT EXISTS banks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bank_accounts (
      id TEXT PRIMARY KEY,
      bank_id TEXT NOT NULL REFERENCES banks(id),
      bank_name TEXT NOT NULL,
      account_title TEXT NOT NULL,
      account_number TEXT NOT NULL,
      account_type TEXT NOT NULL DEFAULT 'Current',
      branch_name TEXT NOT NULL DEFAULT '',
      ifsc_code TEXT,
      opening_balance REAL NOT NULL DEFAULT 0,
      current_balance REAL NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 12. Sales & Sale Items
    CREATE TABLE IF NOT EXISTS sales (
      id TEXT PRIMARY KEY,
      invoice_number TEXT NOT NULL UNIQUE,
      bill_number TEXT NOT NULL,
      date TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      customer_id TEXT,
      customer_name TEXT NOT NULL DEFAULT 'Walk-In Customer',
      customer_phone TEXT NOT NULL DEFAULT '',
      cashier_name TEXT NOT NULL DEFAULT 'Admin',
      subtotal REAL NOT NULL DEFAULT 0,
      discount_total REAL NOT NULL DEFAULT 0,
      tax_rate REAL NOT NULL DEFAULT 0,
      tax_amount REAL NOT NULL DEFAULT 0,
      original_grand_total REAL NOT NULL DEFAULT 0,
      grand_total REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'Cash', -- Cash | Card | Online | Credit | Replace | Split
      split_payments_json TEXT,
      bank_id TEXT,
      bank_name TEXT,
      bank_account_id TEXT,
      bank_account_masked TEXT,
      upfront_paid_amount REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      credit_amount REAL NOT NULL DEFAULT 0,
      credit_due_date TEXT,
      credit_status TEXT NOT NULL DEFAULT 'None', -- None | Unpaid | Partial | Paid
      replaced_invoice_id TEXT,
      return_status TEXT NOT NULL DEFAULT 'None', -- None | Partial | Returned
      returned_amount REAL NOT NULL DEFAULT 0,
      returned_items_log_json TEXT,
      items_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(date DESC);
    CREATE INDEX IF NOT EXISTS idx_sales_ts ON sales(timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_sales_credit ON sales(credit_status);

    CREATE TABLE IF NOT EXISTS sale_items (
      id TEXT PRIMARY KEY,
      sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
      product_id TEXT,
      product_name TEXT NOT NULL,
      barcode TEXT NOT NULL DEFAULT '',
      serials_json TEXT NOT NULL DEFAULT '[]',
      quantity REAL NOT NULL DEFAULT 1,
      returned_quantity REAL NOT NULL DEFAULT 0,
      cost_price REAL NOT NULL DEFAULT 0,
      actual_price REAL NOT NULL DEFAULT 0,
      selling_price REAL NOT NULL DEFAULT 0,
      discount_percent REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      final_price REAL NOT NULL DEFAULT 0,
      have_warranty INTEGER NOT NULL DEFAULT 0,
      warranty_period_type TEXT NOT NULL DEFAULT 'year',
      warranty_period_value INTEGER NOT NULL DEFAULT 0,
      return_status TEXT NOT NULL DEFAULT 'None'
    );
    CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id);
    CREATE INDEX IF NOT EXISTS idx_sale_items_product ON sale_items(product_id);

    -- 13. Sale Returns (REF / SR)
    CREATE TABLE IF NOT EXISTS sale_returns (
      id TEXT PRIMARY KEY,
      return_number TEXT NOT NULL UNIQUE,
      sale_invoice_id TEXT NOT NULL,
      invoice_number TEXT NOT NULL,
      bill_number TEXT NOT NULL DEFAULT '',
      customer_name TEXT NOT NULL DEFAULT 'Walk-In Customer',
      customer_phone TEXT NOT NULL DEFAULT '',
      items_json TEXT NOT NULL DEFAULT '[]',
      total_refund_amount REAL NOT NULL DEFAULT 0,
      refund_method TEXT NOT NULL DEFAULT 'Cash',
      bank_id TEXT,
      bank_name TEXT,
      bank_account_id TEXT,
      bank_account_masked TEXT,
      reason TEXT NOT NULL DEFAULT 'Customer Return',
      date TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_sale_returns_sale ON sale_returns(sale_invoice_id);

    -- 14. Customer Credit (Udhar) Payments (CRP)
    CREATE TABLE IF NOT EXISTS customer_credit_payments (
      id TEXT PRIMARY KEY,
      receipt_number TEXT NOT NULL UNIQUE,
      sale_invoice_id TEXT NOT NULL,
      invoice_number TEXT NOT NULL,
      bill_number TEXT NOT NULL DEFAULT '',
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL DEFAULT '',
      amount REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      bank_id TEXT,
      bank_name TEXT,
      bank_account_id TEXT,
      bank_account_masked TEXT,
      date TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      timestamp INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_crp_sale ON customer_credit_payments(sale_invoice_id);

    -- 15. Quotations (QT)
    CREATE TABLE IF NOT EXISTS quotations (
      id TEXT PRIMARY KEY,
      quotation_number TEXT NOT NULL UNIQUE,
      date TEXT NOT NULL,
      valid_until TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL DEFAULT '',
      customer_address TEXT NOT NULL DEFAULT '',
      items_json TEXT NOT NULL DEFAULT '[]',
      subtotal REAL NOT NULL DEFAULT 0,
      discount_total REAL NOT NULL DEFAULT 0,
      tax_percent REAL NOT NULL DEFAULT 0,
      tax_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      terms_and_conditions TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Draft', -- Draft | Approved | Converted | Expired
      converted_sale_id TEXT,
      created_by_name TEXT NOT NULL DEFAULT 'Admin',
      timestamp INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 16. Security Register (SEC)
    CREATE TABLE IF NOT EXISTS security_register (
      id TEXT PRIMARY KEY,
      register_number TEXT NOT NULL UNIQUE,
      date TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL DEFAULT '',
      customer_address TEXT NOT NULL DEFAULT '',
      technician_name TEXT NOT NULL DEFAULT 'Store Technician',
      status TEXT NOT NULL DEFAULT 'Pending', -- Pending | Completed | Invoiced
      items_json TEXT NOT NULL DEFAULT '[]',
      dispatched_total_amount REAL NOT NULL DEFAULT 0,
      final_amount REAL NOT NULL DEFAULT 0,
      amount_paid REAL NOT NULL DEFAULT 0,
      payment_method TEXT,
      bank_id TEXT,
      bank_name TEXT,
      bank_account_id TEXT,
      bank_account_masked TEXT,
      sale_invoice_id TEXT,
      invoice_number TEXT,
      bill_number TEXT,
      completed_date TEXT,
      notes TEXT NOT NULL DEFAULT '',
      timestamp INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 17. Repairing Lab (REP)
    CREATE TABLE IF NOT EXISTS repair_jobs (
      id TEXT PRIMARY KEY,
      job_ticket_number TEXT NOT NULL UNIQUE,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL DEFAULT '',
      customer_address TEXT NOT NULL DEFAULT '',
      item_name TEXT NOT NULL,
      serial_number TEXT NOT NULL DEFAULT '',
      item_fault TEXT NOT NULL,
      accessories_received TEXT NOT NULL DEFAULT '',
      estimated_cost REAL NOT NULL DEFAULT 0,
      advance_paid REAL NOT NULL DEFAULT 0,
      expected_delivery_date TEXT NOT NULL DEFAULT '',
      technician_name TEXT NOT NULL DEFAULT '',
      internal_notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending', -- Pending | Completed
      booking_date TEXT NOT NULL,
      booking_time TEXT NOT NULL DEFAULT '',
      completed_date TEXT,
      completed_time TEXT,
      final_amount REAL NOT NULL DEFAULT 0,
      repair_expense REAL NOT NULL DEFAULT 0,
      payment_method TEXT,
      bank_id TEXT,
      bank_name TEXT,
      bank_account_id TEXT,
      bank_account_masked TEXT,
      sale_invoice_id TEXT,
      invoice_number TEXT,
      bill_number TEXT,
      timestamp INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 18. Warranty Claims & RMA (CLM)
    CREATE TABLE IF NOT EXISTS warranty_claims (
      id TEXT PRIMARY KEY,
      claim_number TEXT NOT NULL UNIQUE,
      sale_invoice_id TEXT,
      invoice_number TEXT NOT NULL DEFAULT '',
      sale_date TEXT NOT NULL DEFAULT '',
      customer_name TEXT NOT NULL DEFAULT 'Walk-in',
      customer_phone TEXT NOT NULL DEFAULT '',
      product_id TEXT,
      product_name TEXT NOT NULL,
      barcode TEXT NOT NULL DEFAULT '',
      quantity REAL NOT NULL DEFAULT 1,
      have_warranty INTEGER NOT NULL DEFAULT 0,
      warranty_period_type TEXT NOT NULL DEFAULT 'year',
      warranty_period_value INTEGER NOT NULL DEFAULT 0,
      warranty_start_date TEXT NOT NULL DEFAULT '',
      warranty_end_date TEXT NOT NULL DEFAULT '',
      is_warranty_valid_at_claim INTEGER NOT NULL DEFAULT 0,
      remaining_warranty_text TEXT NOT NULL DEFAULT '',
      company_name TEXT NOT NULL DEFAULT '',
      fault_description TEXT NOT NULL DEFAULT '',
      sent_to_company_date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'in_progress', -- in_progress | completed
      completed_date TEXT,
      completion_notes TEXT NOT NULL DEFAULT '',
      repair_amount REAL NOT NULL DEFAULT 0,
      cargo_charges REAL NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL DEFAULT 'free', -- free | pending | paid
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      bank_id TEXT,
      bank_account_id TEXT,
      timestamp INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 19. Purchases, Purchase Returns & Supplier Payments
    CREATE TABLE IF NOT EXISTS purchases (
      id TEXT PRIMARY KEY,
      purchase_number TEXT NOT NULL UNIQUE,
      bill_number TEXT NOT NULL DEFAULT '',
      builty_number TEXT NOT NULL DEFAULT '',
      builty_company TEXT NOT NULL DEFAULT '',
      supplier_id TEXT,
      supplier_name TEXT NOT NULL,
      brand_name TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      purchase_date TEXT NOT NULL,
      items_json TEXT NOT NULL DEFAULT '[]',
      total_amount REAL NOT NULL DEFAULT 0,
      upfront_paid_amount REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      remaining_balance REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'Credit', -- Credit | Cash | Cheque | Online
      payment_status TEXT NOT NULL DEFAULT 'Credit', -- Credit | Paid | Partial | Returned
      bank_id TEXT,
      bank_name TEXT,
      bank_account_id TEXT,
      bank_account_masked TEXT,
      notes TEXT NOT NULL DEFAULT '',
      timestamp INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS purchase_returns (
      id TEXT PRIMARY KEY,
      return_number TEXT NOT NULL UNIQUE,
      purchase_id TEXT NOT NULL,
      purchase_number TEXT NOT NULL,
      supplier_id TEXT,
      supplier_name TEXT NOT NULL,
      items_json TEXT NOT NULL DEFAULT '[]',
      total_refund_amount REAL NOT NULL DEFAULT 0,
      resolution_method TEXT NOT NULL DEFAULT 'Supplier Balance',
      reason TEXT NOT NULL DEFAULT 'Return to Supplier',
      date TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS supplier_payments (
      id TEXT PRIMARY KEY,
      voucher_number TEXT NOT NULL UNIQUE,
      date TEXT NOT NULL,
      payment_time TEXT NOT NULL DEFAULT '',
      supplier_id TEXT NOT NULL,
      supplier_name TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'Cash', -- Cash | Cheque | Online
      bank_id TEXT,
      bank_name TEXT,
      bank_account_id TEXT,
      bank_account_masked TEXT,
      reference_number TEXT,
      cheque_date TEXT,
      notes TEXT,
      previous_balance REAL NOT NULL DEFAULT 0,
      new_balance REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 20. Staff, Attendance, Advances & Payroll
    CREATE TABLE IF NOT EXISTS staff (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      position TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'Sales',
      base_salary REAL NOT NULL DEFAULT 0,
      joining_date TEXT NOT NULL DEFAULT (date('now')),
      status TEXT NOT NULL DEFAULT 'Active', -- Active | On Leave | Inactive
      cnic TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      emergency_contact TEXT NOT NULL DEFAULT '',
      bank_account TEXT NOT NULL DEFAULT '',
      avatar TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (date('now'))
    );

    CREATE TABLE IF NOT EXISTS staff_attendance (
      id TEXT PRIMARY KEY,
      staff_id TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Present', -- Present | Absent | Off | Half Day | Leave
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(staff_id, date)
    );

    CREATE TABLE IF NOT EXISTS staff_advances (
      id TEXT PRIMARY KEY,
      staff_id TEXT NOT NULL,
      staff_name TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      date TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending', -- Pending | Deducted
      month_to_deduct TEXT NOT NULL DEFAULT '',
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      bank_account_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS staff_salaries (
      id TEXT PRIMARY KEY,
      slip_number TEXT NOT NULL UNIQUE,
      staff_id TEXT NOT NULL,
      staff_name TEXT NOT NULL,
      position TEXT NOT NULL DEFAULT '',
      month_key TEXT NOT NULL,
      base_salary REAL NOT NULL DEFAULT 0,
      attendance_cuts REAL NOT NULL DEFAULT 0,
      advance_cuts REAL NOT NULL DEFAULT 0,
      bonus REAL NOT NULL DEFAULT 0,
      net_payable REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Draft', -- Draft | Partial | Paid
      payment_method TEXT,
      bank_account_id TEXT,
      paid_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(staff_id, month_key)
    );

    -- 21. Expenses & Categories
    CREATE TABLE IF NOT EXISTS expense_categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#4F46E5',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      voucher_number TEXT NOT NULL UNIQUE,
      date TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'Cash', -- Cash | Online
      bank_id TEXT,
      bank_name TEXT,
      bank_account_id TEXT,
      bank_account_masked TEXT,
      notes TEXT NOT NULL DEFAULT '',
      timestamp INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date DESC);
  `);

  // Ensure singleton store_settings row exists
  db.prepare(`INSERT OR IGNORE INTO store_settings (id) VALUES (1)`).run();
}
