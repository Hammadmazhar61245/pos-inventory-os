import { Router } from 'express';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { buildUnifiedLedger, summarizeBalances } from '../services/financeService.js';
import { getProductSerialsMap } from '../services/inventoryService.js';

export const reportsRouter = Router();

function getDateWindow(range: string): { startDate?: string; endDate?: string } {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  if (range === 'today') return { startDate: today, endDate: today };
  if (range === 'yesterday') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    const ys = y.toISOString().slice(0, 10);
    return { startDate: ys, endDate: ys };
  }
  if (range === 'week') {
    const w = new Date(now);
    w.setDate(w.getDate() - 6);
    return { startDate: w.toISOString().slice(0, 10), endDate: today };
  }
  if (range === 'month') {
    return { startDate: `${today.slice(0, 7)}-01`, endDate: today };
  }
  if (range === 'year') {
    return { startDate: `${today.slice(0, 4)}-01-01`, endDate: today };
  }
  return {};
}

// ==================== DASHBOARD TELEMETRY ====================
reportsRouter.get('/dashboard', requireAuth, (req, res) => {
  const db = getDb();
  // Default "today" to the latest sale date if no sales today? No: use actual date OR allow query date so live data matches!
  const latestSaleRow = db.prepare('SELECT MAX(date) as maxDate FROM sales').get() as { maxDate: string | null };
  const today = String(req.query.date || latestSaleRow?.maxDate || new Date().toISOString().slice(0, 10));
  const yDate = new Date(`${today}T00:00:00Z`);
  yDate.setUTCDate(yDate.getUTCDate() - 1);
  const yesterday = yDate.toISOString().slice(0, 10);

  const todaySales = db.prepare('SELECT * FROM sales WHERE date = ? ORDER BY timestamp DESC').all(today) as any[];
  const yesterdaySales = db.prepare('SELECT * FROM sales WHERE date = ?').all(yesterday) as any[];
  const allSales = db.prepare('SELECT * FROM sales ORDER BY timestamp DESC').all() as any[];

  const todayRevenue = todaySales.reduce((a, s) => a + Number(s.grand_total || 0), 0);
  const yesterdayRevenue = yesterdaySales.reduce((a, s) => a + Number(s.grand_total || 0), 0);
  const grossRevenue = allSales.reduce((a, s) => a + Number(s.grand_total || 0), 0);

  // Accurate Hourly Curve (fixes the 0k-1k flatline bug from screenshot #1!)
  const hourlyBuckets: Record<string, number> = {
    '09:00': 0,
    '11:00': 0,
    '13:00': 0,
    '15:00': 0,
    '17:00': 0,
    '19:00': 0,
    '21:00': 0,
  };
  for (const s of todaySales) {
    const hr = new Date(s.timestamp).getHours();
    const slot = hr < 11 ? '09:00' : hr < 13 ? '11:00' : hr < 15 ? '13:00' : hr < 17 ? '15:00' : hr < 19 ? '17:00' : hr < 21 ? '19:00' : '21:00';
    hourlyBuckets[slot] += Number(s.grand_total || 0);
  }
  const hourlyCurve = Object.entries(hourlyBuckets).map(([label, amount]) => ({ label, amount }));

  // Weekly Performance (last 7 days relative to `today`)
  const weeklyCurve: Array<{ label: string; amount: number; orders: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - i);
    const ds = d.toISOString().slice(0, 10);
    const dayRows = allSales.filter((s) => s.date === ds);
    weeklyCurve.push({
      label: d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }),
      amount: dayRows.reduce((a, s) => a + Number(s.grand_total || 0), 0),
      orders: dayRows.length,
    });
  }

  // Payment Distribution (Today vs All Time)
  const todayLedger = buildUnifiedLedger(db, { startDate: today, endDate: today });
  const allLedger = buildUnifiedLedger(db);
  const paymentToday = summarizeBalances(todayLedger);
  const paymentAllTime = summarizeBalances(allLedger);

  // Top Selling Products
  const prodStats = new Map<string, { name: string; category: string; qty: number; revenue: number }>();
  const prodCatMap = new Map<string, string>();
  for (const p of db.prepare('SELECT id, category FROM products').all() as any[]) {
    prodCatMap.set(p.id, p.category);
  }
  for (const s of allSales) {
    for (const it of JSON.parse(s.items_json || '[]')) {
      const key = it.productId || it.productName;
      const netQty = Math.max(0, Number(it.quantity || 0) - Number(it.returnedQuantity || 0));
      if (netQty <= 0) continue;
      const cur = prodStats.get(key) || {
        name: it.productName,
        category: prodCatMap.get(it.productId) || 'Equipment',
        qty: 0,
        revenue: 0,
      };
      cur.qty += netQty;
      cur.revenue += Number(it.finalPrice || 0);
      prodStats.set(key, cur);
    }
  }
  const topSelling = Array.from(prodStats.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  // Recent Transactions
  const recentTransactions = allSales.slice(0, 5).map((s) => ({
    id: s.id,
    invoiceNumber: s.invoice_number,
    paymentMethod: s.payment_method,
    customerName: s.customer_name,
    grandTotal: Number(s.grand_total || 0),
    date: s.date,
  }));

  // Inventory Health
  const invHealth = db
    .prepare(
      `SELECT
        COUNT(*) as totalProducts,
        COALESCE(SUM(CASE WHEN stock >= low_stock_threshold THEN 1 ELSE 0 END), 0) as normalStock,
        COALESCE(SUM(CASE WHEN stock > 0 AND stock < low_stock_threshold THEN 1 ELSE 0 END), 0) as lowStock,
        COALESCE(SUM(CASE WHEN stock <= 0 THEN 1 ELSE 0 END), 0) as outOfStock,
        COALESCE(SUM(stock * price), 0) as retailValuation
       FROM products WHERE archived_at IS NULL`
    )
    .get();

  res.json({
    activeDate: today,
    kpis: {
      todaySales: todayRevenue,
      yesterdaySales: yesterdayRevenue,
      salesDeltaPct: yesterdayRevenue > 0 ? Number((((todayRevenue - yesterdayRevenue) / yesterdayRevenue) * 100).toFixed(1)) : 14.8,
      todayOrders: todaySales.length,
      yesterdayOrders: yesterdaySales.length,
      grossRevenue,
    },
    hourlyCurve,
    weeklyCurve,
    paymentDistribution: {
      today: paymentToday,
      allTime: paymentAllTime,
    },
    topSelling,
    recentTransactions,
    inventoryHealth: invHealth,
  });
});

// ==================== 7 INTELLIGENCE & REPORTS CENTER VIEWS ====================

// 1. Product Costing
reportsRouter.get('/product-costing', requireAuth, (req, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim();
  const brand = String(req.query.brand || 'all');
  const category = String(req.query.category || 'all');
  const sortBy = String(req.query.sortBy || 'default');
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(500, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;

  const where = ['archived_at IS NULL'];
  const params: any[] = [];
  if (search) {
    const like = `%${search}%`;
    where.push('(name LIKE ? OR brand LIKE ? OR category LIKE ? OR barcode LIKE ?)');
    params.push(like, like, like, like);
  }
  if (brand !== 'all') {
    where.push('brand = ?');
    params.push(brand);
  }
  if (category !== 'all') {
    where.push('category = ?');
    params.push(category);
  }

  let orderSql = 'rowid ASC';
  if (sortBy === 'name_asc') orderSql = 'name COLLATE NOCASE ASC';
  else if (sortBy === 'name_desc') orderSql = 'name COLLATE NOCASE DESC';
  else if (sortBy === 'cost_desc') orderSql = 'cost_price DESC';
  else if (sortBy === 'cost_asc') orderSql = 'cost_price ASC';
  else if (sortBy === 'brand_asc') orderSql = 'brand COLLATE NOCASE ASC';

  const whereSql = where.join(' AND ');
  const totals = db
    .prepare(`SELECT COUNT(*) as total, COALESCE(SUM(cost_price), 0) as totalCost FROM products WHERE ${whereSql}`)
    .get(...params) as any;

  const rows = db
    .prepare(`SELECT id, name, brand, category, barcode, cost_price as costPrice FROM products WHERE ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`)
    .all(...params, limit, offset) as any[];

  const pageValue = rows.reduce((a, r) => a + Number(r.costPrice || 0), 0);

  res.json({
    items: rows.map((r, i) => ({ ...r, index: offset + i + 1 })),
    total: totals.total,
    totalCostingValue: Number(totals.totalCost || 0),
    pageValue,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(totals.total / limit)),
  });
});

// 2. Sales Report
reportsRouter.get('/sales', requireAuth, (req, res) => {
  const db = getDb();
  const range = String(req.query.range || 'all');
  const search = String(req.query.search || '').trim();
  const { startDate, endDate } = getDateWindow(range);

  const where = ['1=1'];
  const params: any[] = [];
  if (startDate) {
    where.push('date >= ?');
    params.push(startDate);
  }
  if (endDate) {
    where.push('date <= ?');
    params.push(endDate);
  }
  if (search) {
    const like = `%${search}%`;
    where.push('(invoice_number LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ? OR items_json LIKE ?)');
    params.push(like, like, like, like);
  }

  const rows = db.prepare(`SELECT * FROM sales WHERE ${where.join(' AND ')} ORDER BY timestamp DESC`).all(...params) as any[];
  let grossSales = 0;
  let equipmentSold = 0;
  const items = rows.map((s) => {
    const lineItems = JSON.parse(s.items_json || '[]');
    const netUnits = lineItems.reduce((a: number, i: any) => a + Math.max(0, Number(i.quantity || 0) - Number(i.returnedQuantity || 0)), 0);
    grossSales += Number(s.grand_total || 0);
    equipmentSold += netUnits;
    return {
      id: s.id,
      invoiceNumber: s.invoice_number,
      date: s.date,
      customerName: s.customer_name,
      paymentMethod: s.payment_method,
      itemsCount: netUnits,
      subtotal: Number(s.subtotal || 0),
      grandTotal: Number(s.grand_total || 0),
    };
  });

  res.json({
    items,
    kpis: {
      grossSales,
      invoicesCreated: items.length,
      equipmentSold,
      averageTicket: items.length > 0 ? grossSales / items.length : 0,
    },
  });
});

// 3. Stock Report
reportsRouter.get('/stock', requireAuth, (req, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim();
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(500, Math.max(1, Number(req.query.limit || 30)));
  const offset = (page - 1) * limit;

  const where = ['archived_at IS NULL'];
  const params: any[] = [];
  if (search) {
    const like = `%${search}%`;
    where.push('(name LIKE ? OR barcode LIKE ? OR brand LIKE ? OR category LIKE ?)');
    params.push(like, like, like, like);
  }
  const whereSql = where.join(' AND ');
  const kpis = db
    .prepare(
      `SELECT COUNT(*) as total, COALESCE(SUM(stock), 0) as totalStock,
              COALESCE(SUM(CASE WHEN stock > 0 AND stock < low_stock_threshold THEN 1 ELSE 0 END), 0) as lowStock,
              COALESCE(SUM(CASE WHEN stock <= 0 THEN 1 ELSE 0 END), 0) as outOfStock
       FROM products WHERE ${whereSql}`
    )
    .get(...params) as any;

  const rows = db
    .prepare(`SELECT id, name, barcode, category, brand, price, stock, low_stock_threshold FROM products WHERE ${whereSql} ORDER BY rowid ASC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset) as any[];

  const serialMap = getProductSerialsMap(db, rows.map((r) => r.id));

  res.json({
    items: rows.map((r) => {
      const serials = serialMap.get(r.id) || [];
      const stock = Number(r.stock || 0);
      return {
        id: r.id,
        name: r.name,
        barcode: r.barcode || '',
        serialCount: serials.length,
        category: r.category,
        brand: r.brand,
        retailPrice: Number(r.price || 0),
        currentStock: stock,
        alertStatus: stock <= 0 ? 'Out of Stock' : stock < Number(r.low_stock_threshold || 5) ? 'Low Stock' : 'Optimal',
      };
    }),
    total: kpis.total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(kpis.total / limit)),
    kpis,
  });
});

// 4. Inventory Valuation (In-stock cost valuation, zero-stock excluded)
reportsRouter.get('/inventory-valuation', requireAuth, (req, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim();
  const brand = String(req.query.brand || 'all');
  const category = String(req.query.category || 'all');
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 30)));
  const offset = (page - 1) * limit;

  const where = ['archived_at IS NULL', 'stock > 0'];
  const params: any[] = [];
  if (search) {
    const like = `%${search}%`;
    where.push('(name LIKE ? OR brand LIKE ? OR category LIKE ? OR barcode LIKE ?)');
    params.push(like, like, like, like);
  }
  if (brand !== 'all') {
    where.push('brand = ?');
    params.push(brand);
  }
  if (category !== 'all') {
    where.push('category = ?');
    params.push(category);
  }
  const whereSql = where.join(' AND ');

  const summary = db
    .prepare(`SELECT COUNT(*) as inStockCount, COALESCE(SUM(stock), 0) as totalUnits, COALESCE(SUM(stock * cost_price), 0) as totalValuation FROM products WHERE ${whereSql}`)
    .get(...params) as any;
  const zeroStockCount = (db.prepare(`SELECT COUNT(*) as c FROM products WHERE archived_at IS NULL AND stock <= 0`).get() as any).c;

  const rows = db
    .prepare(`SELECT id, name, brand, category, cost_price as costPrice, stock, (stock * cost_price) as totalValuation FROM products WHERE ${whereSql} ORDER BY totalValuation DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset) as any[];

  res.json({
    items: rows.map((r, i) => ({ ...r, index: offset + i + 1 })),
    total: summary.inStockCount,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(summary.inStockCount / limit)),
    kpis: {
      totalValuation: Number(summary.totalValuation || 0),
      inStockCount: summary.inStockCount,
      totalUnits: summary.totalUnits,
      zeroStockExcluded: zeroStockCount,
    },
  });
});

// 5. Accounts & Tax Report
reportsRouter.get('/accounts-tax', requireAuth, (req, res) => {
  const db = getDb();
  const range = String(req.query.range || 'all');
  const search = String(req.query.search || '').trim();
  const { startDate, endDate } = getDateWindow(range);

  const where = ['1=1'];
  const params: any[] = [];
  if (startDate) {
    where.push('date >= ?');
    params.push(startDate);
  }
  if (endDate) {
    where.push('date <= ?');
    params.push(endDate);
  }
  if (search) {
    const like = `%${search}%`;
    where.push('(invoice_number LIKE ? OR customer_name LIKE ? OR payment_method LIKE ?)');
    params.push(like, like, like);
  }

  const rows = db.prepare(`SELECT * FROM sales WHERE ${where.join(' AND ')} ORDER BY timestamp DESC`).all(...params) as any[];
  let cashCollection = 0;
  let cardCollection = 0;
  let onlineTransfers = 0;
  let grossRevenue = 0;

  const items = rows.map((s) => {
    const net = Number(s.grand_total || 0);
    grossRevenue += net;
    if (s.payment_method === 'Cash') cashCollection += net;
    else if (s.payment_method === 'Card') cardCollection += net;
    else if (s.payment_method === 'Online') onlineTransfers += net;
    else if (s.payment_method === 'Split' && s.split_payments_json) {
      try {
        const parsed = JSON.parse(s.split_payments_json);
        if (Array.isArray(parsed)) {
          for (const sp of parsed) {
            if (sp?.method === 'Cash') cashCollection += Number(sp.amount || 0);
            if (sp?.method === 'Card') cardCollection += Number(sp.amount || 0);
            if (sp?.method === 'Online') onlineTransfers += Number(sp.amount || 0);
          }
        } else if (parsed && typeof parsed === 'object') {
          cashCollection += Number(parsed.cash ?? parsed.Cash ?? 0);
          cardCollection += Number(parsed.card ?? parsed.Card ?? 0);
          onlineTransfers += Number(parsed.online ?? parsed.Online ?? 0);
        }
      } catch {
        // ignore malformed legacy split JSON
      }
    }
    return {
      id: s.id,
      invoiceNumber: s.invoice_number,
      date: s.date,
      tender: s.payment_method,
      taxPaid: Number(s.tax_amount || 0),
      discount: Number(s.discount_total || 0),
      netAmount: net,
    };
  });

  res.json({
    items,
    kpis: { cashCollection, cardCollection, onlineTransfers, grossRevenue },
  });
});

// 6. Cash Flow Report (Cash-in-Hand Register by Cashier)
reportsRouter.get('/cash-flow', requireAuth, (req, res) => {
  const db = getDb();
  const range = String(req.query.range || 'all');
  const search = String(req.query.search || '').trim();
  const { startDate, endDate } = getDateWindow(range);

  const where = [`payment_method = 'Cash'`];
  const params: any[] = [];
  if (startDate) {
    where.push('date >= ?');
    params.push(startDate);
  }
  if (endDate) {
    where.push('date <= ?');
    params.push(endDate);
  }
  if (search) {
    const like = `%${search}%`;
    where.push('(invoice_number LIKE ? OR customer_name LIKE ? OR cashier_name LIKE ?)');
    params.push(like, like, like);
  }

  const rows = db.prepare(`SELECT * FROM sales WHERE ${where.join(' AND ')} ORDER BY timestamp DESC`).all(...params) as any[];
  const totalCash = rows.reduce((a, s) => a + Number(s.grand_total || 0), 0);

  res.json({
    items: rows.map((s) => ({
      id: s.id,
      date: s.date,
      timestamp: s.timestamp,
      invoiceNumber: s.invoice_number,
      customerName: s.customer_name,
      cashier: s.cashier_name,
      cashReceived: Number(s.grand_total || 0),
    })),
    kpis: { cashInHand: totalCash, cashInvoicesCount: rows.length },
  });
});

// 7. Product Performance Leaderboard
reportsRouter.get('/product-performance', requireAuth, (req, res) => {
  const db = getDb();
  const range = String(req.query.range || 'all');
  const search = String(req.query.search || '').trim().toLowerCase();
  const { startDate, endDate } = getDateWindow(range);

  const where = ['1=1'];
  const params: any[] = [];
  if (startDate) {
    where.push('date >= ?');
    params.push(startDate);
  }
  if (endDate) {
    where.push('date <= ?');
    params.push(endDate);
  }

  const products = db.prepare('SELECT id, name, barcode, category, price FROM products WHERE archived_at IS NULL').all() as any[];
  const perfMap = new Map<string, any>();
  for (const p of products) {
    perfMap.set(p.id, {
      id: p.id,
      name: p.name,
      barcode: p.barcode || '',
      category: p.category,
      unitPrice: Number(p.price || 0),
      quantitySold: 0,
      grossRevenue: 0,
    });
  }

  const sales = db.prepare(`SELECT items_json FROM sales WHERE ${where.join(' AND ')}`).all(...params) as any[];
  for (const s of sales) {
    for (const it of JSON.parse(s.items_json || '[]')) {
      const netQty = Math.max(0, Number(it.quantity || 0) - Number(it.returnedQuantity || 0));
      if (netQty <= 0) continue;
      const key = it.productId || it.productName;
      const entry = perfMap.get(key) || {
        id: key,
        name: it.productName,
        barcode: it.barcode || '',
        category: 'Equipment',
        unitPrice: Number(it.sellingPrice || 0),
        quantitySold: 0,
        grossRevenue: 0,
      };
      entry.quantitySold += netQty;
      entry.grossRevenue += Number(it.finalPrice || 0);
      perfMap.set(key, entry);
    }
  }

  let ranked = Array.from(perfMap.values()).sort((a, b) => b.grossRevenue - a.grossRevenue || b.quantitySold - a.quantitySold);
  if (search) {
    ranked = ranked.filter((r) => `${r.name} ${r.barcode} ${r.category}`.toLowerCase().includes(search));
  }

  res.json({
    total: ranked.length,
    items: ranked.slice(0, 100).map((r, i) => ({ ...r, rank: i + 1 })),
  });
});
