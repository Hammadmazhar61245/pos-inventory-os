import crypto from 'node:crypto';
import fs from 'node:fs';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { getDb, getDbPath } from '../db/database.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { parseCipherMap } from '../services/cipherService.js';
import { exportFullBackup, importLegacyBackup } from '../services/backupService.js';

export const settingsRouter = Router();

function formatSettings(row: any) {
  return {
    shopName: row.shop_name,
    shopAddress: row.shop_address,
    contactNumber: row.contact_number,
    whatsappNumber: row.whatsapp_number,
    emailAddress: row.email_address,
    website: row.website,
    logoUrl: row.logo_url,
    currency: row.currency,
    taxRate: row.tax_rate,
    receiptHeader: row.receipt_header,
    receiptFooter1: row.receipt_footer1,
    receiptFooter2: row.receipt_footer2,
    invoicePrefix: row.invoice_prefix,
    billPrefix: row.bill_prefix,
    invoiceNotes: row.invoice_notes,
    termsConditions: row.terms_conditions,
    quotationPrefix: row.quotation_prefix,
    quotationDefaultValidityDays: row.quotation_default_validity_days,
    quotationDefaultNotes: row.quotation_default_notes,
    quotationTermsConditions: row.quotation_terms_conditions,
    quotationFooterNote: row.quotation_footer_note,
    printerBrand: row.printer_brand,
    printerModel: row.printer_model,
    printerPaperWidth: row.printer_paper_width,
    printerSpeed: row.printer_speed,
    autoPrintOnCheckout: Boolean(row.auto_print_on_checkout),
    cipherMap: parseCipherMap(row.cipher_map_json),
    labelSheetRows: row.label_sheet_rows,
    labelSheetCols: row.label_sheet_cols,
    lowStockThreshold: row.low_stock_threshold,
  };
}

settingsRouter.get('/', requireAuth, (_req, res) => {
  const db = getDb();
  const row = db.prepare('SELECT * FROM store_settings WHERE id = 1').get();
  res.json(formatSettings(row));
});

settingsRouter.put('/', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const db = getDb();
  const cur = db.prepare('SELECT * FROM store_settings WHERE id = 1').get() as any;
  const b = req.body || {};

  db.prepare(`
    UPDATE store_settings SET
      shop_name = ?, shop_address = ?, contact_number = ?, whatsapp_number = ?,
      email_address = ?, website = ?, logo_url = ?, currency = ?, tax_rate = ?,
      receipt_header = ?, receipt_footer1 = ?, receipt_footer2 = ?,
      invoice_prefix = ?, bill_prefix = ?, invoice_notes = ?, terms_conditions = ?,
      quotation_prefix = ?, quotation_default_validity_days = ?, quotation_default_notes = ?,
      quotation_terms_conditions = ?, quotation_footer_note = ?,
      printer_brand = ?, printer_model = ?, printer_paper_width = ?, printer_speed = ?,
      auto_print_on_checkout = ?, cipher_map_json = ?, label_sheet_rows = ?,
      label_sheet_cols = ?, low_stock_threshold = ?, updated_at = datetime('now')
    WHERE id = 1
  `).run(
    b.shopName ?? cur.shop_name,
    b.shopAddress ?? cur.shop_address,
    b.contactNumber ?? cur.contact_number,
    b.whatsappNumber ?? cur.whatsapp_number,
    b.emailAddress ?? cur.email_address,
    b.website ?? cur.website,
    b.logoUrl ?? cur.logo_url,
    b.currency ?? cur.currency,
    b.taxRate !== undefined ? Number(b.taxRate) : cur.tax_rate,
    b.receiptHeader ?? cur.receipt_header,
    b.receiptFooter1 ?? cur.receipt_footer1,
    b.receiptFooter2 ?? cur.receipt_footer2,
    b.invoicePrefix ?? cur.invoice_prefix,
    b.billPrefix ?? cur.bill_prefix,
    b.invoiceNotes ?? cur.invoice_notes,
    b.termsConditions ?? cur.terms_conditions,
    b.quotationPrefix ?? cur.quotation_prefix,
    b.quotationDefaultValidityDays !== undefined ? Number(b.quotationDefaultValidityDays) : cur.quotation_default_validity_days,
    b.quotationDefaultNotes ?? cur.quotation_default_notes,
    b.quotationTermsConditions ?? cur.quotation_terms_conditions,
    b.quotationFooterNote ?? cur.quotation_footer_note,
    b.printerBrand ?? cur.printer_brand,
    b.printerModel ?? cur.printer_model,
    b.printerPaperWidth ?? cur.printer_paper_width,
    b.printerSpeed ?? cur.printer_speed,
    b.autoPrintOnCheckout !== undefined ? (b.autoPrintOnCheckout ? 1 : 0) : cur.auto_print_on_checkout,
    b.cipherMap ? JSON.stringify(b.cipherMap) : cur.cipher_map_json,
    b.labelSheetRows !== undefined ? Number(b.labelSheetRows) : cur.label_sheet_rows,
    b.labelSheetCols !== undefined ? Number(b.labelSheetCols) : cur.label_sheet_cols,
    b.lowStockThreshold !== undefined ? Number(b.lowStockThreshold) : cur.low_stock_threshold
  );

  const updated = db.prepare('SELECT * FROM store_settings WHERE id = 1').get();
  res.json(formatSettings(updated));
});

// Roles & RBAC
settingsRouter.get('/roles', requireAuth, (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM roles ORDER BY is_system DESC, name ASC').all() as any[];
  res.json(
    rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isSystem: Boolean(r.is_system),
      permissions: JSON.parse(r.permissions_json || '{}'),
    }))
  );
});

settingsRouter.post('/roles', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const { name, description, permissions } = req.body || {};
  if (!name?.trim()) {
    res.status(400).json({ error: 'Role name is required' });
    return;
  }
  const db = getDb();
  const id = `role-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare('INSERT INTO roles (id, name, description, is_system, permissions_json) VALUES (?, ?, ?, 0, ?)').run(
    id,
    name.trim(),
    String(description || ''),
    JSON.stringify(permissions || {})
  );
  res.status(201).json({ id, name: name.trim(), description: String(description || ''), isSystem: false, permissions: permissions || {} });
});

settingsRouter.put('/roles/:id', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const { name, description, permissions } = req.body || {};
  const db = getDb();
  const existing = db.prepare('SELECT * FROM roles WHERE id = ?').get(String(req.params.id)) as any;
  if (!existing) {
    res.status(404).json({ error: 'Role not found' });
    return;
  }
  db.prepare('UPDATE roles SET name = ?, description = ?, permissions_json = ? WHERE id = ?').run(
    name ?? existing.name,
    description ?? existing.description,
    permissions ? JSON.stringify(permissions) : existing.permissions_json,
    String(req.params.id)
  );
  res.json({ ok: true });
});

settingsRouter.delete('/roles/:id', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const db = getDb();
  const role = db.prepare('SELECT is_system FROM roles WHERE id = ?').get(String(req.params.id)) as any;
  if (!role) {
    res.status(404).json({ error: 'Role not found' });
    return;
  }
  if (role.is_system) {
    res.status(400).json({ error: 'System roles cannot be deleted' });
    return;
  }
  const inUse = (db.prepare('SELECT COUNT(*) as c FROM users WHERE role_id = ?').get(String(req.params.id)) as any).c;
  if (inUse > 0) {
    res.status(400).json({ error: 'Role is assigned to existing users' });
    return;
  }
  db.prepare('DELETE FROM roles WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});

// User Accounts
settingsRouter.get('/users', requireAuth, (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role_id as roleId, r.name as roleName,
              u.status, u.avatar, u.created_at as createdAt
       FROM users u JOIN roles r ON r.id = u.role_id
       ORDER BY u.created_at DESC`
    )
    .all();
  res.json(rows);
});

settingsRouter.post('/users', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const { name, email, password, roleId, status } = req.body || {};
  if (!name?.trim() || !email?.trim() || !password) {
    res.status(400).json({ error: 'Name, email, and password are required' });
    return;
  }
  const db = getDb();
  const id = `user-${Date.now()}`;
  const hash = bcrypt.hashSync(String(password), 10);
  db.prepare(
    'INSERT INTO users (id, name, email, password_hash, role_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, name.trim(), email.trim(), hash, roleId || 'role-cashier', status || 'Active', new Date().toISOString().slice(0, 10));
  res.status(201).json({ id, name: name.trim(), email: email.trim(), roleId: roleId || 'role-cashier', status: status || 'Active' });
});

settingsRouter.put('/users/:id', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const { name, email, password, roleId, status } = req.body || {};
  const db = getDb();
  const cur = db.prepare('SELECT * FROM users WHERE id = ?').get(String(req.params.id)) as any;
  if (!cur) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const hash = password ? bcrypt.hashSync(String(password), 10) : cur.password_hash;
  db.prepare('UPDATE users SET name = ?, email = ?, password_hash = ?, role_id = ?, status = ? WHERE id = ?').run(
    name ?? cur.name,
    email ?? cur.email,
    hash,
    roleId ?? cur.role_id,
    status ?? cur.status,
    String(req.params.id)
  );
  res.json({ ok: true });
});

settingsRouter.delete('/users/:id', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  if (String(req.params.id) === req.user?.id) {
    res.status(400).json({ error: 'Cannot delete the currently logged-in account' });
    return;
  }
  const db = getDb();
  db.prepare('DELETE FROM users WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});

// Data Backups: JSON Export, JSON Import, SQLite DB Download
settingsRouter.get('/backup/export', requireAuth, requirePermission('settings', 'manage'), (_req, res) => {
  const db = getDb();
  const payload = exportFullBackup(db);
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Disposition', `attachment; filename="pos-backup-${stamp}.json"`);
  res.json(payload);
});

settingsRouter.post('/backup/import', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const data = req.body;
  if (!data || typeof data !== 'object' || !Array.isArray(data.camera_pos_products)) {
    res.status(400).json({ error: 'Invalid backup JSON: expected camera_pos_products array' });
    return;
  }
  const db = getDb();
  const summary = importLegacyBackup(db, data);
  res.json({ ok: true, summary });
});

settingsRouter.get('/backup/sqlite', requireAuth, requirePermission('settings', 'manage'), (_req, res) => {
  const dbPath = getDbPath();
  if (dbPath === ':memory:' || !fs.existsSync(dbPath)) {
    res.status(404).json({ error: 'SQLite file not available' });
    return;
  }
  res.download(dbPath, `pos-database-${new Date().toISOString().slice(0, 10)}.db`);
});
