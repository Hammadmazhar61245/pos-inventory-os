import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download, ScanBarcode, Award } from 'lucide-react';
import { api, exportTablePDF, formatPKR } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

const REPORT_TABS = [
  { key: 'costing', label: 'Product Costing', to: '/reports/costing' },
  { key: 'sales', label: 'Sales Report', to: '/reports/sales' },
  { key: 'stock', label: 'Stock Report', to: '/reports/stock' },
  { key: 'valuation', label: 'Inventory Valuation', to: '/reports/valuation' },
  { key: 'accounts-tax', label: 'Accounts & Tax', to: '/reports/accounts-tax' },
  { key: 'cash-flow', label: 'Cash Flow Report', to: '/reports/cash-flow' },
  { key: 'performance', label: 'Product Performance', to: '/reports/performance' },
];

export function ReportsCenterPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { settings } = useAppStore();
  const currency = settings?.currency || 'PKR';

  const tab =
    REPORT_TABS.find((t) => location.pathname === t.to)?.key || 'costing';

  const [range, setRange] = useState('all');
  const [search, setSearch] = useState('');
  const [brand, setBrand] = useState('all');
  const [category, setCategory] = useState('all');
  const [sortBy, setSortBy] = useState('default');
  const [page, setPage] = useState(1);

  const { data: brands = [] } = useQuery({ queryKey: ['brands'], queryFn: () => api('/api/products/meta/brands') });
  const { data: categories = [] } = useQuery({ queryKey: ['categories'], queryFn: () => api('/api/products/meta/categories') });

  const { data: costing } = useQuery({
    queryKey: ['rep-costing', search, brand, category, sortBy, page],
    queryFn: () => api(`/api/reports/product-costing?search=${encodeURIComponent(search)}&brand=${encodeURIComponent(brand)}&category=${encodeURIComponent(category)}&sortBy=${sortBy}&page=${page}&limit=20`),
    enabled: tab === 'costing',
  });

  const { data: salesRep } = useQuery({
    queryKey: ['rep-sales', range, search],
    queryFn: () => api(`/api/reports/sales?range=${range}&search=${encodeURIComponent(search)}`),
    enabled: tab === 'sales',
  });

  const { data: stockRep } = useQuery({
    queryKey: ['rep-stock', search, page],
    queryFn: () => api(`/api/reports/stock?search=${encodeURIComponent(search)}&page=${page}&limit=30`),
    enabled: tab === 'stock',
  });

  const { data: valRep } = useQuery({
    queryKey: ['rep-val', search, brand, category, page],
    queryFn: () => api(`/api/reports/inventory-valuation?search=${encodeURIComponent(search)}&brand=${encodeURIComponent(brand)}&category=${encodeURIComponent(category)}&page=${page}&limit=30`),
    enabled: tab === 'valuation',
  });

  const { data: taxRep } = useQuery({
    queryKey: ['rep-tax', range, search],
    queryFn: () => api(`/api/reports/accounts-tax?range=${range}&search=${encodeURIComponent(search)}`),
    enabled: tab === 'accounts-tax',
  });

  const { data: cashRep } = useQuery({
    queryKey: ['rep-cash', range, search],
    queryFn: () => api(`/api/reports/cash-flow?range=${range}&search=${encodeURIComponent(search)}`),
    enabled: tab === 'cash-flow',
  });

  const { data: perfRep } = useQuery({
    queryKey: ['rep-perf', range, search],
    queryFn: () => api(`/api/reports/product-performance?range=${range}&search=${encodeURIComponent(search)}`),
    enabled: tab === 'performance',
  });

  const handleDownloadPDF = () => {
    if (tab === 'costing' && costing) {
      exportTablePDF({
        title: 'Product Costing Audit Report',
        shopName: settings?.shopName,
        columns: ['#', 'Item Name', 'Company', 'Category', 'Cost Price'],
        rows: costing.items.map((r: any) => [r.index, r.name, r.brand, r.category, formatPKR(r.costPrice, currency)]),
        filename: 'product-costing-report.pdf',
        summaryLine: `TOTAL VALUE (${costing.total} PRODUCTS): ${formatPKR(costing.totalCostingValue, currency)}`,
      });
    } else if (tab === 'sales' && salesRep) {
      exportTablePDF({
        title: 'Sales Report',
        shopName: settings?.shopName,
        columns: ['Invoice #', 'Date', 'Customer', 'Payment', 'Items', 'Grand Total'],
        rows: salesRep.items.slice(0, 120).map((r: any) => [r.invoiceNumber, r.date, r.customerName, r.paymentMethod, r.itemsCount, formatPKR(r.grandTotal, currency)]),
        filename: 'sales-report.pdf',
        summaryLine: `Gross Sales: ${formatPKR(salesRep.kpis.grossSales, currency)}`,
      });
    } else if (tab === 'valuation' && valRep) {
      exportTablePDF({
        title: 'Inventory Valuation Report (Cost)',
        shopName: settings?.shopName,
        columns: ['#', 'Equipment', 'Brand', 'Cost', 'In Stock', 'Valuation'],
        rows: valRep.items.map((r: any) => [r.index, r.name, r.brand, formatPKR(r.costPrice, currency), r.stock, formatPKR(r.totalValuation, currency)]),
        filename: 'inventory-valuation.pdf',
        summaryLine: `Available Stock Cost Valuation: ${formatPKR(valRep.kpis.totalValuation, currency)}`,
      });
    } else if (tab === 'performance' && perfRep) {
      exportTablePDF({
        title: 'Product Performance Leaderboard',
        shopName: settings?.shopName,
        columns: ['Rank', 'Product Name', 'Category', 'Unit Price', 'Qty Sold', 'Gross Revenue'],
        rows: perfRep.items.map((r: any) => [`#${r.rank}`, r.name, r.category, formatPKR(r.unitPrice, currency), r.quantitySold, formatPKR(r.grossRevenue, currency)]),
        filename: 'product-performance.pdf',
      });
    } else if (tab === 'cash-flow' && cashRep) {
      exportTablePDF({
        title: 'Cash Flow Register Report',
        shopName: settings?.shopName,
        columns: ['Date', 'Invoice', 'Customer', 'Cashier', 'Cash Received'],
        rows: cashRep.items.slice(0, 120).map((r: any) => [r.date, r.invoiceNumber, r.customerName, r.cashier, formatPKR(r.cashReceived, currency)]),
        filename: 'cash-flow-report.pdf',
      });
    } else if (tab === 'accounts-tax' && taxRep) {
      exportTablePDF({
        title: 'Accounts & Tax Report',
        shopName: settings?.shopName,
        columns: ['Invoice #', 'Date', 'Tender', 'Tax Paid', 'Discount', 'Net Amount'],
        rows: taxRep.items.slice(0, 120).map((r: any) => [r.invoiceNumber, r.date, r.tender, formatPKR(r.taxPaid, currency), formatPKR(r.discount, currency), formatPKR(r.netAmount, currency)]),
        filename: 'accounts-tax-report.pdf',
      });
    } else if (tab === 'stock' && stockRep) {
      exportTablePDF({
        title: 'Stock Report',
        shopName: settings?.shopName,
        columns: ['Equipment', 'Barcode', 'Category', 'Retail Price', 'Stock', 'Alert'],
        rows: stockRep.items.map((r: any) => [r.name, r.barcode || '-', r.category, formatPKR(r.retailPrice, currency), r.currentStock, r.alertStatus]),
        filename: 'stock-report.pdf',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Intelligence &amp; Reports Center</h1>
          <p className="text-sm text-slate-500 mt-0.5">Comprehensive business reports with instant PDF download and audit capabilities</p>
        </div>
        <div className="flex items-center gap-2.5">
          {['sales', 'accounts-tax', 'cash-flow', 'performance'].includes(tab) && (
            <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200 text-xs font-bold">
              {['today', 'week', 'month', 'year', 'all'].map((r) => (
                <button key={r} onClick={() => setRange(r)} className={`px-3 py-1.5 rounded-lg capitalize cursor-pointer ${range === r ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>
                  {r}
                </button>
              ))}
            </div>
          )}
          <button onClick={handleDownloadPDF} className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Download className="w-4 h-4" /> Download PDF Report
          </button>
        </div>
      </div>

      {/* 7 Report Pills */}
      <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-xs">
        {REPORT_TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => {
              setPage(1);
              navigate(t.to);
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              tab === t.key ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. PRODUCT COSTING (Screenshots #45-#46) */}
      {tab === 'costing' && costing && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border p-5"><div className="text-[10px] font-bold uppercase text-slate-400">Total Products Listed</div><div className="text-2xl font-extrabold mt-1">{costing.total} items</div></div>
            <div className="bg-white rounded-2xl border p-5"><div className="text-[10px] font-bold uppercase text-slate-400">Active Filters</div><div className="text-sm font-bold text-slate-800 mt-2">Company: {brand} · Category: {category}</div></div>
            <div className="bg-indigo-50/70 rounded-2xl border border-indigo-200 p-5"><div className="text-[10px] font-bold uppercase text-indigo-600">Total Value (Costing)</div><div className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">{formatPKR(costing.totalCostingValue, currency)}</div></div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap gap-2">
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search item name, company, category, or scan barcode..." className="flex-1 min-w-[220px] px-3 py-2 text-xs border rounded-xl" />
              <select value={brand} onChange={(e) => { setBrand(e.target.value); setPage(1); }} className="px-3 py-2 text-xs border rounded-xl bg-white max-w-[180px]"><option value="all">All Companies</option>{brands.map((b: any) => <option key={b.id} value={b.name}>{b.name}</option>)}</select>
              <select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} className="px-3 py-2 text-xs border rounded-xl bg-white max-w-[180px]"><option value="all">All Categories</option>{categories.map((c: any) => <option key={c.id} value={c.name}>{c.name}</option>)}</select>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="px-3 py-2 text-xs border rounded-xl bg-white">
                <option value="default">Sort: Default</option>
                <option value="cost_desc">Cost: High to Low</option>
                <option value="cost_asc">Cost: Low to High</option>
                <option value="name_asc">Name: A–Z</option>
              </select>
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr><th className="px-4 py-3 text-left">#</th><th className="px-4 py-3 text-left">Item Name</th><th className="px-4 py-3 text-left">Company</th><th className="px-4 py-3 text-left">Category</th><th className="px-4 py-3 text-right">Cost Price</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {costing.items.map((r: any) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 text-slate-400">{r.index}</td>
                    <td className="px-4 py-2.5 font-bold text-slate-900">{r.name}</td>
                    <td className="px-4 py-2.5"><span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">{r.brand}</span></td>
                    <td className="px-4 py-2.5 text-slate-600">{r.category}</td>
                    <td className="px-4 py-2.5 text-right font-extrabold tabular-nums">{formatPKR(r.costPrice, currency)}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-bold"><td colSpan={4} className="px-4 py-3 text-right">PAGE {costing.page} VALUE ({costing.items.length} ITEMS ON THIS PAGE)</td><td className="px-4 py-3 text-right tabular-nums">{formatPKR(costing.pageValue, currency)}</td></tr>
                <tr className="bg-indigo-50 font-extrabold text-indigo-800"><td colSpan={4} className="px-4 py-3">TOTAL VALUE ({costing.total} PRODUCTS)</td><td className="px-4 py-3 text-right tabular-nums">{formatPKR(costing.totalCostingValue, currency)}</td></tr>
              </tbody>
            </table>
            <div className="px-4 py-3 border-t flex items-center justify-between text-xs text-slate-500">
              <span>CONFIDENTIAL &amp; PROPRIETARY — {settings?.shopName}</span>
              <div className="flex items-center gap-2">
                <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 border rounded-lg disabled:opacity-40 cursor-pointer">Prev</button>
                <span className="font-bold">Page {page} of {costing.totalPages}</span>
                <button disabled={page >= costing.totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 border rounded-lg disabled:opacity-40 cursor-pointer">Next</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. SALES REPORT (Screenshot #47) */}
      {tab === 'sales' && salesRep && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border p-5"><div className="text-[10px] font-bold uppercase text-slate-400">Gross Sales</div><div className="text-2xl font-extrabold mt-1 tabular-nums">{formatPKR(salesRep.kpis.grossSales, currency)}</div></div>
            <div className="bg-white rounded-2xl border p-5"><div className="text-[10px] font-bold uppercase text-slate-400">Invoices Created</div><div className="text-2xl font-extrabold mt-1">{salesRep.kpis.invoicesCreated}</div></div>
            <div className="bg-white rounded-2xl border p-5"><div className="text-[10px] font-bold uppercase text-slate-400">Equipment Sold</div><div className="text-2xl font-extrabold mt-1">{salesRep.kpis.equipmentSold} units</div></div>
            <div className="bg-white rounded-2xl border p-5"><div className="text-[10px] font-bold uppercase text-slate-400">Average Ticket</div><div className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">{formatPKR(salesRep.kpis.averageTicket, currency)}</div></div>
          </div>
          <div className="bg-white rounded-2xl border overflow-hidden">
            <div className="p-4 border-b"><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Scan barcode OR search invoice #, customer, item..." className="w-full px-3.5 py-2 text-xs border rounded-xl" /></div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr><th className="px-4 py-3 text-left">Invoice #</th><th className="px-4 py-3 text-left">Date</th><th className="px-4 py-3 text-left">Customer</th><th className="px-4 py-3 text-center">Payment</th><th className="px-4 py-3 text-right">Items</th><th className="px-4 py-3 text-right">Subtotal</th><th className="px-4 py-3 text-right">Grand Total</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {salesRep.items.slice(0, 80).map((r: any) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-bold text-indigo-700">{r.invoiceNumber}</td>
                    <td className="px-4 py-2.5">{r.date}</td>
                    <td className="px-4 py-2.5 font-bold">{r.customerName}</td>
                    <td className="px-4 py-2.5 text-center"><span className="px-2 py-0.5 rounded-full bg-slate-100 font-bold text-[10px]">{r.paymentMethod}</span></td>
                    <td className="px-4 py-2.5 text-right">{r.itemsCount}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatPKR(r.subtotal, currency)}</td>
                    <td className="px-4 py-2.5 text-right font-extrabold tabular-nums">{formatPKR(r.grandTotal, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. STOCK REPORT (Screenshot #48) */}
      {tab === 'stock' && stockRep && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-emerald-50/70 rounded-2xl border border-emerald-200 p-5"><div className="text-[10px] font-bold uppercase text-emerald-700">Total Stock</div><div className="text-2xl font-extrabold text-emerald-800 mt-1">{Number(stockRep.kpis.totalStock).toLocaleString()} units</div></div>
            <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-5"><div className="text-[10px] font-bold uppercase text-amber-700">Low Stock</div><div className="text-2xl font-extrabold text-amber-800 mt-1">{stockRep.kpis.lowStock} items</div></div>
            <div className="bg-rose-50/70 rounded-2xl border border-rose-200 p-5"><div className="text-[10px] font-bold uppercase text-rose-700">Out of Stock</div><div className="text-2xl font-extrabold text-rose-800 mt-1">{stockRep.kpis.outOfStock} items</div></div>
          </div>
          <div className="bg-white rounded-2xl border overflow-hidden">
            <div className="p-4 border-b"><input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Scan barcode OR search equipment name, brand..." className="w-full px-3.5 py-2 text-xs border rounded-xl" /></div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr><th className="px-4 py-3 text-left">Equipment</th><th className="px-4 py-3 text-left">Barcode</th><th className="px-4 py-3 text-left">Category</th><th className="px-4 py-3 text-right">Retail Price</th><th className="px-4 py-3 text-right">Current Stock</th><th className="px-4 py-3 text-center">Alert Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stockRep.items.map((r: any) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-bold text-slate-900">{r.name}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{r.barcode || '—'} {r.serialCount > 1 && <span className="ml-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">{r.serialCount} Barcodes</span>}</td>
                    <td className="px-4 py-2.5 text-slate-600">{r.category}</td>
                    <td className="px-4 py-2.5 text-right font-bold tabular-nums">{formatPKR(r.retailPrice, currency)}</td>
                    <td className="px-4 py-2.5 text-right font-extrabold">{r.currentStock}</td>
                    <td className="px-4 py-2.5 text-center"><span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${r.alertStatus === 'Out of Stock' ? 'bg-rose-50 text-rose-700' : r.alertStatus === 'Low Stock' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>{r.alertStatus}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. INVENTORY VALUATION (Screenshot #49) */}
      {tab === 'valuation' && valRep && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-indigo-200 p-5"><div className="text-[10px] font-bold uppercase text-indigo-500">Available Stock Cost Valuation</div><div className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">{formatPKR(valRep.kpis.totalValuation, currency)}</div><div className="text-[11px] text-slate-500 mt-0.5">Zero-stock items excluded</div></div>
            <div className="bg-white rounded-2xl border p-5"><div className="text-[10px] font-bold uppercase text-slate-400">Available In-Stock Items</div><div className="text-xl font-extrabold mt-1">{valRep.kpis.inStockCount} products ({valRep.kpis.totalUnits} units)</div><div className="text-[11px] text-slate-500 mt-0.5">{valRep.kpis.zeroStockExcluded} zero-stock excluded</div></div>
            <div className="bg-white rounded-2xl border p-5"><div className="text-[10px] font-bold uppercase text-slate-400">Active Filters</div><div className="text-sm font-bold mt-2">Brand: {brand} · Category: {category}</div></div>
          </div>
          <div className="bg-white rounded-2xl border overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr><th className="px-4 py-3 text-left">#</th><th className="px-4 py-3 text-left">Equipment Name</th><th className="px-4 py-3 text-left">Brand</th><th className="px-4 py-3 text-left">Category</th><th className="px-4 py-3 text-right">Cost Price</th><th className="px-4 py-3 text-right">In Stock</th><th className="px-4 py-3 text-right">Total Cost Valuation</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {valRep.items.map((r: any) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 text-slate-400">{r.index}</td>
                    <td className="px-4 py-2.5 font-bold text-slate-900">{r.name}</td>
                    <td className="px-4 py-2.5">{r.brand}</td>
                    <td className="px-4 py-2.5 text-slate-600">{r.category}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatPKR(r.costPrice, currency)}</td>
                    <td className="px-4 py-2.5 text-right font-bold">{r.stock}</td>
                    <td className="px-4 py-2.5 text-right font-extrabold text-indigo-700 tabular-nums">{formatPKR(r.totalValuation, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. ACCOUNTS & TAX (Screenshot #50) */}
      {tab === 'accounts-tax' && taxRep && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-emerald-200 p-5"><div className="text-[10px] font-bold uppercase text-emerald-600">Cash Collection</div><div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">{formatPKR(taxRep.kpis.cashCollection, currency)}</div></div>
            <div className="bg-white rounded-2xl border border-indigo-200 p-5"><div className="text-[10px] font-bold uppercase text-indigo-600">Card POS Collection</div><div className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">{formatPKR(taxRep.kpis.cardCollection, currency)}</div></div>
            <div className="bg-white rounded-2xl border border-amber-200 p-5"><div className="text-[10px] font-bold uppercase text-amber-600">Online Transfers</div><div className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">{formatPKR(taxRep.kpis.onlineTransfers, currency)}</div></div>
            <div className="bg-white rounded-2xl border p-5"><div className="text-[10px] font-bold uppercase text-slate-400">Gross Revenue</div><div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{formatPKR(taxRep.kpis.grossRevenue, currency)}</div></div>
          </div>
          <div className="bg-white rounded-2xl border overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr><th className="px-4 py-3 text-left">Invoice #</th><th className="px-4 py-3 text-left">Date</th><th className="px-4 py-3 text-left">Tender</th><th className="px-4 py-3 text-right">Tax Paid</th><th className="px-4 py-3 text-right">Discount</th><th className="px-4 py-3 text-right">Net Amount</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {taxRep.items.slice(0, 80).map((r: any) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-bold text-indigo-700">{r.invoiceNumber}</td>
                    <td className="px-4 py-2.5">{r.date}</td>
                    <td className="px-4 py-2.5 font-semibold">{r.tender}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatPKR(r.taxPaid, currency)}</td>
                    <td className="px-4 py-2.5 text-right text-emerald-700 font-bold tabular-nums">{r.discount > 0 ? `-${formatPKR(r.discount, currency)}` : '—'}</td>
                    <td className="px-4 py-2.5 text-right font-extrabold tabular-nums">{formatPKR(r.netAmount, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. CASH FLOW REPORT (Screenshot #51) */}
      {tab === 'cash-flow' && cashRep && (
        <div className="space-y-4">
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold uppercase text-emerald-700">Cash in Hand Register</div>
              <div className="text-3xl font-extrabold text-emerald-900 mt-1 tabular-nums">{formatPKR(cashRep.kpis.cashInHand, currency)}</div>
            </div>
            <div className="text-sm font-bold text-emerald-800">{cashRep.kpis.cashInvoicesCount} Cash Invoices</div>
          </div>
          <div className="bg-white rounded-2xl border overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr><th className="px-4 py-3 text-left">Date</th><th className="px-4 py-3 text-left">Invoice</th><th className="px-4 py-3 text-left">Customer</th><th className="px-4 py-3 text-left">Cashier</th><th className="px-4 py-3 text-right">Cash Received</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cashRep.items.slice(0, 80).map((r: any) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5">{r.date}</td>
                    <td className="px-4 py-2.5 font-bold text-indigo-700">{r.invoiceNumber}</td>
                    <td className="px-4 py-2.5 font-bold">{r.customerName}</td>
                    <td className="px-4 py-2.5">{r.cashier}</td>
                    <td className="px-4 py-2.5 text-right font-extrabold text-emerald-700 tabular-nums">{formatPKR(r.cashReceived, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 7. PRODUCT PERFORMANCE (Screenshot #52) */}
      {tab === 'performance' && perfRep && (
        <div className="bg-white rounded-2xl border overflow-hidden">
          <div className="p-4 border-b flex items-center justify-between gap-2">
            <div className="relative flex-1">
              <ScanBarcode className="w-4 h-4 text-indigo-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Scan barcode OR search product name..." className="w-full pl-9 pr-3 py-2 text-xs border rounded-xl" />
            </div>
            <span className="text-xs font-bold text-slate-500">Top {perfRep.items.length} of {perfRep.total} products</span>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
              <tr><th className="px-4 py-3 text-left">Rank</th><th className="px-4 py-3 text-left">Product Name</th><th className="px-4 py-3 text-left">Category</th><th className="px-4 py-3 text-right">Unit Price</th><th className="px-4 py-3 text-right">Quantity Sold</th><th className="px-4 py-3 text-right">Gross Revenue</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {perfRep.items.map((r: any) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-extrabold">
                    {r.rank <= 3 ? (
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] ${r.rank === 1 ? 'bg-amber-100 text-amber-800' : r.rank === 2 ? 'bg-slate-200 text-slate-800' : 'bg-orange-100 text-orange-800'}`}>
                        <Award className="w-3 h-3" /> #{r.rank}
                      </span>
                    ) : `#${r.rank}`}
                  </td>
                  <td className="px-4 py-2.5 font-bold text-slate-900">{r.name}</td>
                  <td className="px-4 py-2.5 text-slate-600">{r.category}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatPKR(r.unitPrice, currency)}</td>
                  <td className="px-4 py-2.5 text-right font-bold">{r.quantitySold}</td>
                  <td className="px-4 py-2.5 text-right font-extrabold text-indigo-700 tabular-nums">{formatPKR(r.grossRevenue, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
