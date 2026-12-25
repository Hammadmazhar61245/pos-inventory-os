import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Truck,
  Plus,
  History,
  BookOpen,
  Building2,
  CreditCard,
  Download,
  RotateCcw,
  FileText,
  Trash2,
  CheckCircle2,
  X,
  ScanBarcode,
} from 'lucide-react';
import { api, exportTablePDF, formatPKR, getDateRangePreset } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

export function PurchasingPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { settings, setPrintJob } = useAppStore();
  const currency = settings?.currency || 'PKR';

  const tab = location.pathname.endsWith('/history')
    ? 'history'
    : location.pathname.endsWith('/ledger')
      ? 'ledger'
      : location.pathname.endsWith('/suppliers')
        ? 'suppliers'
        : location.pathname.endsWith('/payments')
          ? 'payments'
          : 'new';

  // New Purchase form state
  const [billNumber, setBillNumber] = useState('');
  const [builtyNumber, setBuiltyNumber] = useState('');
  const [builtyCompany, setBuiltyCompany] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [supplierId, setSupplierId] = useState('');
  const [prodSearch, setProdSearch] = useState('');
  const [orderItems, setOrderItems] = useState<any[]>([]);
  const [payMethod, setPayMethod] = useState('Credit');
  const [paidAmount, setPaidAmount] = useState(0);
  const [bankAccountId, setBankAccountId] = useState('');
  const [notes, setNotes] = useState('');

  // History / Ledger filters
  const [search, setSearch] = useState('');
  const [filterSup, setFilterSup] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [ledgerPreset, setLedgerPreset] = useState('All Time');
  const [ledgerType, setLedgerType] = useState('all');

  // Add Supplier modal
  const [supModal, setSupModal] = useState(false);
  const [supForm, setSupForm] = useState({ name: '', brandName: '', phone: '', address: '', openingBalance: 0, openingBalanceType: 'None' });

  // Supplier Payment form
  const [payTab, setPayTab] = useState<'record' | 'history'>('record');
  const [spForm, setSpForm] = useState({
    supplierId: '',
    amount: 0,
    date: new Date().toISOString().slice(0, 10),
    paymentTime: new Date().toTimeString().slice(0, 5),
    paymentMethod: 'Cash',
    bankAccountId: '',
    referenceNumber: '',
    chequeDate: '',
    notes: '',
  });
  const [msg, setMsg] = useState('');

  const { data: supData } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => api('/api/purchasing/suppliers?includeArchived=false'),
  });
  const { data: bankData } = useQuery({ queryKey: ['banks-purchasing'], queryFn: () => api('/api/accounts/banks') });
  const { data: searchProds } = useQuery({
    queryKey: ['purchasing-prod-search', prodSearch],
    queryFn: () => api(`/api/products?search=${encodeURIComponent(prodSearch)}&limit=8`),
    enabled: tab === 'new' && prodSearch.trim().length >= 2,
  });
  const { data: orders = [] } = useQuery({
    queryKey: ['purchase-orders', search, filterSup, filterStatus],
    queryFn: () =>
      api(`/api/purchasing/orders?search=${encodeURIComponent(search)}&supplierId=${filterSup}&status=${filterStatus}`),
    enabled: tab === 'history',
  });

  const ledgerRange = getDateRangePreset(ledgerPreset);
  const { data: ledgerData } = useQuery({
    queryKey: ['purchase-ledger', filterSup, ledgerType, search, ledgerPreset],
    queryFn: () =>
      api(
        `/api/purchasing/ledger?supplierId=${filterSup}&type=${encodeURIComponent(ledgerType)}&search=${encodeURIComponent(search)}&startDate=${ledgerRange.startDate}&endDate=${ledgerRange.endDate}`
      ),
    enabled: tab === 'ledger',
  });
  const { data: paymentsData } = useQuery({
    queryKey: ['supplier-payments'],
    queryFn: () => api('/api/purchasing/payments'),
    enabled: tab === 'payments',
  });

  const suppliers = supData?.items || [];
  const kpis = supData?.kpis || {};
  const accounts = bankData?.accounts || [];

  const notify = (text: string) => {
    setMsg(text);
    setTimeout(() => setMsg(''), 3000);
  };

  const savePurchase = useMutation({
    mutationFn: (payload: any) => api('/api/purchasing/orders', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (res) => {
      setOrderItems([]);
      setBillNumber('');
      setBuiltyNumber('');
      setBuiltyCompany('');
      setPaidAmount(0);
      setNotes('');
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      qc.invalidateQueries({ queryKey: ['purchase-ledger'] });
      qc.invalidateQueries({ queryKey: ['suppliers'] });
      qc.invalidateQueries({ queryKey: ['products'] });
      notify(`Purchase ${res.purchaseNumber} saved and inventory updated!`);
    },
  });

  const returnPurchase = useMutation({
    mutationFn: (id: string) => api(`/api/purchasing/orders/${id}/return`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      qc.invalidateQueries({ queryKey: ['purchase-ledger'] });
      qc.invalidateQueries({ queryKey: ['suppliers'] });
      notify('Purchase returned and stock deducted.');
    },
  });

  const createSupplier = useMutation({
    mutationFn: (payload: any) => api('/api/purchasing/suppliers', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      setSupModal(false);
      setSupForm({ name: '', brandName: '', phone: '', address: '', openingBalance: 0, openingBalanceType: 'None' });
      qc.invalidateQueries({ queryKey: ['suppliers'] });
      notify('Supplier created.');
    },
  });

  const saveSupplierPayment = useMutation({
    mutationFn: (payload: any) => api('/api/purchasing/payments', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (res) => {
      setSpForm({ ...spForm, amount: 0, notes: '', referenceNumber: '' });
      qc.invalidateQueries({ queryKey: ['supplier-payments'] });
      qc.invalidateQueries({ queryKey: ['suppliers'] });
      qc.invalidateQueries({ queryKey: ['purchase-ledger'] });
      notify(`Voucher ${res.voucherNumber} recorded for ${res.supplierName}!`);
    },
    onError: (err: any) => alert(err.message),
  });

  const orderTotal = orderItems.reduce((a, i) => a + Number(i.quantity || 1) * Number(i.costPrice || 0), 0);
  const orderUnits = orderItems.reduce((a, i) => a + Number(i.quantity || 0), 0);
  const selectedSpSup = suppliers.find((s: any) => s.id === (spForm.supplierId || suppliers[0]?.id));

  return (
    <div className="space-y-6">
      {/* Header + Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Purchasing &amp; Supplier Management</h1>
            <p className="text-sm text-slate-500">Manage vendor intakes, builty logistics, credit balances, and supplier vouchers</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-xs">
          {[
            { key: 'new', label: '+ New Purchase', to: '/purchasing/new', icon: Plus },
            { key: 'history', label: 'Purchase History', to: '/purchasing/history', icon: History },
            { key: 'ledger', label: 'Purchase Ledger', to: '/purchasing/ledger', icon: BookOpen },
            { key: 'suppliers', label: 'Suppliers & Balances', to: '/purchasing/suppliers', icon: Building2 },
            { key: 'payments', label: 'Supplier Payments', to: '/purchasing/payments', icon: CreditCard },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                onClick={() => navigate(t.to)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  tab === t.key ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {msg}
        </div>
      )}

      {/* Top 4 KPI Cards (shown on History, Suppliers, Payments) */}
      {(tab === 'history' || tab === 'suppliers' || tab === 'payments') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <div className="text-[10px] font-bold uppercase text-slate-400">Total Suppliers</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{kpis.totalSuppliers ?? 0}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Synced with brand catalog</div>
          </div>
          <div className="bg-white rounded-2xl border border-rose-200 p-5">
            <div className="text-[10px] font-bold uppercase text-rose-500">Payable (Credit) Balance</div>
            <div className="text-2xl font-extrabold text-rose-600 mt-1 tabular-nums">{formatPKR(kpis.payableTotal, currency)}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Owed to active suppliers</div>
          </div>
          <div className="bg-white rounded-2xl border border-emerald-200 p-5">
            <div className="text-[10px] font-bold uppercase text-emerald-600">Advance (Debit) Balance</div>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">{formatPKR(kpis.advanceTotal, currency)}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Prepaid / supplier owes us</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <div className="text-[10px] font-bold uppercase text-slate-400">Total Purchases</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{kpis.totalPurchasesCount ?? 0} Records</div>
            <div className="text-[11px] font-bold text-indigo-600 mt-0.5">{formatPKR(kpis.totalPurchasesValue, currency)}</div>
          </div>
        </div>
      )}

      {/* ==================== TAB 1: NEW PURCHASE ==================== */}
      {tab === 'new' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">New Purchase Intake</h2>
            <p className="text-xs text-slate-500">Record inventory reception with supplier bill, builty cargo info, serial intake &amp; payment tracking</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Supplier Bill No.</label>
              <input value={billNumber} onChange={(e) => setBillNumber(e.target.value)} placeholder="e.g. BILL-8492" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Builty Number</label>
              <input value={builtyNumber} onChange={(e) => setBuiltyNumber(e.target.value)} placeholder="e.g. BL-7821" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Builty Company</label>
              <input value={builtyCompany} onChange={(e) => setBuiltyCompany(e.target.value)} placeholder="e.g. TCS / Asia Cargo" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Purchase Date</label>
              <input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-bold uppercase text-slate-500">1. Select Supplier / Company *</label>
                <button type="button" onClick={() => setSupModal(true)} className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer">
                  + New Supplier
                </button>
              </div>
              <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white">
                <option value="">-- Select Supplier --</option>
                {suppliers.map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.payableBalance > 0 ? `Payable ${formatPKR(s.payableBalance)}` : 'Settled'})
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-bold uppercase text-slate-500">2. Search &amp; Add Products *</label>
                <button type="button" onClick={() => navigate('/products/add')} className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer">
                  + Add New Product to Catalog
                </button>
              </div>
              <div className="relative">
                <ScanBarcode className="w-4 h-4 text-indigo-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  placeholder="Scan barcode OR type to search equipment..."
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-indigo-200 rounded-xl"
                />
              </div>
              {searchProds?.items?.length > 0 && prodSearch.trim().length >= 2 && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white rounded-xl shadow-xl border border-slate-200 z-30 max-h-60 overflow-y-auto">
                  {searchProds.items.map((p: any) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setOrderItems([
                          ...orderItems,
                          {
                            productId: p.id,
                            productName: p.name,
                            brand: p.brand,
                            category: p.category,
                            barcode: p.barcode,
                            quantity: 1,
                            costPrice: p.costPrice,
                            sellingPrice: p.price,
                            serialsText: '',
                          },
                        ]);
                        setProdSearch('');
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-indigo-50 flex items-center justify-between text-xs border-b border-slate-100 last:border-0 cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-slate-900">{p.name}</div>
                        <div className="text-[10px] text-slate-500">{p.brand} · Cost: {formatPKR(p.costPrice, currency)}</div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 font-bold">+ Add</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Order Items Table */}
          <div className="rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
              Products in This Order ({orderItems.length} items, {orderUnits} units)
            </div>
            {orderItems.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">
                No products added yet. Search or scan equipment above to add items to this purchase intake.
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-slate-50/50 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-3 py-2 text-left">Product</th>
                    <th className="px-3 py-2 text-center">Qty</th>
                    <th className="px-3 py-2 text-right">Unit Cost</th>
                    <th className="px-3 py-2 text-left">Unit Serials (Optional, comma separated)</th>
                    <th className="px-3 py-2 text-right">Total</th>
                    <th className="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orderItems.map((it, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2.5 font-bold text-slate-900">{it.productName}</td>
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="number"
                          min={1}
                          value={it.quantity}
                          onChange={(e) => {
                            const next = [...orderItems];
                            next[idx].quantity = Math.max(1, Number(e.target.value));
                            setOrderItems(next);
                          }}
                          className="w-16 text-center py-1 border rounded-lg font-bold"
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <input
                          type="number"
                          value={it.costPrice}
                          onChange={(e) => {
                            const next = [...orderItems];
                            next[idx].costPrice = Number(e.target.value);
                            setOrderItems(next);
                          }}
                          className="w-24 text-right px-2 py-1 border rounded-lg font-bold"
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          value={it.serialsText}
                          onChange={(e) => {
                            const next = [...orderItems];
                            next[idx].serialsText = e.target.value;
                            const count = e.target.value.split(',').map((s) => s.trim()).filter(Boolean).length;
                            if (count > 0) next[idx].quantity = count;
                            setOrderItems(next);
                          }}
                          placeholder="e.g. BW5437759, BW5438002"
                          className="w-full px-2.5 py-1 font-mono text-[11px] border rounded-lg"
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-indigo-700">
                        {formatPKR(it.quantity * it.costPrice, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button onClick={() => setOrderItems(orderItems.filter((_, i) => i !== idx))} className="text-rose-500 cursor-pointer">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Bottom 3-Column Payment & Notes Panel (Screenshot #25) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 pt-2">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="text-[10px] font-extrabold uppercase text-slate-500">Payment Method (Default: Credit)</div>
              <div className="grid grid-cols-2 gap-2">
                {['Credit', 'Cash', 'Cheque', 'Online'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPayMethod(m)}
                    className={`py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      payMethod === m ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {m === 'Credit' ? 'Credit (Payable)' : m === 'Online' ? 'Online Bank' : m}
                  </button>
                ))}
              </div>
              {payMethod === 'Online' && (
                <select value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)} className="w-full px-2.5 py-2 text-xs bg-white border rounded-xl">
                  <option value="">Select Bank Account</option>
                  {accounts.map((a: any) => <option key={a.id} value={a.id}>{a.maskedLabel}</option>)}
                </select>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
              <div className="text-[10px] font-extrabold uppercase text-slate-500">Payment Calculation &amp; Balances</div>
              <div className="flex items-center justify-between">
                <span>Total Invoice:</span>
                <span className="font-extrabold text-slate-900">{formatPKR(orderTotal, currency)}</span>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-slate-600">Paid Amount</span>
                  <div className="flex gap-1">
                    <button type="button" onClick={() => setPaidAmount(orderTotal)} className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px] cursor-pointer">Full</button>
                    <button type="button" onClick={() => setPaidAmount(Math.round(orderTotal / 2))} className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-bold text-[10px] cursor-pointer">50%</button>
                    <button type="button" onClick={() => setPaidAmount(0)} className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 font-bold text-[10px] cursor-pointer">0 (Credit)</button>
                  </div>
                </div>
                <input
                  type="number"
                  min={0}
                  max={orderTotal}
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-white border border-emerald-300 rounded-xl font-bold"
                />
              </div>
              <div className="flex justify-between font-bold text-rose-600 pt-1">
                <span>Remaining Balance (Payable):</span>
                <span>{formatPKR(Math.max(0, orderTotal - paidAmount), currency)}</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-3">
              <div>
                <div className="text-[10px] font-extrabold uppercase text-slate-500 mb-1.5">Purchase Notes / Remarks</div>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Batch shipment details, supplier invoice number, or warranty remarks..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                />
              </div>
              <button
                type="button"
                disabled={orderItems.length === 0 || savePurchase.isPending}
                onClick={() =>
                  savePurchase.mutate({
                    supplierId: supplierId || suppliers[0]?.id,
                    billNumber,
                    builtyNumber,
                    builtyCompany,
                    purchaseDate,
                    paymentMethod: payMethod,
                    bankAccountId: payMethod === 'Online' ? bankAccountId : null,
                    paidAmount,
                    notes,
                    items: orderItems.map((it) => ({
                      ...it,
                      serialNumbers: String(it.serialsText || '')
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })),
                  })
                }
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer"
              >
                Confirm &amp; Save Purchase ({orderItems.length} items, {orderUnits} units)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: PURCHASE HISTORY ==================== */}
      {tab === 'history' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Purchase Order History</h2>
              <p className="text-xs text-slate-500">Audit all previous stock intakes, builty numbers, and supplier balances</p>
            </div>
            <button
              onClick={() =>
                exportTablePDF({
                  title: 'Purchase Order History',
                  shopName: settings?.shopName,
                  columns: ['PO #', 'Date', 'Supplier', 'Builty #', 'Total', 'Paid', 'Status'],
                  rows: orders.map((o: any) => [o.purchaseNumber, o.date, o.supplierName, o.builtyNumber || '-', formatPKR(o.totalAmount, currency), formatPKR(o.paidAmount, currency), o.paymentStatus]),
                  filename: 'purchase-history.pdf',
                })
              }
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Download Purchase Ledger (PDF)
            </button>
          </div>
          <div className="p-4 border-b border-slate-100 flex flex-wrap gap-2">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search PO #, bill, builty, product..." className="flex-1 min-w-[200px] px-3 py-2 text-xs border border-slate-200 rounded-xl" />
            <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
              <option value="all">All Statuses</option>
              <option value="Credit">Credit</option>
              <option value="Paid">Paid</option>
              <option value="Returned">Returned</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3 text-left">Purchase #</th>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-left">Supplier</th>
                  <th className="px-4 py-3 text-left">Builty # / Co.</th>
                  <th className="px-4 py-3 text-left">Product</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((o: any) => {
                  const first = o.items?.[0] || {};
                  const returned = o.paymentStatus === 'Returned';
                  return (
                    <tr key={o.id} className={returned ? 'bg-rose-50/40' : 'hover:bg-slate-50'}>
                      <td className="px-4 py-3">
                        <div className="font-bold text-indigo-700">{o.purchaseNumber}</div>
                        {o.billNumber && <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px] font-bold">Bill: {o.billNumber}</span>}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{o.date}</td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{o.supplierName}</div>
                        <div className="text-[10px] text-slate-400">{o.brandName}</div>
                      </td>
                      <td className="px-4 py-3">
                        {o.builtyNumber ? (
                          <div className="flex flex-wrap gap-1">
                            <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-700 font-mono text-[10px] font-bold">{o.builtyNumber}</span>
                            {o.builtyCompany && <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-700 text-[10px] font-bold">{o.builtyCompany}</span>}
                          </div>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">
                          {first.productName} {o.items?.length > 1 ? `(+${o.items.length - 1} items)` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold tabular-nums">{formatPKR(o.totalAmount, currency)}</td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-700 tabular-nums">{formatPKR(o.paidAmount, currency)}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          returned ? 'bg-rose-600 text-white' : o.paymentStatus === 'Paid' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                        }`}>
                          {o.paymentStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex gap-1.5">
                          <button
                            onClick={() => setPrintJob({ kind: 'purchase-slip', data: o })}
                            className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <FileText className="w-3 h-3" /> Slip
                          </button>
                          <button
                            disabled={returned}
                            onClick={() => {
                              if (confirm(`Return purchase ${o.purchaseNumber} to supplier?`)) returnPurchase.mutate(o.id);
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 disabled:opacity-40 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" /> {returned ? 'Returned' : 'Return'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: PURCHASE LEDGER ==================== */}
      {tab === 'ledger' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[10px] font-bold uppercase text-slate-400">Total Purchases (Bills)</div>
              <div className="text-xl font-extrabold text-sky-700 mt-1 tabular-nums">{formatPKR(ledgerData?.summary?.totalBills, currency)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-amber-200 p-4">
              <div className="text-[10px] font-bold uppercase text-amber-600">Purchase Returns</div>
              <div className="text-xl font-extrabold text-amber-700 mt-1 tabular-nums">{formatPKR(ledgerData?.summary?.totalReturns, currency)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-emerald-200 p-4">
              <div className="text-[10px] font-bold uppercase text-emerald-600">Payments Disbursed</div>
              <div className="text-xl font-extrabold text-emerald-700 mt-1 tabular-nums">{formatPKR(ledgerData?.summary?.totalPaid, currency)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-rose-200 p-4">
              <div className="text-[10px] font-bold uppercase text-rose-600">Net Balance / Payable</div>
              <div className="text-xl font-extrabold text-rose-700 mt-1 tabular-nums">{formatPKR(ledgerData?.summary?.netBalance, currency)}</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {['All Time', 'Today', 'Yesterday', 'This Week', 'This Month'].map((p) => (
                  <button key={p} onClick={() => setLedgerPreset(p)} className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${ledgerPreset === p ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                    {p}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <select value={ledgerType} onChange={(e) => setLedgerType(e.target.value)} className="px-3 py-1.5 text-xs border rounded-xl bg-white">
                  <option value="all">All Types</option>
                  <option value="Purchase Bill">Purchase Bill</option>
                  <option value="Purchase Return">Purchase Return</option>
                  <option value="Supplier Payment">Supplier Payment</option>
                </select>
                <button
                  onClick={() =>
                    exportTablePDF({
                      title: 'Unified Purchase Ledger',
                      shopName: settings?.shopName,
                      columns: ['#', 'Date', 'Type', 'Voucher #', 'Supplier', 'Bill (Dr)', 'Return (Cr)', 'Paid (Cr)'],
                      rows: (ledgerData?.items || []).map((e: any) => [e.index, e.date, e.type, e.voucherNumber, e.supplierName, e.billDebit, e.returnCredit, e.paymentCredit]),
                      filename: 'purchase-ledger.pdf',
                    })
                  }
                  className="px-3.5 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                >
                  Download PDF
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3 text-left">#</th>
                    <th className="px-4 py-3 text-left">Date</th>
                    <th className="px-4 py-3 text-left">Type</th>
                    <th className="px-4 py-3 text-left">Ref / Voucher #</th>
                    <th className="px-4 py-3 text-left">Supplier</th>
                    <th className="px-4 py-3 text-left">Particulars</th>
                    <th className="px-4 py-3 text-right">Bill (Dr)</th>
                    <th className="px-4 py-3 text-right">Return (Cr)</th>
                    <th className="px-4 py-3 text-right">Paid (Cr)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(ledgerData?.items || []).map((e: any) => (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 text-slate-400">{e.index}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">{e.date}</td>
                      <td className="px-4 py-2.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          e.type === 'Purchase Bill' ? 'bg-sky-50 text-sky-700' : e.type === 'Purchase Return' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'
                        }`}>
                          {e.type}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] font-bold text-slate-800">{e.voucherNumber}</td>
                      <td className="px-4 py-2.5 font-bold text-slate-900">{e.supplierName}</td>
                      <td className="px-4 py-2.5 text-slate-600 max-w-xs truncate">{e.particulars}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-sky-700 tabular-nums">{e.billDebit ? formatPKR(e.billDebit, currency) : '—'}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-amber-700 tabular-nums">{e.returnCredit ? formatPKR(e.returnCredit, currency) : '—'}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-emerald-700 tabular-nums">{e.paymentCredit ? formatPKR(e.paymentCredit, currency) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: SUPPLIERS & BALANCES ==================== */}
      {tab === 'suppliers' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Suppliers &amp; Accounts Payable Ledgers</h2>
              <p className="text-xs text-slate-500">Manage suppliers, opening balances, and real-time payables</p>
            </div>
            <button onClick={() => setSupModal(true)} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">
              + Add Supplier
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {suppliers.map((s: any) => (
              <div key={s.id} className="p-5 rounded-2xl border border-slate-200 space-y-3 bg-slate-50/40">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-extrabold text-slate-900 text-sm">{s.name}</div>
                    {s.brandName && <span className="inline-block mt-1 px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">{s.brandName}</span>}
                    {s.phone && <div className="text-xs text-slate-500 mt-1">{s.phone}</div>}
                  </div>
                </div>
                <div className="text-[11px] text-slate-500">
                  Opening Balance: <strong>{formatPKR(s.openingBalance, currency)}</strong> ({s.openingBalanceType})
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200 flex items-center justify-between">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Current Balance</div>
                    <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                      {formatPKR(Math.abs(s.netBalance), currency)}
                    </div>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                    s.payableBalance > 0 ? 'bg-rose-50 text-rose-700' : s.advanceBalance > 0 ? 'bg-sky-50 text-sky-700' : 'bg-emerald-50 text-emerald-700'
                  }`}>
                    {s.payableBalance > 0 ? 'Payable' : s.advanceBalance > 0 ? 'Advance' : 'Settled'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button onClick={() => { setFilterSup(s.id); navigate('/purchasing/ledger'); }} className="py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer">Ledger</button>
                  <button onClick={() => { setSpForm({ ...spForm, supplierId: s.id }); navigate('/purchasing/payments'); }} className="py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer">Payment</button>
                  <button onClick={() => { setSupplierId(s.id); navigate('/purchasing/new'); }} className="py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">Purchase</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== TAB 5: SUPPLIER PAYMENTS ==================== */}
      {tab === 'payments' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Supplier Payments &amp; Vouchers</h2>
              <p className="text-xs text-slate-500">Pay suppliers via Cash, Cheque, or Online Bank Accounts, auto-updating balances &amp; accounts ledger</p>
            </div>
            <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-bold">
              <button onClick={() => setPayTab('record')} className={`px-3.5 py-1.5 rounded-lg cursor-pointer ${payTab === 'record' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>Record Payment</button>
              <button onClick={() => setPayTab('history')} className={`px-3.5 py-1.5 rounded-lg cursor-pointer ${payTab === 'history' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>Payment History ({paymentsData?.items?.length ?? 0})</button>
            </div>
          </div>

          {payTab === 'record' ? (
            <div className="space-y-4 max-w-2xl">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Select Supplier / Brand *</label>
                  <select
                    value={spForm.supplierId || suppliers[0]?.id || ''}
                    onChange={(e) => setSpForm({ ...spForm, supplierId: e.target.value })}
                    className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    {suppliers.map((s: any) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Current Balance</div>
                    <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                      {formatPKR(Math.abs(selectedSpSup?.netBalance || 0), currency)}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                    {selectedSpSup?.payableBalance > 0 ? 'Payable' : 'Settled'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Payment Amount ({currency}) *</label>
                  <input type="number" value={spForm.amount} onChange={(e) => setSpForm({ ...spForm, amount: Number(e.target.value) })} className="w-full px-3 py-2.5 text-sm font-bold border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Payment Date *</label>
                  <input type="date" value={spForm.date} onChange={(e) => setSpForm({ ...spForm, date: e.target.value })} className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Payment Time</label>
                  <input type="time" value={spForm.paymentTime} onChange={(e) => setSpForm({ ...spForm, paymentTime: e.target.value })} className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl" />
                </div>
              </div>

              {/* Payment Method Cards with live available funds (Screenshot #31) */}
              <div className="grid grid-cols-3 gap-3">
                {[
                  { key: 'Cash', sub: `Avail: ${formatPKR(paymentsData?.funds?.cashAvailable, currency)}` },
                  { key: 'Cheque', sub: 'Cheque # & Date' },
                  { key: 'Online', sub: `Avail: ${formatPKR(paymentsData?.funds?.bankAvailable, currency)}` },
                ].map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setSpForm({ ...spForm, paymentMethod: m.key })}
                    className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                      spForm.paymentMethod === m.key ? 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-500/20' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="text-xs font-extrabold text-slate-900">{m.key === 'Online' ? 'Online Bank' : m.key}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{m.sub}</div>
                  </button>
                ))}
              </div>

              {spForm.paymentMethod === 'Online' && (
                <select value={spForm.bankAccountId} onChange={(e) => setSpForm({ ...spForm, bankAccountId: e.target.value })} className="w-full px-3 py-2.5 text-sm border rounded-xl bg-white">
                  <option value="">Select Bank Account</option>
                  {accounts.map((a: any) => <option key={a.id} value={a.id}>{a.maskedLabel}</option>)}
                </select>
              )}

              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs font-bold text-emerald-900">
                <span>AVAILABLE CASH IN DRAWER</span>
                <span className="text-base tabular-nums">{formatPKR(paymentsData?.funds?.cashAvailable, currency)}</span>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Payment Remarks / Notes</label>
                <input value={spForm.notes} onChange={(e) => setSpForm({ ...spForm, notes: e.target.value })} placeholder="e.g. Monthly settlement, clearing invoice..." className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl" />
              </div>

              <button
                type="button"
                onClick={() =>
                  saveSupplierPayment.mutate({
                    ...spForm,
                    supplierId: spForm.supplierId || suppliers[0]?.id,
                  })
                }
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" /> Confirm Supplier Payment &amp; Generate Voucher
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3 text-left">Voucher #</th>
                    <th className="px-4 py-3 text-left">Date</th>
                    <th className="px-4 py-3 text-left">Supplier</th>
                    <th className="px-4 py-3 text-left">Method</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(paymentsData?.items || []).map((p: any) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono font-bold text-indigo-700">{p.voucher_number}</td>
                      <td className="px-4 py-3">{p.date}</td>
                      <td className="px-4 py-3 font-bold text-slate-900">{p.supplier_name}</td>
                      <td className="px-4 py-3">{p.payment_method}</td>
                      <td className="px-4 py-3 text-right font-extrabold text-emerald-700">{formatPKR(p.amount, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add Supplier Modal */}
      {supModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Add New Supplier</h3>
              <button onClick={() => setSupModal(false)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <input placeholder="Supplier Name *" value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
              <input placeholder="Brands Supplied (e.g. HIKVISION, EZVIZ)" value={supForm.brandName} onChange={(e) => setSupForm({ ...supForm, brandName: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
              <input placeholder="Phone Number" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
              <input placeholder="Address / City" value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
              <div className="grid grid-cols-2 gap-2">
                <input type="number" placeholder="Opening Balance" value={supForm.openingBalance} onChange={(e) => setSupForm({ ...supForm, openingBalance: Number(e.target.value) })} className="px-3 py-2 border rounded-xl text-sm" />
                <select value={supForm.openingBalanceType} onChange={(e) => setSupForm({ ...supForm, openingBalanceType: e.target.value })} className="px-3 py-2 border rounded-xl text-sm bg-white">
                  <option value="None">None</option>
                  <option value="Credit">Credit (Payable)</option>
                  <option value="Debit">Debit (Advance)</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setSupModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer">Cancel</button>
              <button onClick={() => createSupplier.mutate(supForm)} className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">Save Supplier</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
