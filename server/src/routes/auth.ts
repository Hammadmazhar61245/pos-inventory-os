import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { getDb } from '../db/database.js';
import { AUTH_COOKIE, loadUserById, requireAuth, signToken } from '../middleware/auth.js';

export const authRouter = Router();

authRouter.post('/login', (req, res) => {
  const { identifier, email, password } = req.body || {};
  const loginKey = String(identifier || email || '').trim().toLowerCase();
  const rawPass = String(password || '');

  if (!loginKey || !rawPass) {
    res.status(400).json({ error: 'Email/username and password are required' });
    return;
  }

  const db = getDb();
  const candidates = db
    .prepare(
      `SELECT id, name, email, password_hash, role_id, status
       FROM users
       WHERE lower(email) = ? OR lower(name) = ?`
    )
    .all(loginKey, loginKey) as Array<{
    id: string;
    name: string;
    email: string;
    password_hash: string;
    role_id: string;
    status: string;
  }>;

  const matched = candidates.find((u) => {
    if (u.status !== 'Active') return false;
    if (u.password_hash.startsWith('$2')) {
      return bcrypt.compareSync(rawPass, u.password_hash);
    }
    return u.password_hash === rawPass;
  });

  if (!matched) {
    res.status(401).json({ error: 'Invalid credentials or inactive account' });
    return;
  }

  const user = loadUserById(matched.id);
  if (!user) {
    res.status(401).json({ error: 'User profile not found' });
    return;
  }

  const token = signToken(user.id);
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  res.json({ user, token });
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(AUTH_COOKIE);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// Auto-session check for localhost single-terminal convenience: returns active user or indicates login needed
authRouter.get('/session', (req, res) => {
  const db = getDb();
  const token =
    req.cookies?.[AUTH_COOKIE] ||
    (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);

  if (token) {
    // Delegate to requireAuth-like decode
    try {
      const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
      if (userCount === 0) {
        res.json({ user: null, requiresSetup: true });
        return;
      }
    } catch {
      // ignore
    }
  }
  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  const storeRow = db
    .prepare('SELECT shop_name FROM store_settings WHERE id = 1')
    .get() as { shop_name?: string } | undefined;
  const accounts = db
    .prepare(
      `SELECT u.id, u.name, u.email, r.name as roleName
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.status = 'Active'
       ORDER BY CASE WHEN u.id = 'user-admin' THEN 0 ELSE 1 END, u.name ASC`
    )
    .all();
  res.json({
    hasUsers: userCount > 0,
    shopName: storeRow?.shop_name || 'Five Star Electronics Plus',
    accounts,
  });
});

authRouter.post('/change-password', requireAuth, (req, res) => {
  const { currentPassword, newPassword, confirmPassword } = req.body || {};
  if (!currentPassword || !newPassword) {
    res.status(400).json({ error: 'Current password and new password are required' });
    return;
  }
  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    res.status(400).json({ error: 'New passwords do not match' });
    return;
  }
  if (String(newPassword).length < 4) {
    res.status(400).json({ error: 'New password must be at least 4 characters' });
    return;
  }

  const db = getDb();
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as
    | { password_hash: string }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const valid = row.password_hash.startsWith('$2')
    ? bcrypt.compareSync(String(currentPassword), row.password_hash)
    : row.password_hash === String(currentPassword);

  if (!valid) {
    res.status(400).json({ error: 'Current password is incorrect' });
    return;
  }

  const nextHash = bcrypt.hashSync(String(newPassword), 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, req.user!.id);
  res.json({ ok: true });
});

// Global topbar search across products, serial barcodes, invoices, and customers
authRouter.get('/global-search', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    res.json({ products: [], invoices: [], customers: [] });
    return;
  }
  const db = getDb();
  const like = `%${q}%`;

  const products = db
    .prepare(
      `SELECT DISTINCT p.id, p.name, p.barcode, p.brand, p.category, p.price, p.stock
       FROM products p
       LEFT JOIN product_serials ps ON ps.product_id = p.id
       WHERE p.archived_at IS NULL
         AND (p.name LIKE ? OR p.barcode LIKE ? OR p.brand LIKE ? OR ps.serial_code LIKE ?)
       LIMIT 8`
    )
    .all(like, like, like, like);

  const invoices = db
    .prepare(
      `SELECT id, invoice_number as invoiceNumber, bill_number as billNumber, date,
              customer_name as customerName, grand_total as grandTotal, payment_method as paymentMethod
       FROM sales
       WHERE invoice_number LIKE ? OR bill_number LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ? OR items_json LIKE ?
       ORDER BY timestamp DESC
       LIMIT 6`
    )
    .all(like, like, like, like, like);

  const customers = db
    .prepare(
      `SELECT id, name, phone, credit_balance as creditBalance, total_spent as totalSpent
       FROM customers
       WHERE name LIKE ? OR phone LIKE ?
       LIMIT 5`
    )
    .all(like, like);

  res.json({ products, invoices, customers });
});

// Notifications feed (latest stock/purchase audit logs + pending badges)
authRouter.get('/notifications', requireAuth, (_req, res) => {
  const db = getDb();
  const logs = db
    .prepare(
      `SELECT id, date_label as date, timestamp, action, product_id as productId,
              product_name as productName, previous_value as previousValue,
              new_value as newValue, reason, actor_name as actorName
       FROM inventory_logs
       ORDER BY timestamp DESC
       LIMIT 20`
    )
    .all();

  const badges = {
    quotations: (db.prepare(`SELECT COUNT(*) as c FROM quotations WHERE status IN ('Draft', 'Pending')`).get() as any).c,
    securityPending: (db.prepare(`SELECT COUNT(*) as c FROM security_register WHERE status = 'Pending'`).get() as any).c,
    repairsPending: (db.prepare(`SELECT COUNT(*) as c FROM repair_jobs WHERE status = 'Pending'`).get() as any).c,
    warrantyActive: (db.prepare(`SELECT COUNT(*) as c FROM warranty_claims WHERE status != 'completed'`).get() as any).c,
    creditDue: (db.prepare(`SELECT COUNT(*) as c FROM sales WHERE credit_status IN ('Unpaid', 'Partial') AND credit_amount > 0`).get() as any).c,
    expensesCount: (db.prepare(`SELECT COUNT(*) as c FROM expenses`).get() as any).c,
  };

  res.json({ logs, unreadCount: Math.min(logs.length, 8), badges });
});
