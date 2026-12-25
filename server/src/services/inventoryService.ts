import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export interface SerialSyncResult {
  stock: number;
  primaryBarcode: string;
  unitBarcodes: string[];
  hasSerialTracking: boolean;
  isNonBarcode: boolean;
}

export function logInventoryChange(
  db: DatabaseSync,
  params: {
    action: string;
    productId: string | null;
    productName: string;
    previousValue: string;
    newValue: string;
    reason: string;
    actorName?: string;
  }
): void {
  const now = new Date();
  const dateLabel = now.toLocaleString('en-US', {
    month: 'numeric',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  db.prepare(`
    INSERT INTO inventory_logs (id, date_label, timestamp, action, product_id, product_name, previous_value, new_value, reason, actor_name)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `log-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
    dateLabel,
    Date.now(),
    params.action,
    params.productId,
    params.productName,
    params.previousValue,
    params.newValue,
    params.reason,
    params.actorName || 'Admin'
  );
}

/**
 * Validates that none of the new serial codes are already IN_STOCK on another product
 * (or duplicated within the same batch).
 */
export function validateNewSerials(
  db: DatabaseSync,
  serials: string[],
  excludeProductId?: string
): { duplicatesInBatch: string[]; conflictsInDb: Array<{ serial: string; productName: string; productId: string }> } {
  const cleaned = serials.map((s) => s.trim()).filter(Boolean);
  const seen = new Set<string>();
  const duplicatesInBatch: string[] = [];
  for (const s of cleaned) {
    if (seen.has(s)) duplicatesInBatch.push(s);
    seen.add(s);
  }

  const conflictsInDb: Array<{ serial: string; productName: string; productId: string }> = [];
  const checkStmt = db.prepare(`
    SELECT ps.serial_code, ps.product_id, p.name as product_name
    FROM product_serials ps
    JOIN products p ON p.id = ps.product_id
    WHERE ps.serial_code = ? AND ps.status = 'IN_STOCK'
  `);

  for (const s of seen) {
    const rows = checkStmt.all(s) as Array<{ serial_code: string; product_id: string; product_name: string }>;
    for (const r of rows) {
      if (!excludeProductId || r.product_id !== excludeProductId) {
        conflictsInDb.push({ serial: s, productName: r.product_name, productId: r.product_id });
      }
    }
  }

  return { duplicatesInBatch, conflictsInDb };
}

/**
 * Replaces the IN_STOCK serial list for a product and keeps `products.stock`, `products.barcode`,
 * `has_serial_tracking`, and `is_non_barcode` strictly synchronized.
 */
export function setProductInStockSerials(
  db: DatabaseSync,
  productId: string,
  serials: string[],
  options: { primaryBarcode?: string; isNonBarcode?: boolean; forceStock?: number } = {}
): SerialSyncResult {
  const cleaned = serials.map((s) => s.trim()).filter(Boolean);
  db.prepare(`DELETE FROM product_serials WHERE product_id = ? AND status = 'IN_STOCK'`).run(productId);

  const insertStmt = db.prepare(`
    INSERT INTO product_serials (id, product_id, serial_code, status)
    VALUES (?, ?, ?, 'IN_STOCK')
  `);
  for (const code of cleaned) {
    insertStmt.run(`ser-${crypto.randomUUID().slice(0, 12)}`, productId, code);
  }

  const hasSerialTracking = cleaned.length > 0;
  const primaryBarcode = hasSerialTracking
    ? cleaned[0]
    : options.isNonBarcode
      ? ''
      : (options.primaryBarcode ?? '').trim();
  const isNonBarcode = Boolean(options.isNonBarcode) || (!hasSerialTracking && !primaryBarcode);
  const stock = hasSerialTracking ? cleaned.length : (options.forceStock ?? 0);

  db.prepare(`
    UPDATE products
    SET stock = ?, barcode = ?, has_serial_tracking = ?, is_non_barcode = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(stock, primaryBarcode, hasSerialTracking ? 1 : 0, isNonBarcode ? 1 : 0, productId);

  return { stock, primaryBarcode, unitBarcodes: cleaned, hasSerialTracking, isNonBarcode };
}

/**
 * Adds incoming serials (e.g. from Purchase or Manual Stock Addition) and increments product stock.
 */
export function addSerialsToStock(
  db: DatabaseSync,
  productId: string,
  serials: string[],
  purchaseId?: string
): void {
  const cleaned = serials.map((s) => s.trim()).filter(Boolean);
  if (cleaned.length === 0) return;

  const insertStmt = db.prepare(`
    INSERT INTO product_serials (id, product_id, serial_code, status, purchase_id)
    VALUES (?, ?, ?, 'IN_STOCK', ?)
  `);
  for (const code of cleaned) {
    insertStmt.run(`ser-${crypto.randomUUID().slice(0, 12)}`, productId, code, purchaseId ?? null);
  }

  const countRow = db
    .prepare(`SELECT COUNT(*) as cnt, MIN(serial_code) as first_code FROM product_serials WHERE product_id = ? AND status = 'IN_STOCK'`)
    .get(productId) as { cnt: number; first_code: string | null };

  const prod = db.prepare(`SELECT barcode FROM products WHERE id = ?`).get(productId) as { barcode: string } | undefined;
  const newBarcode = prod?.barcode ? prod.barcode : (countRow.first_code || cleaned[0]);

  db.prepare(`
    UPDATE products
    SET stock = ?, barcode = ?, has_serial_tracking = 1, is_non_barcode = 0, updated_at = datetime('now')
    WHERE id = ?
  `).run(countRow.cnt, newBarcode, productId);
}

/**
 * Marks specific serials as SOLD (or consumes oldest IN_STOCK serials if product is serialized and specific ones weren't selected)
 * and decrements product stock.
 */
export function consumeStockForSale(
  db: DatabaseSync,
  productId: string,
  quantity: number,
  selectedSerials: string[],
  saleId: string
): string[] {
  const prod = db
    .prepare(`SELECT id, name, stock, has_serial_tracking, barcode FROM products WHERE id = ?`)
    .get(productId) as { id: string; name: string; stock: number; has_serial_tracking: number; barcode: string } | undefined;
  if (!prod) return selectedSerials;

  const consumed: string[] = [];
  const inStockSerials = db
    .prepare(`SELECT id, serial_code FROM product_serials WHERE product_id = ? AND status = 'IN_STOCK' ORDER BY rowid ASC`)
    .all(productId) as Array<{ id: string; serial_code: string }>;

  if (inStockSerials.length > 0) {
    const updateSerial = db.prepare(`UPDATE product_serials SET status = 'SOLD', sale_id = ?, updated_at = datetime('now') WHERE id = ?`);
    const wanted = selectedSerials.map((s) => s.trim()).filter(Boolean);
    const usedIds = new Set<string>();

    for (const code of wanted) {
      const found = inStockSerials.find((s) => s.serial_code === code && !usedIds.has(s.id));
      if (found) {
        updateSerial.run(saleId, found.id);
        usedIds.add(found.id);
        consumed.push(found.serial_code);
      }
    }

    // If cashier didn't explicitly pick all serials, consume remaining FIFO from inStockSerials
    const remainingNeeded = Math.max(0, Math.round(quantity) - consumed.length);
    for (const row of inStockSerials) {
      if (consumed.length >= Math.round(quantity)) break;
      if (!usedIds.has(row.id) && remainingNeeded > 0) {
        updateSerial.run(saleId, row.id);
        usedIds.add(row.id);
        consumed.push(row.serial_code);
      }
    }

    const remainingRow = db
      .prepare(`SELECT COUNT(*) as cnt, MIN(serial_code) as first_code FROM product_serials WHERE product_id = ? AND status = 'IN_STOCK'`)
      .get(productId) as { cnt: number; first_code: string | null };

    const nextStock = Math.max(0, prod.stock - quantity);
    const syncedStock = prod.has_serial_tracking ? remainingRow.cnt : nextStock;
    const nextPrimary = remainingRow.first_code || prod.barcode;
    db.prepare(`UPDATE products SET stock = ?, barcode = ?, updated_at = datetime('now') WHERE id = ?`).run(
      syncedStock,
      nextPrimary,
      productId
    );
    return consumed;
  }

  // Non-serialized or single-barcode stock decrement
  const newStock = Math.max(0, prod.stock - quantity);
  db.prepare(`UPDATE products SET stock = ?, updated_at = datetime('now') WHERE id = ?`).run(newStock, productId);
  return selectedSerials;
}

/**
 * Restores returned serials/quantity back into IN_STOCK.
 */
export function restoreStockFromReturn(
  db: DatabaseSync,
  productId: string,
  quantity: number,
  serials: string[]
): void {
  const prod = db
    .prepare(`SELECT id, stock, has_serial_tracking, barcode FROM products WHERE id = ?`)
    .get(productId) as { id: string; stock: number; has_serial_tracking: number; barcode: string } | undefined;
  if (!prod) return;

  const cleaned = serials.map((s) => s.trim()).filter(Boolean);
  if (cleaned.length > 0) {
    const updateExisting = db.prepare(
      `UPDATE product_serials SET status = 'IN_STOCK', sale_id = NULL, updated_at = datetime('now') WHERE product_id = ? AND serial_code = ? AND status != 'IN_STOCK'`
    );
    const insertFresh = db.prepare(
      `INSERT INTO product_serials (id, product_id, serial_code, status) VALUES (?, ?, ?, 'IN_STOCK')`
    );
    for (const code of cleaned) {
      const res = updateExisting.run(productId, code);
      if (!res.changes) {
        insertFresh.run(`ser-${crypto.randomUUID().slice(0, 12)}`, productId, code);
      }
    }
    const countRow = db
      .prepare(`SELECT COUNT(*) as cnt, MIN(serial_code) as first_code FROM product_serials WHERE product_id = ? AND status = 'IN_STOCK'`)
      .get(productId) as { cnt: number; first_code: string | null };
    db.prepare(`UPDATE products SET stock = ?, barcode = ?, has_serial_tracking = 1, updated_at = datetime('now') WHERE id = ?`).run(
      Math.max(countRow.cnt, prod.stock + quantity),
      prod.barcode || countRow.first_code || cleaned[0],
      productId
    );
    return;
  }

  db.prepare(`UPDATE products SET stock = stock + ?, updated_at = datetime('now') WHERE id = ?`).run(quantity, productId);
}

export function getProductSerialsMap(db: DatabaseSync, productIds?: string[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  let rows: Array<{ product_id: string; serial_code: string }>;
  if (productIds && productIds.length > 0) {
    const placeholders = productIds.map(() => '?').join(',');
    rows = db
      .prepare(
        `SELECT product_id, serial_code FROM product_serials WHERE status = 'IN_STOCK' AND product_id IN (${placeholders}) ORDER BY rowid ASC`
      )
      .all(...productIds) as Array<{ product_id: string; serial_code: string }>;
  } else {
    rows = db
      .prepare(`SELECT product_id, serial_code FROM product_serials WHERE status = 'IN_STOCK' ORDER BY rowid ASC`)
      .all() as Array<{ product_id: string; serial_code: string }>;
  }
  for (const r of rows) {
    const arr = map.get(r.product_id) || [];
    arr.push(r.serial_code);
    map.set(r.product_id, arr);
  }
  return map;
}
