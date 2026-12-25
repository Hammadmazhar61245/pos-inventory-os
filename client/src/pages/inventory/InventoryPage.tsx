import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Boxes,
  History,
  Download,
  ScanBarcode,
  Plus,
  X,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { api, exportTablePDF, formatPKR } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

export function InventoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();
  const { settings } = useAppStore();
  const currency = settings?.currency || 'PKR';

  const tab = searchParams.get('tab') === 'audit' ? 'audit' : 'stock';
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [brand, setBrand] = useState('all');
  const [stockStatus, setStockStatus] = useState('all');
  const [page, setPage] = useState(1);

  // Quick Modals
  const [stockModalProd, setStockModalProd] = useState<any>(null);
  const [stockMode, setStockMode] = useState<'serials' | 'numeric'>('serials');
  const [serialList, setSerialList] = useState<string[]>([]);
  const [serialInput, setSerialInput] = useState('');
  const [serialWarn, setSerialWarn] = useState('');
  const [numericStock, setNumericStock] = useState(0);
  const [primaryBarcode, setPrimaryBarcode] = useState('');
  const [isNonBarcode, setIsNonBarcode] = useState(false);

  const [priceModal, setPriceModal] = useState<{ prod: any; field: 'cost' | 'price'; value: number } | null>(null);

  const { data: brands = [] } = useQuery({ queryKey: ['brands'], queryFn: () => api('/api/products/meta/brands') });
  const { data: categories = [] } = useQuery({ queryKey: ['categories'], queryFn: () => api('/api/products/meta/categories') });

  const { data: productsData } = useQuery({
    queryKey: ['inventory-products', search, brand, category, stockStatus, page],
    queryFn: () =>
      api(
        `/api/products?search=${encodeURIComponent(search)}&brand=${encodeURIComponent(brand)}&category=${encodeURIComponent(category)}&stockStatus=${encodeURIComponent(stockStatus)}&page=${page}&limit=25`
      ),
    enabled: tab === 'stock',
  });

  const { data: auditData } = useQuery({
    queryKey: ['inventory-audit', search, page],
    queryFn: () => api(`/api/inventory/audit-logs?search=${encodeURIComponent(search)}&page=${page}&limit=50`),
    enabled: tab === 'audit',
  });

  const { data: serialHistory = [] } = useQuery({
    queryKey: ['product-serial-history', stockModalProd?.id],
    queryFn: () => api(`/api/inventory/${stockModalProd.id}/serials`),
    enabled: Boolean(stockModalProd?.id),
  });

  const saveStock = useMutation({
    mutationFn: ({ productId, payload }: { productId: string; payload: any }) =>
      api(`/api/inventory/${productId}/stock`, { method: 'PUT', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inventory-products'] });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['inventory-audit'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      setStockModalProd(null);
    },
    onError: (err: any) => setSerialWarn(err.message),
  });

  const savePricing = useMutation({
    mutationFn: ({ productId, payload }: { productId: string; payload: any }) =>
      api(`/api/inventory/${productId}/pricing`, { method: 'PUT', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inventory-products'] });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['inventory-audit'] });
      setPriceModal(null);
    },
  });

  const openStockModal = (p: any) => {
    setStockModalProd(p);
    const existingSerials = Array.isArray(p.unitBarcodes) ? p.unitBarcodes : [];
    setSerialList(existingSerials);
    setStockMode(existingSerials.length > 0 || p.hasSerialTracking ? 'serials' : 'numeric');
    setNumericStock(Number(p.stock || 0));
    setPrimaryBarcode(p.barcode || '');
    setIsNonBarcode(Boolean(p.isNonBarcode));
    setSerialInput('');
    setSerialWarn('');
  };

  const handleAddSerials = async (raw: string) => {
    const tokens = raw
      .split(/[\n,\t]+/)
      .map((x) => x.trim())
      .filter(Boolean);
    if (!tokens.length) return;

    const next = [...serialList];
    const dups: string[] = [];
    for (const t of tokens) {
      if (next.includes(t)) dups.push(t);
      else next.push(t);
    }

    const check = await api('/api/products/validate-serials', {
      method: 'POST',
      body: JSON.stringify({ serials: tokens, excludeProductId: stockModalProd?.id }),
    });

    if (dups.length > 0 || check.conflictsInDb?.length > 0) {
      const dbMsgs = (check.conflictsInDb || []).map((c: any) => `${c.serial} (on ${c.productName})`);
      setSerialWarn(`Duplicate detected: ${[...dups, ...dbMsgs].join(', ')}`);
    } else {
      setSerialWarn('');
    }
    setSerialList(next);
    setSerialInput('');
  };

  const kpis = productsData?.kpis || {};
  const items = productsData?.items || [];

  const handleDownloadPDF = () => {
    exportTablePDF({
      title: 'Inventory Stock Levels & Valuation',
      subtitle: `Total Stock: ${kpis.totalUnits ?? 0} units | Retail Value: ${formatPKR(kpis.retailValuation, currency)}`,
      shopName: settings?.shopName,
      columns: ['Equipment', 'Barcode', 'Cost', 'Sell Price', 'In Stock', 'Valuation', 'Status'],
      rows: items.map((p: any) => [
        p.name,
        p.isNonBarcode ? 'Non-Barcode' : p.barcode,
        formatPKR(p.costPrice, currency),
        formatPKR(p.price, currency),
        p.stock,
        formatPKR(p.stock * p.price, currency),
        p.status,
      ]),
      filename: 'inventory-stock-levels.pdf',
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Inventory &amp; Stock Control</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Monitor real-time warehouse inventory, manage serialized unit barcodes, adjustments, and valuation
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200">
            <button
              onClick={() => {
                setPage(1);
                setSearchParams({});
              }}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                tab === 'stock' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Boxes className="w-3.5 h-3.5" /> Stock Levels
            </button>
            <button
              onClick={() => {
                setPage(1);
                setSearchParams({ tab: 'audit' });
              }}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                tab === 'audit' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <History className="w-3.5 h-3.5" /> Audit Log
            </button>
          </div>

          <button
            onClick={handleDownloadPDF}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Download PDF Report
          </button>
        </div>
      </div>

      {/* 4 Inventory KPI Cards */}
      {tab === 'stock' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="text-[10px] font-bold uppercase text-slate-400">Total Stock Quantity</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {Number(kpis.totalUnits ?? 0).toLocaleString()} units
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Across {kpis.totalProducts ?? 0} registered items</div>
            </div>
            <div className="bg-white rounded-2xl border border-indigo-200 p-5">
              <div className="text-[10px] font-bold uppercase text-indigo-500">Total Inventory Value</div>
              <div className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">
                {formatPKR(kpis.retailValuation, currency)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Calculated at current retail prices</div>
            </div>
            <div className="bg-white rounded-2xl border border-amber-200 bg-amber-50/30 p-5">
              <div className="text-[10px] font-bold uppercase text-amber-600">Low Stock Alert</div>
              <div className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">{kpis.lowStock ?? 0} Products</div>
              <div className="text-[11px] text-amber-700/80 mt-1">Stock level under 5 units</div>
            </div>
            <div className="bg-white rounded-2xl border border-rose-200 bg-rose-50/30 p-5">
              <div className="text-[10px] font-bold uppercase text-rose-600">Out of Stock</div>
              <div className="text-2xl font-extrabold text-rose-700 mt-1 tabular-nums">{kpis.outOfStock ?? 0} Products</div>
              <div className="text-[11px] text-rose-700/80 mt-1">Requires immediate replenishment</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 space-y-3">
              <div className="relative">
                <ScanBarcode className="w-4 h-4 text-indigo-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Scan barcode with gun OR type equipment name, barcode, brand, category, supplier..."
                  className="w-full pl-10 pr-24 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">
                  {productsData?.total ?? 0} items
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white max-w-[200px]">
                  <option value="all">All Categories</option>
                  {categories.map((c: any) => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
                <select value={brand} onChange={(e) => { setBrand(e.target.value); setPage(1); }} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white max-w-[200px]">
                  <option value="all">All Brands</option>
                  {brands.map((b: any) => <option key={b.id} value={b.name}>{b.name}</option>)}
                </select>
                <select value={stockStatus} onChange={(e) => { setStockStatus(e.target.value); setPage(1); }} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
                  <option value="all">All Statuses</option>
                  <option value="in_stock">In Stock</option>
                  <option value="low_stock">Low Stock</option>
                  <option value="out_of_stock">Out of Stock</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-bold border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3 text-left">Equipment</th>
                    <th className="px-4 py-3 text-left">Barcode / Serials</th>
                    <th className="px-4 py-3 text-left">Supplier</th>
                    <th className="px-4 py-3 text-right">Cost Price</th>
                    <th className="px-4 py-3 text-right">Selling Price</th>
                    <th className="px-4 py-3 text-right">In Stock</th>
                    <th className="px-4 py-3 text-right">Valuation</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Quick Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((p: any) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{p.name}</div>
                        <div className="text-[10px] text-slate-500">{p.brand} · {p.category}</div>
                      </td>
                      <td className="px-4 py-3">
                        {p.isNonBarcode ? (
                          <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-bold">Non-Barcode</span>
                        ) : (
                          <div>
                            <span className="font-mono font-semibold text-slate-700">{p.barcode || '—'}</span>
                            {p.unitBarcodes?.length > 0 && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                                {p.unitBarcodes.length} serials
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{p.supplierName || '—'}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatPKR(p.costPrice, currency)}</td>
                      <td className="px-4 py-3 text-right font-bold text-slate-900 tabular-nums">{formatPKR(p.price, currency)}</td>
                      <td className="px-4 py-3 text-right font-extrabold text-slate-900 tabular-nums">{p.stock}</td>
                      <td className="px-4 py-3 text-right font-bold text-indigo-700 tabular-nums">
                        {formatPKR(p.stock * p.price, currency)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            p.status === 'Out of Stock'
                              ? 'bg-rose-50 text-rose-700'
                              : p.status === 'Low Stock'
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => setPriceModal({ prod: p, field: 'cost', value: p.costPrice })}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold text-[11px] cursor-pointer"
                          >
                            Cost
                          </button>
                          <button
                            onClick={() => openStockModal(p)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-bold text-[11px] cursor-pointer"
                          >
                            Edit Stock
                          </button>
                          <button
                            onClick={() => setPriceModal({ prod: p, field: 'price', value: p.price })}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 font-bold text-[11px] cursor-pointer"
                          >
                            Edit Price
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>Page {page} of {productsData?.totalPages ?? 1} ({productsData?.total ?? 0} items)</span>
              <div className="flex gap-2">
                <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 rounded-lg border disabled:opacity-40 cursor-pointer">
                  Prev
                </button>
                <button disabled={page >= (productsData?.totalPages ?? 1)} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border disabled:opacity-40 cursor-pointer">
                  Next
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ==================== AUDIT LOG TAB ==================== */}
      {tab === 'audit' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3">
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search audit log by product name, action, serial, or reason..."
              className="w-full max-w-md px-3.5 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <span className="text-xs font-bold text-slate-500">{auditData?.total ?? 0} audit entries</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3 text-left">Date &amp; Time</th>
                  <th className="px-4 py-3 text-left">Action</th>
                  <th className="px-4 py-3 text-left">Product</th>
                  <th className="px-4 py-3 text-left">Change</th>
                  <th className="px-4 py-3 text-left">Reason / Serials</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(auditData?.items || []).map((log: any) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{log.date}</td>
                    <td className="px-4 py-2.5">
                      <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-bold text-[10px]">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-bold text-slate-900">{log.productName}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] font-semibold text-emerald-700">
                      {log.previousValue} → {log.newValue}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{log.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== VIGILANT EDIT STOCK & MANUAL BARCODES MODAL ==================== */}
      {stockModalProd && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Edit Stock &amp; Manual Barcodes</h3>
                <p className="text-xs text-slate-500 mt-0.5">{stockModalProd.name}</p>
              </div>
              <button onClick={() => setStockModalProd(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setStockMode('serials')}
                className={`py-2 rounded-lg cursor-pointer ${
                  stockMode === 'serials' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Per-Unit Serialized Barcodes ({serialList.length} units)
              </button>
              <button
                type="button"
                onClick={() => setStockMode('numeric')}
                className={`py-2 rounded-lg cursor-pointer ${
                  stockMode === 'numeric' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Bulk / Single-SKU Numeric Stock
              </button>
            </div>

            {stockMode === 'serials' ? (
              <div className="space-y-3">
                <div className="flex gap-2">
                  <input
                    autoFocus
                    value={serialInput}
                    onChange={(e) => setSerialInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddSerials(serialInput);
                      }
                    }}
                    placeholder="Scan serial with gun or paste comma/newline list and press Enter..."
                    className="flex-1 px-3.5 py-2.5 text-sm font-mono border border-indigo-200 rounded-xl focus:ring-2 focus:ring-indigo-500/30"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddSerials(serialInput)}
                    className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> Add
                  </button>
                </div>

                {serialWarn && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {serialWarn}
                  </div>
                )}

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 min-h-[120px] max-h-56 overflow-y-auto">
                  <div className="text-[10px] font-bold uppercase text-slate-400 mb-2">
                    Active In-Stock Unit Serials ({serialList.length})
                  </div>
                  {serialList.length === 0 ? (
                    <div className="text-xs text-slate-400 py-6 text-center">
                      No serial barcodes assigned yet. Scan or type barcodes above.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {serialList.map((code, i) => (
                        <span
                          key={`${code}-${i}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-800 font-mono text-xs font-semibold"
                        >
                          {code}
                          <button
                            type="button"
                            onClick={() => setSerialList(serialList.filter((_, idx) => idx !== i))}
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {serialHistory.filter((s: any) => s.status !== 'IN_STOCK').length > 0 && (
                  <div className="text-[11px] text-slate-500">
                    Historical non-stock serials tracked: {serialHistory.filter((s: any) => s.status !== 'IN_STOCK').length} (SOLD / RMA)
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Set Stock Quantity (Units)</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={numericStock}
                    onChange={(e) => setNumericStock(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-sm font-bold border border-slate-200 rounded-xl"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isNonBarcode}
                    onChange={(e) => {
                      setIsNonBarcode(e.target.checked);
                      if (e.target.checked) setPrimaryBarcode('');
                    }}
                    className="w-4 h-4 accent-indigo-600"
                  />
                  Mark as Non-Barcode Product (bulk quantity only)
                </label>
                {!isNonBarcode && (
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Single Shared Barcode / SKU</label>
                    <input
                      value={primaryBarcode}
                      onChange={(e) => setPrimaryBarcode(e.target.value)}
                      placeholder="Scan or enter shared barcode..."
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-xl"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button onClick={() => setStockModalProd(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold cursor-pointer">
                Cancel
              </button>
              <button
                onClick={() =>
                  saveStock.mutate({
                    productId: stockModalProd.id,
                    payload:
                      stockMode === 'serials'
                        ? { mode: 'serials', unitBarcodes: serialList, primaryBarcode: serialList[0] || '', isNonBarcode: false }
                        : { mode: 'set', stock: numericStock, primaryBarcode, isNonBarcode },
                  })
                }
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" /> Save Stock &amp; Barcodes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Cost / Price Modal */}
      {priceModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Update {priceModal.field === 'cost' ? 'Cost Price' : 'Selling Price'}
            </h3>
            <p className="text-xs text-slate-500">{priceModal.prod.name}</p>
            <input
              type="number"
              step="any"
              autoFocus
              value={priceModal.value}
              onChange={(e) => setPriceModal({ ...priceModal, value: Number(e.target.value) })}
              className="w-full px-3.5 py-2.5 text-base font-bold border border-slate-200 rounded-xl"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setPriceModal(null)} className="px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer">
                Cancel
              </button>
              <button
                onClick={() =>
                  savePricing.mutate({
                    productId: priceModal.prod.id,
                    payload: priceModal.field === 'cost' ? { costPrice: priceModal.value } : { price: priceModal.value },
                  })
                }
                className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                Update
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
