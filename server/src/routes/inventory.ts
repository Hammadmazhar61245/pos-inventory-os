import { Router } from 'express';
import { getDb, withTransaction } from '../db/database.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import {
  getProductSerialsMap,
  logInventoryChange,
  setProductInStockSerials,
  validateNewSerials,
} from '../services/inventoryService.js';

export const inventoryRouter = Router();

// Stock adjustment + manual barcode/serial management endpoint
inventoryRouter.put('/:productId/stock', requireAuth, requirePermission('inventory', 'updateStock'), (req, res) => {
  const db = getDb();
  const prod = db
    .prepare('SELECT * FROM products WHERE id = ? AND archived_at IS NULL')
    .get(String(req.params.productId)) as any;
  if (!prod) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }

  const {
    mode = 'set', // 'set' | 'serials'
    stock,
    unitBarcodes,
    primaryBarcode,
    isNonBarcode,
    reason,
    allowDuplicateSerials = false,
  } = req.body || {};

  if (mode === 'serials' || Array.isArray(unitBarcodes)) {
    const cleaned = (Array.isArray(unitBarcodes) ? unitBarcodes : [])
      .map((s: any) => String(s || '').trim())
      .filter(Boolean);

    if (cleaned.length > 0 && !allowDuplicateSerials) {
      const check = validateNewSerials(db, cleaned, prod.id);
      if (check.duplicatesInBatch.length > 0 || check.conflictsInDb.length > 0) {
        res.status(409).json({ error: 'Duplicate serial barcode detected', ...check });
        return;
      }
    }

    const result = withTransaction(db, () => {
      const synced = setProductInStockSerials(db, prod.id, cleaned, {
        primaryBarcode: primaryBarcode ?? prod.barcode,
        isNonBarcode: Boolean(isNonBarcode),
        forceStock: cleaned.length > 0 ? cleaned.length : Number(stock ?? 0),
      });

      logInventoryChange(db, {
        action: 'Stock Adjusted',
        productId: prod.id,
        productName: prod.name,
        previousValue: String(prod.stock),
        newValue: String(synced.stock),
        reason:
          reason ||
          (synced.hasSerialTracking
            ? `Manual serial update: ${synced.stock} unit(s) [${synced.unitBarcodes.slice(0, 5).join(', ')}${synced.unitBarcodes.length > 5 ? '...' : ''}] (By ${req.user?.name || 'Admin'})`
            : `Inventory stock adjustment: ${synced.stock} units (${synced.isNonBarcode ? 'Non-Barcode Product' : `Barcode: ${synced.primaryBarcode}`}) (By ${req.user?.name || 'Admin'})`),
        actorName: req.user?.name || 'Admin',
      });

      return synced;
    });

    res.json({ ok: true, ...result });
    return;
  }

  // Numeric stock set (for Non-Barcode or single-SKU barcode products)
  const nextStock = Math.max(0, Number(stock ?? prod.stock));
  const nextIsNonBarcode = isNonBarcode !== undefined ? Boolean(isNonBarcode) : Boolean(prod.is_non_barcode);
  const nextBarcode = nextIsNonBarcode ? '' : primaryBarcode !== undefined ? String(primaryBarcode).trim() : prod.barcode;

  withTransaction(db, () => {
    db.prepare(
      `UPDATE products SET stock = ?, barcode = ?, is_non_barcode = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(nextStock, nextBarcode, nextIsNonBarcode ? 1 : 0, prod.id);

    logInventoryChange(db, {
      action: 'Stock Adjusted',
      productId: prod.id,
      productName: prod.name,
      previousValue: String(prod.stock),
      newValue: String(nextStock),
      reason:
        reason ||
        `Inventory stock adjustment: ${nextStock} units (set) [${nextIsNonBarcode ? 'Non-Barcode Product' : nextBarcode || 'Barcode'}] (By ${req.user?.name || 'Admin'})`,
      actorName: req.user?.name || 'Admin',
    });
  });

  res.json({ ok: true, stock: nextStock, primaryBarcode: nextBarcode, isNonBarcode: nextIsNonBarcode });
});

// Quick Cost or Selling Price update from Inventory screen
inventoryRouter.put('/:productId/pricing', requireAuth, requirePermission('inventory', 'edit'), (req, res) => {
  const db = getDb();
  const prod = db
    .prepare('SELECT * FROM products WHERE id = ? AND archived_at IS NULL')
    .get(String(req.params.productId)) as any;
  if (!prod) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }

  const { costPrice, price, costCode } = req.body || {};
  withTransaction(db, () => {
    const nextCost = costPrice !== undefined ? Number(costPrice) : Number(prod.cost_price);
    const nextPrice = price !== undefined ? Number(price) : Number(prod.price);
    const nextCostCode = costCode !== undefined ? String(costCode).trim().toUpperCase() : prod.cost_code;

    db.prepare(`UPDATE products SET cost_price = ?, price = ?, cost_code = ?, updated_at = datetime('now') WHERE id = ?`).run(
      nextCost,
      nextPrice,
      nextCostCode,
      prod.id
    );

    if (nextCost !== Number(prod.cost_price)) {
      logInventoryChange(db, {
        action: 'Cost Changed',
        productId: prod.id,
        productName: prod.name,
        previousValue: `PKR ${Number(prod.cost_price).toLocaleString()}`,
        newValue: `PKR ${nextCost.toLocaleString()}`,
        reason: `Cost price edited in Inventory by ${req.user?.name || 'Admin'}`,
        actorName: req.user?.name || 'Admin',
      });
    }
    if (nextPrice !== Number(prod.price)) {
      logInventoryChange(db, {
        action: 'Price Changed',
        productId: prod.id,
        productName: prod.name,
        previousValue: `PKR ${Number(prod.price).toLocaleString()}`,
        newValue: `PKR ${nextPrice.toLocaleString()}`,
        reason: `Selling price edited in Inventory by ${req.user?.name || 'Admin'}`,
        actorName: req.user?.name || 'Admin',
      });
    }
  });

  res.json({ ok: true });
});

// Get serials history for a single product (IN_STOCK, SOLD, DISPATCHED, etc.)
inventoryRouter.get('/:productId/serials', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, serial_code as serialCode, status, purchase_id as purchaseId,
              sale_id as saleId, notes, created_at as createdAt, updated_at as updatedAt
       FROM product_serials
       WHERE product_id = ?
       ORDER BY CASE WHEN status = 'IN_STOCK' THEN 0 ELSE 1 END, rowid DESC`
    )
    .all(String(req.params.productId));
  res.json(rows);
});

// Audit Log (paginated + searchable)
inventoryRouter.get('/audit-logs', requireAuth, (req, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim();
  const action = String(req.query.action || '').trim();
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));
  const offset = (page - 1) * limit;

  const where: string[] = ['1=1'];
  const params: any[] = [];
  if (search) {
    const like = `%${search}%`;
    where.push('(product_name LIKE ? OR reason LIKE ? OR action LIKE ?)');
    params.push(like, like, like);
  }
  if (action && action !== 'all') {
    where.push('action = ?');
    params.push(action);
  }
  const whereSql = where.join(' AND ');

  const total = (db.prepare(`SELECT COUNT(*) as c FROM inventory_logs WHERE ${whereSql}`).get(...params) as any).c;
  const items = db
    .prepare(
      `SELECT id, date_label as date, timestamp, action, product_id as productId,
              product_name as productName, previous_value as previousValue,
              new_value as newValue, reason, actor_name as actorName
       FROM inventory_logs
       WHERE ${whereSql}
       ORDER BY timestamp DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  const serialMap = getProductSerialsMap(db);
  res.json({ items, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)), activeSerialCount: Array.from(serialMap.values()).reduce((a, b) => a + b.length, 0) });
});
