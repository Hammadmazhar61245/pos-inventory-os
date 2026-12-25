import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import JsBarcode from 'jsbarcode';
import * as XLSX from 'xlsx';
import {
  Package,
  Plus,
  Tag,
  FolderTree,
  Printer,
  Search,
  Upload,
  Download,
  Edit3,
  Trash2,
  Eye,
  Wand2,
  ScanBarcode,
  AlertTriangle,
  CheckCircle2,
  X,
} from 'lucide-react';
import { api, encodeCipher, exportTablePDF, formatPKR } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

function BarcodeSvg({ value, height = 34 }: { value: string; height?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!ref.current || !value) return;
    try {
      JsBarcode(ref.current, value, {
        format: 'CODE128',
        height,
        width: 1.3,
        displayValue: true,
        fontSize: 10,
        margin: 2,
      });
    } catch {
      // ignore invalid barcode chars
    }
  }, [value, height]);
  if (!value) return <span className="text-[11px] text-slate-400">—</span>;
  return <svg ref={ref} className="max-w-[170px]" />;
}

export function ProductsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const qc = useQueryClient();
  const { settings } = useAppStore();
  const currency = settings?.currency || 'PKR';

  const activeTab = location.pathname.endsWith('/add')
    ? 'add'
    : location.pathname.endsWith('/brands')
      ? 'brands'
      : location.pathname.endsWith('/categories')
        ? 'categories'
        : location.pathname.endsWith('/barcodes')
          ? 'barcodes'
          : 'all';

  // Filters for All Products / Print Barcodes
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [brand, setBrand] = useState('all');
  const [category, setCategory] = useState('all');
  const [stockStatus, setStockStatus] = useState('all');
  const [page, setPage] = useState(1);

  // Edit Modal state
  const [editingProd, setEditingProd] = useState<any>(null);

  // Add Product form state
  const [addForm, setAddForm] = useState({
    name: '',
    brand: 'NON BRANDED PRODUCT',
    category: 'Accessories',
    costPrice: '',
    price: '',
    costCode: '',
    stock: 0,
    barcode: '',
    isNonBarcode: false,
    description: '',
    haveWarranty: false,
    warrantyPeriodType: 'year',
    warrantyPeriodValue: 1,
    supplierName: '',
  });
  const [serialInput, setSerialInput] = useState('');
  const [unitBarcodes, setUnitBarcodes] = useState<string[]>([]);
  const [serialWarning, setSerialWarning] = useState<string>('');
  const [formMsg, setFormMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Brands & Categories local forms
  const [newBrandName, setNewBrandName] = useState('');
  const [newCatName, setNewCatName] = useState('');

  // Print Barcodes selection & sheet config
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [labelQtyMap, setLabelQtyMap] = useState<Record<string, number>>({});
  const [cipherOverride, setCipherOverride] = useState<Record<string, string>>({});
  const [sheetRows, setSheetRows] = useState(settings?.labelSheetRows || 3);
  const [sheetCols, setSheetCols] = useState(settings?.labelSheetCols || 3);
  const [showPrintSheet, setShowPrintSheet] = useState(false);

  const { data: brands = [] } = useQuery({
    queryKey: ['brands'],
    queryFn: () => api('/api/products/meta/brands'),
  });

  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: () => api('/api/products/meta/categories'),
  });

  const { data: productsData, isLoading } = useQuery({
    queryKey: ['products', activeTab, search, brand, category, stockStatus, page],
    queryFn: () =>
      api(
        `/api/products?search=${encodeURIComponent(search)}&brand=${encodeURIComponent(brand)}&category=${encodeURIComponent(category)}&stockStatus=${encodeURIComponent(stockStatus)}&printableOnly=${activeTab === 'barcodes' ? 'true' : 'false'}&page=${page}&limit=${activeTab === 'barcodes' ? 50 : 20}`
      ),
    enabled: activeTab === 'all' || activeTab === 'barcodes',
  });

  const createProd = useMutation({
    mutationFn: (payload: any) => api('/api/products', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['brands'] });
      qc.invalidateQueries({ queryKey: ['categories'] });
      setFormMsg({ type: 'ok', text: 'Product saved to catalog successfully!' });
      setAddForm({
        name: '',
        brand: 'NON BRANDED PRODUCT',
        category: 'Accessories',
        costPrice: '',
        price: '',
        costCode: '',
        stock: 0,
        barcode: '',
        isNonBarcode: false,
        description: '',
        haveWarranty: false,
        warrantyPeriodType: 'year',
        warrantyPeriodValue: 1,
        supplierName: '',
      });
      setUnitBarcodes([]);
      setSerialInput('');
      setSerialWarning('');
    },
    onError: (err: any) => {
      setFormMsg({ type: 'err', text: err.message });
    },
  });

  const updateProd = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: any }) =>
      api(`/api/products/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['products'] });
      setEditingProd(null);
    },
  });

  const deleteProd = useMutation({
    mutationFn: (id: string) => api(`/api/products/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['products'] }),
  });

  const createBrand = useMutation({
    mutationFn: (name: string) => api('/api/products/meta/brands', { method: 'POST', body: JSON.stringify({ name }) }),
    onSuccess: () => {
      setNewBrandName('');
      qc.invalidateQueries({ queryKey: ['brands'] });
    },
  });

  const deleteBrand = useMutation({
    mutationFn: (id: string) => api(`/api/products/meta/brands/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['brands'] }),
  });

  const createCategory = useMutation({
    mutationFn: (name: string) => api('/api/products/meta/categories', { method: 'POST', body: JSON.stringify({ name }) }),
    onSuccess: () => {
      setNewCatName('');
      qc.invalidateQueries({ queryKey: ['categories'] });
    },
  });

  const deleteCategory = useMutation({
    mutationFn: (id: string) => api(`/api/products/meta/categories/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['categories'] }),
  });

  // Vigilant manual serial addition with live duplicate check
  const handleAddSerials = async (raw: string) => {
    const tokens = raw
      .split(/[\n,\t]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;

    const merged = [...unitBarcodes];
    const dups: string[] = [];
    for (const t of tokens) {
      if (merged.includes(t)) dups.push(t);
      else merged.push(t);
    }

    const check = await api('/api/products/validate-serials', {
      method: 'POST',
      body: JSON.stringify({ serials: tokens }),
    });

    if (dups.length > 0 || check.conflictsInDb?.length > 0) {
      const dbMsgs = (check.conflictsInDb || []).map((c: any) => `${c.serial} (already on ${c.productName})`);
      setSerialWarning(`Duplicate warning: ${[...dups, ...dbMsgs].join(', ')}`);
    } else {
      setSerialWarning('');
    }

    setUnitBarcodes(merged);
    setAddForm((f) => ({ ...f, stock: merged.length, isNonBarcode: false, barcode: merged[0] || f.barcode }));
    setSerialInput('');
  };

  const handleBulkExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet);
      const res = await api('/api/products/bulk-import', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['brands'] });
      qc.invalidateQueries({ queryKey: ['categories'] });
      alert(`Imported ${res.imported} products! Created ${res.createdBrands} new brands & ${res.createdCategories} new categories.`);
    } catch (err: any) {
      alert(`Bulk import failed: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  };

  const handleExportCatalogPDF = () => {
    const items = productsData?.items || [];
    exportTablePDF({
      title: 'Products Catalog Report',
      subtitle: `Filtered view (${productsData?.total || 0} total items)`,
      shopName: settings?.shopName,
      columns: ['Product Name', 'Barcode', 'Brand', 'Category', 'Cost', 'Sell Price', 'Stock'],
      rows: items.map((p: any) => [
        p.name,
        p.isNonBarcode ? 'Non-Barcode' : p.barcode,
        p.brand,
        p.category,
        formatPKR(p.costPrice, currency),
        formatPKR(p.price, currency),
        `${p.stock} units`,
      ]),
      filename: 'products-catalog.pdf',
    });
  };

  const kpis = productsData?.kpis || {};
  const items = productsData?.items || [];

  // Compute selected barcode labels for A4 sheet
  const selectedProducts = items.filter((p: any) => selectedIds[p.id]);
  const totalSelectedLabels = selectedProducts.reduce(
    (sum: number, p: any) => sum + Number(labelQtyMap[p.id] ?? Math.max(1, Math.round(p.stock || 1))),
    0
  );

  const printableLabels: Array<{ name: string; brand: string; code: string; price: number; cipher: string }> = [];
  if (showPrintSheet) {
    for (const p of selectedProducts) {
      const qty = Math.max(1, Number(labelQtyMap[p.id] ?? Math.max(1, Math.round(p.stock || 1))));
      const cipher = cipherOverride[p.id] ?? p.costCode ?? encodeCipher(p.costPrice, settings?.cipherMap);
      for (let i = 0; i < qty; i++) {
        const unitCode = p.unitBarcodes?.[i] || p.barcode || p.sku;
        printableLabels.push({ name: p.name, brand: p.brand, code: unitCode, price: p.price, cipher });
      }
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Top-Right Module Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Products & Catalog Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Manage inventory items, serialized barcodes, cost ciphers, categories, and brands
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-xs">
          {[
            { key: 'all', label: 'All Products', to: '/products', icon: Package },
            { key: 'add', label: '+ Add Product', to: '/products/add', icon: Plus },
            { key: 'brands', label: 'Brands', to: '/products/brands', icon: Tag },
            { key: 'categories', label: 'Categories', to: '/products/categories', icon: FolderTree },
            { key: 'barcodes', label: 'Print Barcodes', to: '/products/barcodes', icon: Printer },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                onClick={() => {
                  setPage(1);
                  navigate(t.to);
                }}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  activeTab === t.key
                    ? 'bg-gradient-to-r from-[#5B3DF5] to-[#4F46E5] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ==================== TAB 1: ALL PRODUCTS ==================== */}
      {activeTab === 'all' && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Products</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{kpis.totalProducts ?? 0}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Categories</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{kpis.categoriesCount ?? 0}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Brands</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{kpis.brandsCount ?? 0}</div>
            </div>
            <div className="bg-white rounded-2xl border border-amber-200 p-4 bg-amber-50/30">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600">Low Stock (&lt;5)</div>
              <div className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">{kpis.lowStock ?? 0}</div>
            </div>
            <div className="bg-white rounded-2xl border border-rose-200 p-4 bg-rose-50/30">
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-600">Out of Stock</div>
              <div className="text-2xl font-extrabold text-rose-700 mt-1 tabular-nums">{kpis.outOfStock ?? 0}</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            {/* Search & Filters Toolbar */}
            <div className="p-4 border-b border-slate-100 space-y-3">
              <div className="relative">
                <ScanBarcode className="w-4 h-4 text-indigo-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Scan barcode with gun OR type barcode, product title, brand, category, supplier..."
                  className="w-full pl-10 pr-24 py-2.5 text-sm border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">
                  {productsData?.total ?? 0} items
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={category}
                    onChange={(e) => {
                      setCategory(e.target.value);
                      setPage(1);
                    }}
                    className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-xl bg-white max-w-[200px]"
                  >
                    <option value="all">All Categories</option>
                    {categories.map((c: any) => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                  <select
                    value={brand}
                    onChange={(e) => {
                      setBrand(e.target.value);
                      setPage(1);
                    }}
                    className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-xl bg-white max-w-[200px]"
                  >
                    <option value="all">All Companies / Brands</option>
                    {brands.map((b: any) => (
                      <option key={b.id} value={b.name}>{b.name}</option>
                    ))}
                  </select>
                  <select
                    value={stockStatus}
                    onChange={(e) => {
                      setStockStatus(e.target.value);
                      setPage(1);
                    }}
                    className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="all">All Stock Levels</option>
                    <option value="in_stock">In Stock (Normal)</option>
                    <option value="low_stock">Low Stock (&lt;5)</option>
                    <option value="out_of_stock">Out of Stock (0)</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    Bulk Import (Excel/CSV)
                    <input type="file" accept=".xlsx,.xls,.csv" onChange={handleBulkExcelUpload} className="hidden" />
                  </label>
                  <button
                    onClick={handleExportCatalogPDF}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Catalog (PDF)
                  </button>
                </div>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-bold border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3 text-left">Product</th>
                    <th className="px-4 py-3 text-left">Barcode</th>
                    <th className="px-4 py-3 text-left">Category & Brand</th>
                    <th className="px-4 py-3 text-right">Price</th>
                    <th className="px-4 py-3 text-right">Stock</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {isLoading ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-400">Loading catalog...</td>
                    </tr>
                  ) : (
                    items.map((p: any) => (
                      <tr key={p.id} className="hover:bg-slate-50/70 transition">
                        <td className="px-4 py-3 max-w-xs">
                          <div className="font-bold text-slate-900">{p.name}</div>
                          {p.description && <div className="text-[11px] text-slate-500 truncate mt-0.5">{p.description}</div>}
                          {p.supplierName && (
                            <span className="inline-block mt-1 px-2 py-0.5 rounded bg-sky-50 text-sky-700 text-[10px] font-semibold">
                              Supplier: {p.supplierName}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {p.isNonBarcode ? (
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">
                              Non-Barcode Product
                            </span>
                          ) : (
                            <div className="space-y-1">
                              <div className="font-mono text-[11px] font-semibold text-slate-800">{p.barcode || '—'}</div>
                              {p.unitBarcodes?.length > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                                  <ScanBarcode className="w-3 h-3" /> {p.unitBarcodes.length} Units
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-800">{p.category}</div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-500">
                            <span>{p.brand}</span>
                            <span>·</span>
                            {p.haveWarranty ? (
                              <span className="text-emerald-600 font-semibold">
                                ✓ {p.warrantyPeriodValue} {p.warrantyPeriodType}
                              </span>
                            ) : (
                              <span>No Warranty (0)</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          <div className="font-bold text-slate-900">{formatPKR(p.price, currency)}</div>
                          <div className="text-[11px] text-slate-400">
                            Cost: {formatPKR(p.costPrice, currency)} {p.costCode ? `(${p.costCode})` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-slate-800 tabular-nums">{p.stock} units</td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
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
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => setEditingProd(p)}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 cursor-pointer"
                              title="Edit Product"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                if (confirm(`Archive "${p.name}" from catalog?`)) deleteProd.mutate(p.id);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                              title="Delete Product"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
              <span>
                Showing {items.length ? (page - 1) * 20 + 1 : 0} to {(page - 1) * 20 + items.length} of{' '}
                <strong>{productsData?.total ?? 0}</strong> products | 20 per page
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                >
                  &lt; Prev
                </button>
                <span className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold">
                  {page} / {productsData?.totalPages ?? 1}
                </span>
                <button
                  disabled={page >= (productsData?.totalPages ?? 1)}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                >
                  Next &gt;
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ==================== TAB 2: ADD PRODUCT (VIGILANT BARCODE ENTRY) ==================== */}
      {activeTab === 'add' && (
        <div className="max-w-3xl mx-auto space-y-5">
          {/* Bulk Import Callout Banner (Screenshot #19) */}
          <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="font-bold text-emerald-900 text-sm">Bulk Import Products from Excel or CSV</div>
              <p className="text-xs text-emerald-700 mt-0.5">
                Upload an Excel (.xlsx, .xls) or .csv file to import catalog items in bulk. Missing categories &amp; brands are auto-created!
              </p>
            </div>
            <label className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer shrink-0">
              <Upload className="w-4 h-4" /> Bulk Import (Excel/CSV)
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleBulkExcelUpload} className="hidden" />
            </label>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setFormMsg(null);
              createProd.mutate({
                ...addForm,
                costPrice: Number(addForm.costPrice || 0),
                price: Number(addForm.price || 0),
                unitBarcodes,
              });
            }}
            className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5"
          >
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Add New Equipment / Product</h2>
              <p className="text-xs text-slate-500">
                Enter product details manually. Supports 0-stock catalog items, Non-Barcode bulk items, Single-SKU barcodes, or Per-Unit Serialized barcodes.
              </p>
            </div>

            {formMsg && (
              <div
                className={`p-3.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                  formMsg.type === 'ok' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {formMsg.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                {formMsg.text}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1.5">Product Name *</label>
                <input
                  required
                  value={addForm.name}
                  onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
                  placeholder="e.g. Hikvision 1047G2-L (4MP) COLOURVU"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold uppercase text-slate-500">Brand *</label>
                  <button
                    type="button"
                    onClick={() => {
                      const n = prompt('Enter new Brand name:');
                      if (n?.trim()) {
                        createBrand.mutate(n.trim());
                        setAddForm({ ...addForm, brand: n.trim() });
                      }
                    }}
                    className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                  >
                    + Add New Brand
                  </button>
                </div>
                <select
                  value={addForm.brand}
                  onChange={(e) => setAddForm({ ...addForm, brand: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  {brands.map((b: any) => (
                    <option key={b.id} value={b.name}>{b.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold uppercase text-slate-500">Category *</label>
                  <button
                    type="button"
                    onClick={() => {
                      const n = prompt('Enter new Category name:');
                      if (n?.trim()) {
                        createCategory.mutate(n.trim());
                        setAddForm({ ...addForm, category: n.trim() });
                      }
                    }}
                    className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                  >
                    + Add New Category
                  </button>
                </div>
                <select
                  value={addForm.category}
                  onChange={(e) => setAddForm({ ...addForm, category: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  {categories.map((c: any) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1.5">Cost Price ({currency})</label>
                <input
                  type="number"
                  step="any"
                  value={addForm.costPrice}
                  onChange={(e) => setAddForm({ ...addForm, costPrice: e.target.value })}
                  placeholder="e.g. 3200"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1.5">Selling Price ({currency}) *</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={addForm.price}
                  onChange={(e) => setAddForm({ ...addForm, price: e.target.value })}
                  placeholder="e.g. 4200"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            {/* Yellow Secret Costing Code / Cipher Box (Screenshot #19) */}
            <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-extrabold uppercase text-amber-900">
                  Secret Costing Code / Cipher (e.g. DMJYY, JYY)
                </label>
                <span className="px-2 py-0.5 rounded bg-amber-200/80 text-amber-900 text-[10px] font-extrabold uppercase">
                  Prints on Barcode Stickers
                </span>
              </div>
              <div className="flex gap-2">
                <input
                  value={addForm.costCode}
                  onChange={(e) => setAddForm({ ...addForm, costCode: e.target.value.toUpperCase() })}
                  placeholder="E.G. DMJYY"
                  className="flex-1 px-3.5 py-2 text-sm font-mono font-bold uppercase bg-white border border-amber-300 rounded-xl"
                />
                <button
                  type="button"
                  onClick={() =>
                    setAddForm({ ...addForm, costCode: encodeCipher(Number(addForm.costPrice || 0), settings?.cipherMap) })
                  }
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" /> Auto Cipher
                </button>
              </div>
              <p className="text-[11px] text-amber-800">
                Edit this code to custom letters or click Auto Cipher to protect your real purchase cost on sticker labels.
              </p>
            </div>

            {/* Initial Stock + Vigilant Barcode / Serial Entry Card (Screenshot #18) */}
            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold uppercase text-slate-700">Initial Stock &amp; Manual Barcode Assignment</div>
                  <div className="text-[11px] text-slate-500">
                    Scan individual unit serials below OR set bulk quantity for Non-Barcode / Single-SKU products.
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold flex items-center gap-1">
                  <ScanBarcode className="w-3.5 h-3.5" /> Barcode Scanner Gun Ready
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Stock Quantity (Units)
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={unitBarcodes.length > 0}
                      onClick={() => setAddForm((f) => ({ ...f, stock: Math.max(0, Number(f.stock) - 1) }))}
                      className="w-10 h-10 rounded-xl bg-white border border-slate-200 font-bold text-lg disabled:opacity-40 cursor-pointer"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min={0}
                      disabled={unitBarcodes.length > 0}
                      value={unitBarcodes.length > 0 ? unitBarcodes.length : addForm.stock}
                      onChange={(e) => setAddForm({ ...addForm, stock: Math.max(0, Number(e.target.value)) })}
                      className="w-24 text-center py-2 text-sm font-bold bg-white border border-slate-200 rounded-xl disabled:bg-indigo-50"
                    />
                    <button
                      type="button"
                      disabled={unitBarcodes.length > 0}
                      onClick={() => setAddForm((f) => ({ ...f, stock: Number(f.stock) + 1 }))}
                      className="w-10 h-10 rounded-xl bg-white border border-slate-200 font-bold text-lg disabled:opacity-40 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>

                <label className="flex items-start gap-3 p-3 rounded-xl bg-white border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addForm.isNonBarcode}
                    onChange={(e) => {
                      setAddForm({ ...addForm, isNonBarcode: e.target.checked, barcode: e.target.checked ? '' : addForm.barcode });
                      if (e.target.checked) setUnitBarcodes([]);
                    }}
                    className="mt-0.5 w-4 h-4 accent-indigo-600"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-800">Non-Barcode Product (Save Without Barcode)</div>
                    <div className="text-[11px] text-slate-500">Use for bulk items like cables, adapters, or batteries.</div>
                  </div>
                </label>
              </div>

              {!addForm.isNonBarcode && (
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Option A: Single Shared Barcode (Leave empty for 0-stock catalog item)
                    </label>
                    <input
                      value={addForm.barcode}
                      onChange={(e) => setAddForm({ ...addForm, barcode: e.target.value })}
                      placeholder="Type or scan single SKU barcode (or leave empty to assign later in Inventory)"
                      className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-200 rounded-xl"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase text-indigo-700 mb-1">
                      Option B: Scan / Enter Individual Unit Serial Barcodes (Press Enter or Paste Comma/Line List)
                    </label>
                    <div className="flex gap-2">
                      <input
                        value={serialInput}
                        onChange={(e) => setSerialInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddSerials(serialInput);
                          }
                        }}
                        placeholder="Scan barcode with gun (e.g. GR2468072) and press Enter..."
                        className="flex-1 px-3.5 py-2 text-sm font-mono bg-white border border-indigo-200 rounded-xl focus:ring-2 focus:ring-indigo-500/30"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddSerials(serialInput)}
                        className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 cursor-pointer"
                      >
                        + Add Serial
                      </button>
                    </div>

                    {serialWarning && (
                      <div className="mt-2 p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-800 text-[11px] font-semibold">
                        ⚠ {serialWarning}
                      </div>
                    )}

                    {unitBarcodes.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {unitBarcodes.map((code, i) => (
                          <span
                            key={`${code}-${i}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 font-mono text-xs font-semibold"
                          >
                            {code}
                            <button
                              type="button"
                              onClick={() => {
                                const next = unitBarcodes.filter((_, idx) => idx !== i);
                                setUnitBarcodes(next);
                                setAddForm((f) => ({ ...f, stock: next.length, barcode: next[0] || '' }));
                              }}
                              className="text-indigo-400 hover:text-rose-600 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1.5">Product Description / Specs</label>
              <textarea
                rows={2}
                value={addForm.description}
                onChange={(e) => setAddForm({ ...addForm, description: e.target.value })}
                placeholder="Detailed specifications, sensor size, lens mount, kit contents..."
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>

            {/* Warranty Card */}
            <div className="p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={addForm.haveWarranty}
                  onChange={(e) => setAddForm({ ...addForm, haveWarranty: e.target.checked })}
                  className="w-4 h-4 accent-indigo-600"
                />
                <div>
                  <div className="text-xs font-bold text-slate-800">Have Warranty</div>
                  <div className="text-[11px] text-slate-500">Includes manufacturer or store warranty tracking from sale date.</div>
                </div>
              </label>
              {addForm.haveWarranty && (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    value={addForm.warrantyPeriodValue}
                    onChange={(e) => setAddForm({ ...addForm, warrantyPeriodValue: Number(e.target.value) })}
                    className="w-20 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-center font-bold"
                  />
                  <select
                    value={addForm.warrantyPeriodType}
                    onChange={(e) => setAddForm({ ...addForm, warrantyPeriodType: e.target.value })}
                    className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="year">Year(s)</option>
                    <option value="month">Month(s)</option>
                    <option value="day">Day(s)</option>
                  </select>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate('/products')}
                className="px-5 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={createProd.isPending}
                className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#5B3DF5] to-[#4F46E5] text-white text-xs font-bold shadow-sm hover:opacity-95 cursor-pointer"
              >
                + Save Product to Catalog ({unitBarcodes.length > 0 ? unitBarcodes.length : addForm.stock} Stock)
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== TAB 3: BRANDS ==================== */}
      {activeTab === 'brands' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 h-fit space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Add New Brand</h3>
              <p className="text-xs text-slate-500">Camera manufacturers and accessory brands</p>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Brand Name *</label>
              <input
                value={newBrandName}
                onChange={(e) => setNewBrandName(e.target.value)}
                placeholder="e.g. Hikvision, Dahua, EZVIZ"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <button
              onClick={() => newBrandName.trim() && createBrand.mutate(newBrandName.trim())}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              Create Brand
            </button>
          </div>
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 font-bold text-sm text-slate-900">
              Registered Brands ({brands.length})
            </div>
            <div className="max-h-[600px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] sticky top-0">
                  <tr>
                    <th className="px-5 py-3 text-left">Brand Name</th>
                    <th className="px-5 py-3 text-left">Linked Products</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {brands.map((b: any) => (
                    <tr key={b.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-bold text-slate-900">{b.name}</td>
                      <td className="px-5 py-3">
                        <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                          {b.productCount} items
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          onClick={() => {
                            if (confirm(`Delete brand "${b.name}"?`)) deleteBrand.mutate(b.id);
                          }}
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: CATEGORIES ==================== */}
      {activeTab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 h-fit space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Add New Category</h3>
              <p className="text-xs text-slate-500">Organize products by equipment category</p>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Category Name *</label>
              <input
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="e.g. CCTV IP Camera, DVR, NVR"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <button
              onClick={() => newCatName.trim() && createCategory.mutate(newCatName.trim())}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              Create Category
            </button>
          </div>
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 font-bold text-sm text-slate-900">
              Registered Categories ({categories.length})
            </div>
            <div className="max-h-[600px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] sticky top-0">
                  <tr>
                    <th className="px-5 py-3 text-left">Category Name</th>
                    <th className="px-5 py-3 text-left">Linked Products</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {categories.map((c: any) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-bold text-slate-900">{c.name}</td>
                      <td className="px-5 py-3">
                        <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                          {c.productCount} items
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          onClick={() => {
                            if (confirm(`Delete category "${c.name}"?`)) deleteCategory.mutate(c.id);
                          }}
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 5: PRINT BARCODES (A4 SHEET + CIPHER) ==================== */}
      {activeTab === 'barcodes' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[10px] font-bold uppercase text-slate-400">Printable Products</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1">{productsData?.total ?? 0}</div>
            </div>
            <div className="bg-white rounded-2xl border border-indigo-200 p-4">
              <div className="text-[10px] font-bold uppercase text-indigo-500">Selected Products</div>
              <div className="text-2xl font-extrabold text-indigo-700 mt-1">{selectedProducts.length}</div>
            </div>
            <div className="bg-white rounded-2xl border border-emerald-200 p-4">
              <div className="text-[10px] font-bold uppercase text-emerald-600">Printable Labels</div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-1">{totalSelectedLabels}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-400">
                <span>Sheet Config</span>
                <span className="text-slate-700">
                  A4 · {sheetRows}R × {sheetCols}C ({sheetRows * sheetCols}/pg)
                </span>
              </div>
              <button
                disabled={selectedProducts.length === 0}
                onClick={() => setShowPrintSheet(true)}
                className="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Configure &amp; Print Sheet
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by product name, barcode number, category, or brand..."
                  className="w-full pl-10 pr-4 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={items.length > 0 && items.every((p: any) => selectedIds[p.id])}
                  onChange={(e) => {
                    const next: Record<string, boolean> = {};
                    if (e.target.checked) items.forEach((p: any) => (next[p.id] = true));
                    setSelectedIds(next);
                  }}
                  className="w-4 h-4 accent-indigo-600"
                />
                Select All on Page ({items.length})
              </label>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3 text-center">Select</th>
                    <th className="px-4 py-3 text-left">Product &amp; Brand / Category</th>
                    <th className="px-4 py-3 text-left">Barcode Preview</th>
                    <th className="px-4 py-3 text-left">Price &amp; Secret Cipher</th>
                    <th className="px-4 py-3 text-right">Stock</th>
                    <th className="px-4 py-3 text-center">Label Print Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((p: any) => {
                    const cipherVal = cipherOverride[p.id] ?? p.costCode ?? encodeCipher(p.costPrice, settings?.cipherMap);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedIds[p.id])}
                            onChange={(e) => setSelectedIds({ ...selectedIds, [p.id]: e.target.checked })}
                            className="w-4 h-4 accent-indigo-600"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{p.name}</div>
                          <div className="flex items-center gap-1.5 mt-1">
                            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">{p.brand}</span>
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">{p.category}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <BarcodeSvg value={p.barcode} height={30} />
                          {p.unitBarcodes?.length > 1 && (
                            <div className="text-[10px] text-indigo-600 font-semibold mt-0.5">
                              {p.unitBarcodes.length} Unit Barcodes ({p.unitBarcodes[0]} ... {p.unitBarcodes[p.unitBarcodes.length - 1]})
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900 mb-1">{formatPKR(p.price, currency)}</div>
                          <div className="inline-flex items-center gap-1 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
                            <span className="text-[9px] font-extrabold text-amber-700">CIPHER:</span>
                            <input
                              value={cipherVal}
                              onChange={(e) => setCipherOverride({ ...cipherOverride, [p.id]: e.target.value.toUpperCase() })}
                              className="w-20 bg-white border border-amber-300 rounded px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-900"
                            />
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-slate-800">{p.stock} units</td>
                        <td className="px-4 py-3 text-center">
                          <input
                            type="number"
                            min={1}
                            value={labelQtyMap[p.id] ?? Math.max(1, Math.round(p.stock || 1))}
                            onChange={(e) => setLabelQtyMap({ ...labelQtyMap, [p.id]: Math.max(1, Number(e.target.value)) })}
                            className="w-16 text-center py-1.5 border border-slate-200 rounded-lg font-bold"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Quick Edit Product Modal */}
      {editingProd && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Edit Product</h3>
              <button onClick={() => setEditingProd(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="font-bold text-slate-600">Product Name</label>
                <input
                  value={editingProd.name}
                  onChange={(e) => setEditingProd({ ...editingProd, name: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">Cost Price ({currency})</label>
                <input
                  type="number"
                  value={editingProd.costPrice}
                  onChange={(e) => setEditingProd({ ...editingProd, costPrice: Number(e.target.value) })}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">Selling Price ({currency})</label>
                <input
                  type="number"
                  value={editingProd.price}
                  onChange={(e) => setEditingProd({ ...editingProd, price: Number(e.target.value) })}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">Primary Barcode</label>
                <input
                  value={editingProd.barcode}
                  onChange={(e) => setEditingProd({ ...editingProd, barcode: e.target.value, isNonBarcode: !e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl text-sm font-mono"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">Secret Cipher Code</label>
                <input
                  value={editingProd.customCostCode || editingProd.costCode}
                  onChange={(e) => setEditingProd({ ...editingProd, customCostCode: e.target.value.toUpperCase() })}
                  className="w-full mt-1 px-3 py-2 border border-amber-300 bg-amber-50 rounded-xl text-sm font-mono font-bold"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setEditingProd(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold cursor-pointer">
                Cancel
              </button>
              <button
                onClick={() =>
                  updateProd.mutate({
                    id: editingProd.id,
                    payload: {
                      name: editingProd.name,
                      costPrice: editingProd.costPrice,
                      price: editingProd.price,
                      barcode: editingProd.barcode,
                      isNonBarcode: editingProd.isNonBarcode,
                      costCode: editingProd.customCostCode,
                    },
                  })
                }
                className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* A4 Barcode Sticker Sheet Print Modal */}
      {showPrintSheet && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden my-auto">
            <div className="no-print px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
              <div className="flex items-center gap-3 text-xs font-bold text-slate-700">
                <span>A4 Sticker Sheet ({printableLabels.length} labels)</span>
                <label>Rows:</label>
                <input type="number" min={1} max={12} value={sheetRows} onChange={(e) => setSheetRows(Number(e.target.value))} className="w-14 px-2 py-1 border rounded-lg text-center" />
                <label>Cols:</label>
                <input type="number" min={1} max={6} value={sheetCols} onChange={(e) => setSheetCols(Number(e.target.value))} className="w-14 px-2 py-1 border rounded-lg text-center" />
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-4 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print A4 Sheet
                </button>
                <button onClick={() => setShowPrintSheet(false)} className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-6 max-h-[75vh] overflow-y-auto bg-slate-100">
              <div
                id="print-area"
                style={{ gridTemplateColumns: `repeat(${sheetCols}, minmax(0, 1fr))` }}
                className="grid gap-3 bg-white p-5 rounded-xl"
              >
                {printableLabels.map((lbl, idx) => (
                  <div key={idx} className="border border-dashed border-slate-300 rounded-lg p-3 text-center flex flex-col items-center justify-between">
                    <div className="text-[10px] font-extrabold text-slate-900 line-clamp-1">{lbl.name}</div>
                    <div className="my-1">
                      <BarcodeSvg value={lbl.code} height={32} />
                    </div>
                    <div className="w-full flex items-center justify-between text-[10px] font-bold pt-1 border-t border-slate-100">
                      <span className="text-slate-900">{formatPKR(lbl.price, currency)}</span>
                      {lbl.cipher && <span className="font-mono text-amber-800">{lbl.cipher}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
