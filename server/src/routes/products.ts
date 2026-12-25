import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb, withTransaction } from '../db/database.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { encodeCostCipher, parseCipherMap } from '../services/cipherService.js';
import {
  getProductSerialsMap,
  logInventoryChange,
  setProductInStockSerials,
  validateNewSerials,
} from '../services/inventoryService.js';

export const productsRouter = Router();

function normalizeName(v: string): string {
  return v.trim().toLowerCase().replace(/\s+/g, ' ');
}

function getCipherMap(db: ReturnType<typeof getDb>) {
  const row = db.prepare('SELECT cipher_map_json FROM store_settings WHERE id = 1').get() as any;
  return parseCipherMap(row?.cipher_map_json);
}

function formatProduct(row: any, serials: string[], cipherMap: Record<string, string>) {
  const stock = Number(row.stock || 0);
  const threshold = Number(row.low_stock_threshold || 5);
  const status = stock <= 0 ? 'Out of Stock' : stock < threshold ? 'Low Stock' : 'In Stock';
  const computedCipher = row.cost_code || encodeCostCipher(Number(row.cost_price || 0), cipherMap);

  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    barcode: row.barcode || '',
    isAutoBarcode: Boolean(row.is_auto_barcode),
    hasSerialTracking: Boolean(row.has_serial_tracking) || serials.length > 0,
    isNonBarcode: Boolean(row.is_non_barcode) || (!row.barcode && serials.length === 0),
    brand: row.brand,
    category: row.category,
    costPrice: Number(row.cost_price || 0),
    price: Number(row.price || 0),
    costCode: computedCipher,
    customCostCode: row.cost_code || '',
    stock,
    lowStockThreshold: threshold,
    status,
    description: row.description || '',
    haveWarranty: Boolean(row.have_warranty),
    warrantyPeriodType: row.warranty_period_type || 'year',
    warrantyPeriodValue: Number(row.warranty_period_value || 0),
    supplierId: row.supplier_id || null,
    supplierName: row.supplier_name || '',
    unitBarcodes: serials,
    createdAt: row.created_at,
  };
}

// List products with full filtering, barcode/serial gun lookup, pagination, and KPIs
productsRouter.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim();
  const brand = String(req.query.brand || '').trim();
  const category = String(req.query.category || '').trim();
  const supplier = String(req.query.supplier || '').trim();
  const stockStatus = String(req.query.stockStatus || '').trim(); // in_stock | low_stock | out_of_stock | available
  const printableOnly = req.query.printableOnly === 'true';
  const sortBy = String(req.query.sortBy || 'default');
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(2000, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;

  const where: string[] = ['p.archived_at IS NULL'];
  const params: any[] = [];

  if (search) {
    const like = `%${search}%`;
    where.push(
      `(p.name LIKE ? OR p.barcode LIKE ? OR p.sku LIKE ? OR p.brand LIKE ? OR p.category LIKE ? OR p.supplier_name LIKE ? OR EXISTS (SELECT 1 FROM product_serials ps WHERE ps.product_id = p.id AND ps.serial_code LIKE ?))`
    );
    params.push(like, like, like, like, like, like, like);
  }
  if (brand && brand !== 'all') {
    where.push('p.brand = ?');
    params.push(brand);
  }
  if (category && category !== 'all') {
    where.push('p.category = ?');
    params.push(category);
  }
  if (supplier && supplier !== 'all') {
    where.push('p.supplier_name = ?');
    params.push(supplier);
  }
  if (stockStatus === 'out_of_stock') {
    where.push('p.stock <= 0');
  } else if (stockStatus === 'low_stock') {
    where.push('p.stock > 0 AND p.stock < p.low_stock_threshold');
  } else if (stockStatus === 'in_stock') {
    where.push('p.stock >= p.low_stock_threshold');
  } else if (stockStatus === 'available') {
    where.push('p.stock > 0');
  }
  if (printableOnly) {
    where.push(`(p.barcode != '' OR EXISTS (SELECT 1 FROM product_serials ps WHERE ps.product_id = p.id AND ps.status = 'IN_STOCK'))`);
  }

  const whereSql = where.join(' AND ');
  let orderSql = 'p.rowid ASC';
  if (sortBy === 'name_asc') orderSql = 'p.name COLLATE NOCASE ASC';
  else if (sortBy === 'name_desc') orderSql = 'p.name COLLATE NOCASE DESC';
  else if (sortBy === 'price_asc') orderSql = 'p.price ASC';
  else if (sortBy === 'price_desc') orderSql = 'p.price DESC';
  else if (sortBy === 'cost_asc') orderSql = 'p.cost_price ASC';
  else if (sortBy === 'cost_desc') orderSql = 'p.cost_price DESC';
  else if (sortBy === 'stock_desc') orderSql = 'p.stock DESC';
  else if (sortBy === 'newest') orderSql = 'p.created_at DESC, p.rowid DESC';

  const totalRow = db.prepare(`SELECT COUNT(*) as total FROM products p WHERE ${whereSql}`).get(...params) as { total: number };
  const rows = db
    .prepare(`SELECT p.* FROM products p WHERE ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`)
    .all(...params, limit, offset) as any[];

  const serialMap = getProductSerialsMap(
    db,
    rows.map((r) => r.id)
  );
  const cipherMap = getCipherMap(db);
  const items = rows.map((r) => formatProduct(r, serialMap.get(r.id) || [], cipherMap));

  // Global KPI stats
  const stats = db
    .prepare(
      `SELECT
        COUNT(*) as totalProducts,
        COALESCE(SUM(stock), 0) as totalUnits,
        COALESCE(SUM(CASE WHEN stock > 0 AND stock < low_stock_threshold THEN 1 ELSE 0 END), 0) as lowStock,
        COALESCE(SUM(CASE WHEN stock <= 0 THEN 1 ELSE 0 END), 0) as outOfStock,
        COALESCE(SUM(CASE WHEN stock >= low_stock_threshold THEN 1 ELSE 0 END), 0) as normalStock,
        COALESCE(SUM(stock * price), 0) as retailValuation,
        COALESCE(SUM(CASE WHEN stock > 0 THEN stock * cost_price ELSE 0 END), 0) as costValuation,
        COALESCE(SUM(cost_price), 0) as totalCatalogUnitCost,
        COALESCE(SUM(CASE WHEN barcode != '' THEN 1 ELSE 0 END), 0) as printableCount
       FROM products WHERE archived_at IS NULL`
    )
    .get() as any;

  const brandsCount = (db.prepare('SELECT COUNT(*) as c FROM brands').get() as any).c;
  const categoriesCount = (db.prepare('SELECT COUNT(*) as c FROM categories').get() as any).c;

  res.json({
    items,
    total: totalRow.total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(totalRow.total / limit)),
    kpis: {
      ...stats,
      brandsCount,
      categoriesCount,
    },
  });
});

// Fast exact barcode or unit serial lookup for USB Scanner Gun (POS, Purchasing, Security Register)
productsRouter.get('/lookup/:code', requireAuth, (req, res) => {
  const code = String(req.params.code || '').trim();
  if (!code) {
    res.status(400).json({ error: 'Barcode is required' });
    return;
  }
  const db = getDb();
  const cipherMap = getCipherMap(db);

  // 1. Check exact IN_STOCK serial match first
  const serialMatch = db
    .prepare(
      `SELECT ps.serial_code, p.*
       FROM product_serials ps
       JOIN products p ON p.id = ps.product_id
       WHERE ps.serial_code = ? AND ps.status = 'IN_STOCK' AND p.archived_at IS NULL
       LIMIT 1`
    )
    .get(code) as any;

  if (serialMatch) {
    const serialMap = getProductSerialsMap(db, [serialMatch.id]);
    res.json({
      matchType: 'serial',
      matchedSerial: serialMatch.serial_code,
      product: formatProduct(serialMatch, serialMap.get(serialMatch.id) || [], cipherMap),
    });
    return;
  }

  // 2. Check exact product primary barcode or SKU
  const prodMatch = db
    .prepare(`SELECT * FROM products WHERE (barcode = ? OR sku = ?) AND archived_at IS NULL LIMIT 1`)
    .get(code, code) as any;

  if (prodMatch) {
    const serialMap = getProductSerialsMap(db, [prodMatch.id]);
    res.json({
      matchType: 'barcode',
      matchedSerial: null,
      product: formatProduct(prodMatch, serialMap.get(prodMatch.id) || [], cipherMap),
    });
    return;
  }

  res.status(404).json({ error: `No product found with barcode or serial "${code}"` });
});

// Validate serials before saving (for live UI feedback during manual barcode entry)
productsRouter.post('/validate-serials', requireAuth, (req, res) => {
  const { serials = [], excludeProductId } = req.body || {};
  const db = getDb();
  const result = validateNewSerials(db, Array.isArray(serials) ? serials : [], excludeProductId);
  res.json(result);
});

// Create new product (supports 0 stock catalog item, non-barcode bulk, single barcode, or serialized multi-unit)
productsRouter.post('/', requireAuth, requirePermission('products', 'add'), (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Product name is required' });
    return;
  }

  const db = getDb();
  const unitBarcodes: string[] = Array.isArray(b.unitBarcodes)
    ? b.unitBarcodes.map((x: any) => String(x || '').trim()).filter(Boolean)
    : [];

  if (unitBarcodes.length > 0 && !b.allowDuplicateSerials) {
    const check = validateNewSerials(db, unitBarcodes);
    if (check.duplicatesInBatch.length > 0 || check.conflictsInDb.length > 0) {
      res.status(409).json({
        error: 'Duplicate serial barcode detected',
        ...check,
      });
      return;
    }
  }

  const brandName = String(b.brand || 'NON BRANDED PRODUCT').trim() || 'NON BRANDED PRODUCT';
  const categoryName = String(b.category || 'Accessories').trim() || 'Accessories';
  const costPrice = Number(b.costPrice || 0);
  const price = Number(b.price || 0);
  const isNonBarcode = Boolean(b.isNonBarcode);
  const initialStock = unitBarcodes.length > 0 ? unitBarcodes.length : Number(b.stock || 0);
  const primaryBarcode = isNonBarcode
    ? ''
    : unitBarcodes.length > 0
      ? unitBarcodes[0]
      : String(b.barcode || '').trim();
  const hasSerialTracking = unitBarcodes.length > 0 || Boolean(b.hasSerialTracking);
  const id = `prod-${Date.now()}-${crypto.randomUUID().slice(0, 4)}`;
  const sku = String(b.sku || `SKU-${Math.floor(100000 + Math.random() * 900000)}`);

  const created = withTransaction(db, () => {
    // Auto-register brand & category if missing (case-insensitive)
    const normBrand = normalizeName(brandName);
    if (!db.prepare('SELECT id FROM brands WHERE normalized_name = ?').get(normBrand)) {
      db.prepare('INSERT INTO brands (id, name, normalized_name) VALUES (?, ?, ?)').run(
        `brand-${crypto.randomUUID().slice(0, 8)}`,
        brandName,
        normBrand
      );
    }
    const normCat = normalizeName(categoryName);
    if (!db.prepare('SELECT id FROM categories WHERE normalized_name = ?').get(normCat)) {
      db.prepare('INSERT INTO categories (id, name, normalized_name) VALUES (?, ?, ?)').run(
        `cat-${crypto.randomUUID().slice(0, 8)}`,
        categoryName,
        normCat
      );
    }

    db.prepare(`
      INSERT INTO products (
        id, name, sku, barcode, is_auto_barcode, has_serial_tracking, is_non_barcode,
        brand, category, cost_price, price, cost_code, stock, description,
        have_warranty, warranty_period_type, warranty_period_value,
        supplier_id, supplier_name, source_module, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      name,
      sku,
      primaryBarcode,
      b.isAutoBarcode ? 1 : 0,
      hasSerialTracking ? 1 : 0,
      isNonBarcode || (!primaryBarcode && unitBarcodes.length === 0) ? 1 : 0,
      brandName,
      categoryName,
      costPrice,
      price,
      String(b.costCode || '').trim().toUpperCase(),
      initialStock,
      String(b.description || ''),
      b.haveWarranty ? 1 : 0,
      String(b.warrantyPeriodType || 'year'),
      Number(b.warrantyPeriodValue || (b.haveWarranty ? 1 : 0)),
      b.supplierId || null,
      String(b.supplierName || ''),
      String(b.sourceModule || 'catalog'),
      new Date().toISOString().slice(0, 10)
    );

    if (unitBarcodes.length > 0) {
      setProductInStockSerials(db, id, unitBarcodes, { primaryBarcode, isNonBarcode: false });
    }

    logInventoryChange(db, {
      action: 'Product Added',
      productId: id,
      productName: name,
      previousValue: '0',
      newValue: `${initialStock} units`,
      reason:
        unitBarcodes.length > 0
          ? `Added to catalog with ${unitBarcodes.length} serial(s): ${unitBarcodes.slice(0, 5).join(', ')}`
          : isNonBarcode
            ? `Added as Non-Barcode Product (${initialStock} units)`
            : `Added to catalog (${initialStock} units)`,
      actorName: req.user?.name || 'Admin',
    });

    return db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  });

  const cipherMap = getCipherMap(db);
  res.status(201).json(formatProduct(created, unitBarcodes, cipherMap));
});

// Update product details (including costCode cipher, warranty, barcode, prices, serials)
productsRouter.put('/:id', requireAuth, requirePermission('products', 'edit'), (req, res) => {
  const db = getDb();
  const cur = db.prepare('SELECT * FROM products WHERE id = ? AND archived_at IS NULL').get(String(req.params.id)) as any;
  if (!cur) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }

  const b = req.body || {};
  const unitBarcodes: string[] | undefined = Array.isArray(b.unitBarcodes)
    ? b.unitBarcodes.map((x: any) => String(x || '').trim()).filter(Boolean)
    : undefined;

  if (unitBarcodes && unitBarcodes.length > 0 && !b.allowDuplicateSerials) {
    const check = validateNewSerials(db, unitBarcodes, cur.id);
    if (check.duplicatesInBatch.length > 0 || check.conflictsInDb.length > 0) {
      res.status(409).json({ error: 'Duplicate serial barcode detected', ...check });
      return;
    }
  }

  const updated = withTransaction(db, () => {
    const nextName = b.name !== undefined ? String(b.name).trim() : cur.name;
    const nextCost = b.costPrice !== undefined ? Number(b.costPrice) : cur.cost_price;
    const nextPrice = b.price !== undefined ? Number(b.price) : cur.price;
    const nextCostCode = b.costCode !== undefined ? String(b.costCode).trim().toUpperCase() : cur.cost_code;
    const nextIsNonBarcode = b.isNonBarcode !== undefined ? (b.isNonBarcode ? 1 : 0) : cur.is_non_barcode;
    const nextBarcode = nextIsNonBarcode
      ? ''
      : b.barcode !== undefined
        ? String(b.barcode).trim()
        : cur.barcode;

    db.prepare(`
      UPDATE products SET
        name = ?, sku = ?, barcode = ?, is_non_barcode = ?,
        brand = ?, category = ?, cost_price = ?, price = ?, cost_code = ?,
        description = ?, have_warranty = ?, warranty_period_type = ?, warranty_period_value = ?,
        supplier_id = ?, supplier_name = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      nextName,
      b.sku ?? cur.sku,
      nextBarcode,
      nextIsNonBarcode,
      b.brand ?? cur.brand,
      b.category ?? cur.category,
      nextCost,
      nextPrice,
      nextCostCode,
      b.description ?? cur.description,
      b.haveWarranty !== undefined ? (b.haveWarranty ? 1 : 0) : cur.have_warranty,
      b.warrantyPeriodType ?? cur.warranty_period_type,
      b.warrantyPeriodValue !== undefined ? Number(b.warrantyPeriodValue) : cur.warranty_period_value,
      b.supplierId !== undefined ? b.supplierId : cur.supplier_id,
      b.supplierName !== undefined ? b.supplierName : cur.supplier_name,
      cur.id
    );

    if (unitBarcodes !== undefined) {
      setProductInStockSerials(db, cur.id, unitBarcodes, {
        primaryBarcode: nextBarcode,
        isNonBarcode: Boolean(nextIsNonBarcode),
        forceStock: b.stock !== undefined ? Number(b.stock) : Number(cur.stock),
      });
    } else if (b.stock !== undefined && Number(b.stock) !== Number(cur.stock)) {
      db.prepare(`UPDATE products SET stock = ?, updated_at = datetime('now') WHERE id = ?`).run(Number(b.stock), cur.id);
      logInventoryChange(db, {
        action: 'Stock Adjusted',
        productId: cur.id,
        productName: nextName,
        previousValue: String(cur.stock),
        newValue: String(b.stock),
        reason: `Catalog stock edited by ${req.user?.name || 'Admin'} (${cur.stock} -> ${b.stock} units)`,
        actorName: req.user?.name || 'Admin',
      });
    }

    if (nextPrice !== cur.price) {
      logInventoryChange(db, {
        action: 'Price Changed',
        productId: cur.id,
        productName: nextName,
        previousValue: `PKR ${Number(cur.price).toLocaleString()}`,
        newValue: `PKR ${nextPrice.toLocaleString()}`,
        reason: 'Price modified in product catalog',
        actorName: req.user?.name || 'Admin',
      });
    }

    if (nextCost !== cur.cost_price) {
      logInventoryChange(db, {
        action: 'Cost Changed',
        productId: cur.id,
        productName: nextName,
        previousValue: `PKR ${Number(cur.cost_price).toLocaleString()}`,
        newValue: `PKR ${nextCost.toLocaleString()}`,
        reason: 'Cost price updated',
        actorName: req.user?.name || 'Admin',
      });
    }

    return db.prepare('SELECT * FROM products WHERE id = ?').get(cur.id);
  });

  const serialMap = getProductSerialsMap(db, [cur.id]);
  const cipherMap = getCipherMap(db);
  res.json(formatProduct(updated, serialMap.get(cur.id) || [], cipherMap));
});

// Soft-delete product
productsRouter.delete('/:id', requireAuth, requirePermission('products', 'delete'), (req, res) => {
  const db = getDb();
  const cur = db.prepare('SELECT id, name FROM products WHERE id = ? AND archived_at IS NULL').get(String(req.params.id)) as any;
  if (!cur) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }
  db.prepare(`UPDATE products SET archived_at = datetime('now') WHERE id = ?`).run(cur.id);
  res.json({ ok: true });
});

// Bulk import products from parsed Excel/CSV rows (auto-creates missing Brands & Categories, 0 stock default)
productsRouter.post('/bulk-import', requireAuth, requirePermission('products', 'add'), (req, res) => {
  const rows: any[] = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (rows.length === 0) {
    res.status(400).json({ error: 'No rows provided for import' });
    return;
  }
  const db = getDb();
  let imported = 0;
  let createdBrands = 0;
  let createdCategories = 0;

  withTransaction(db, () => {
    for (const r of rows) {
      const name = String(r.name || r['Product Name'] || r['ITEM NAME'] || r.title || '').trim();
      if (!name) continue;
      const brand = String(r.brand || r.Brand || r.Company || 'NON BRANDED PRODUCT').trim() || 'NON BRANDED PRODUCT';
      const category = String(r.category || r.Category || 'Accessories').trim() || 'Accessories';
      const costPrice = Number(r.costPrice ?? r['Cost Price'] ?? r.cost ?? 0) || 0;
      const price = Number(r.price ?? r['Selling Price'] ?? r['Retail Price'] ?? 0) || 0;
      const stock = Number(r.stock ?? r.Stock ?? 0) || 0;
      const barcode = String(r.barcode ?? r.Barcode ?? '').trim();

      const normB = normalizeName(brand);
      if (!db.prepare('SELECT id FROM brands WHERE normalized_name = ?').get(normB)) {
        db.prepare('INSERT INTO brands (id, name, normalized_name) VALUES (?, ?, ?)').run(
          `brand-${crypto.randomUUID().slice(0, 8)}`,
          brand,
          normB
        );
        createdBrands++;
      }
      const normC = normalizeName(category);
      if (!db.prepare('SELECT id FROM categories WHERE normalized_name = ?').get(normC)) {
        db.prepare('INSERT INTO categories (id, name, normalized_name) VALUES (?, ?, ?)').run(
          `cat-${crypto.randomUUID().slice(0, 8)}`,
          category,
          normC
        );
        createdCategories++;
      }

      const id = `prod-${Date.now()}-${crypto.randomUUID().slice(0, 5)}`;
      db.prepare(`
        INSERT INTO products (
          id, name, sku, barcode, has_serial_tracking, is_non_barcode, brand, category,
          cost_price, price, cost_code, stock, description, created_at
        ) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        name,
        `SKU-${Math.floor(100000 + Math.random() * 900000)}`,
        barcode,
        barcode ? 0 : 1,
        brand,
        category,
        costPrice,
        price,
        String(r.costCode || '').trim().toUpperCase(),
        stock,
        String(r.description || ''),
        new Date().toISOString().slice(0, 10)
      );
      imported++;
    }
  });

  res.status(201).json({ ok: true, imported, createdBrands, createdCategories });
});

// Brands CRUD (with linked product counts + case-insensitive duplicate prevention)
productsRouter.get('/meta/brands', requireAuth, (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT b.id, b.name, b.created_at as createdAt,
              (SELECT COUNT(*) FROM products p WHERE p.archived_at IS NULL AND p.brand = b.name) as productCount
       FROM brands b
       ORDER BY productCount DESC, b.name COLLATE NOCASE ASC`
    )
    .all();
  res.json(rows);
});

productsRouter.post('/meta/brands', requireAuth, requirePermission('products', 'add'), (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Brand name is required' });
    return;
  }
  const db = getDb();
  const norm = normalizeName(name);
  const dup = db.prepare('SELECT id, name FROM brands WHERE normalized_name = ?').get(norm) as any;
  if (dup) {
    res.status(409).json({ error: `Brand "${dup.name}" already exists` });
    return;
  }
  const id = `brand-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare('INSERT INTO brands (id, name, normalized_name) VALUES (?, ?, ?)').run(id, name, norm);
  res.status(201).json({ id, name, productCount: 0 });
});

productsRouter.put('/meta/brands/:id', requireAuth, requirePermission('products', 'edit'), (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Brand name is required' });
    return;
  }
  const db = getDb();
  const cur = db.prepare('SELECT name FROM brands WHERE id = ?').get(String(req.params.id)) as any;
  if (!cur) {
    res.status(404).json({ error: 'Brand not found' });
    return;
  }
  withTransaction(db, () => {
    db.prepare('UPDATE brands SET name = ?, normalized_name = ? WHERE id = ?').run(name, normalizeName(name), String(req.params.id));
    db.prepare('UPDATE products SET brand = ? WHERE brand = ?').run(name, cur.name);
  });
  res.json({ ok: true });
});

productsRouter.delete('/meta/brands/:id', requireAuth, requirePermission('products', 'delete'), (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM brands WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});

// Categories CRUD (with linked product counts + case-insensitive duplicate prevention)
productsRouter.get('/meta/categories', requireAuth, (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.id, c.name, c.created_at as createdAt,
              (SELECT COUNT(*) FROM products p WHERE p.archived_at IS NULL AND p.category = c.name) as productCount
       FROM categories c
       ORDER BY productCount DESC, c.name COLLATE NOCASE ASC`
    )
    .all();
  res.json(rows);
});

productsRouter.post('/meta/categories', requireAuth, requirePermission('products', 'add'), (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Category name is required' });
    return;
  }
  const db = getDb();
  const norm = normalizeName(name);
  const dup = db.prepare('SELECT id, name FROM categories WHERE normalized_name = ?').get(norm) as any;
  if (dup) {
    res.status(409).json({ error: `Category "${dup.name}" already exists` });
    return;
  }
  const id = `cat-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare('INSERT INTO categories (id, name, normalized_name) VALUES (?, ?, ?)').run(id, name, norm);
  res.status(201).json({ id, name, productCount: 0 });
});

productsRouter.put('/meta/categories/:id', requireAuth, requirePermission('products', 'edit'), (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Category name is required' });
    return;
  }
  const db = getDb();
  const cur = db.prepare('SELECT name FROM categories WHERE id = ?').get(String(req.params.id)) as any;
  if (!cur) {
    res.status(404).json({ error: 'Category not found' });
    return;
  }
  withTransaction(db, () => {
    db.prepare('UPDATE categories SET name = ?, normalized_name = ? WHERE id = ?').run(name, normalizeName(name), String(req.params.id));
    db.prepare('UPDATE products SET category = ? WHERE category = ?').run(name, cur.name);
  });
  res.json({ ok: true });
});

productsRouter.delete('/meta/categories/:id', requireAuth, requirePermission('products', 'delete'), (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM categories WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});
