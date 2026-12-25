import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  FileSpreadsheet,
  Plus,
  History,
  Printer,
  Eye,
  ShoppingCart,
  Trash2,
  Save,
  RotateCcw,
} from 'lucide-react';
import { api, formatPKR } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

export function QuotationsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { settings, setPrintJob, loadCartFromQuotation } = useAppStore();
  const currency = settings?.currency || 'PKR';

  const tab = location.pathname.endsWith('/history') ? 'history' : 'new';

  const today = new Date().toISOString().slice(0, 10);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [quoteDate, setQuoteDate] = useState(today);
  const [validityDays, setValidityDays] = useState(settings?.quotationDefaultValidityDays || 3);
  const [taxPercent, setTaxPercent] = useState(0);
  const [terms, setTerms] = useState(
    settings?.quotationTermsConditions ||
      '1. Prices quoted are valid for the period specified above.\n2. Stock availability is subject to physical verification upon order placement.\n3. This document is a proforma quotation and not a final tax invoice.'
  );
  const [notes, setNotes] = useState('');
  const [prodSearch, setProdSearch] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const validUntil = (() => {
    const d = new Date(`${quoteDate}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + validityDays);
    return d.toISOString().slice(0, 10);
  })();

  const { data: prodResults } = useQuery({
    queryKey: ['quote-prod-search', prodSearch],
    queryFn: () => api(`/api/products?search=${encodeURIComponent(prodSearch)}&limit=8`),
    enabled: tab === 'new' && prodSearch.trim().length >= 2,
  });

  const { data: quotesData } = useQuery({
    queryKey: ['quotations', search, statusFilter],
    queryFn: () => api(`/api/operations/quotations?search=${encodeURIComponent(search)}&status=${statusFilter}`),
  });

  const saveQuote = useMutation({
    mutationFn: (payload: any) => api('/api/operations/quotations', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['quotations'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      alert(`Quotation ${res.quotationNumber} saved to ledger!`);
      setItems([]);
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
    },
  });

  const updateQuoteStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api(`/api/operations/quotations/${id}`, { method: 'PUT', body: JSON.stringify({ status }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['quotations'] }),
  });

  const deleteQuote = useMutation({
    mutationFn: (id: string) => api(`/api/operations/quotations/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['quotations'] }),
  });

  const subtotal = items.reduce((a, i) => a + Number(i.quantity || 1) * Number(i.unitPrice || 0), 0);
  const discountTotal = items.reduce((a, i) => a + Number(i.discountAmount || 0), 0);
  const taxable = Math.max(0, subtotal - discountTotal);
  const taxAmount = Number(((taxable * taxPercent) / 100).toFixed(2));
  const totalEstimate = taxable + taxAmount;

  const previewDraft = () => {
    setPrintJob({
      kind: 'a5-quotation',
      data: {
        quotationNumber: 'DRAFT-A5',
        date: quoteDate,
        validUntil,
        customerName: customerName || 'Valued Customer',
        customerPhone,
        items,
        subtotal,
        discountTotal,
        taxPercent,
        taxAmount,
        totalAmount: totalEstimate,
        termsAndConditions: terms,
      },
    });
  };

  const handleConvertToPOS = (q: any) => {
    const cartItems = (q.items || []).map((it: any, i: number) => ({
      key: `qt-${q.id}-${i}`,
      productId: it.productId || null,
      productName: it.productName,
      barcode: it.barcode || '',
      selectedBarcodes: [],
      availableSerials: [],
      quantity: Number(it.quantity || 1),
      maxStock: 999,
      costPrice: 0,
      actualPrice: Number(it.unitPrice || 0),
      sellingPrice: Number(it.unitPrice || 0),
      discountAmount: Number(it.discountAmount || 0),
      haveWarranty: false,
      warrantyPeriodType: 'year',
      warrantyPeriodValue: 0,
    }));
    loadCartFromQuotation(cartItems, { name: q.customerName, phone: q.customerPhone });
    updateQuoteStatus.mutate({ id: q.id, status: 'Converted' });
    navigate('/pos');
  };

  const kpis = quotesData?.kpis || {};

  return (
    <div className="space-y-6">
      {/* Header (Screenshot #7) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Quotation &amp; Price Estimates</h1>
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold">کوٹیشن ماڈیول</span>
            </div>
            <p className="text-sm text-slate-500">Official A5 quotations without touching or deducting store inventory stock</p>
          </div>
        </div>
        <div className="flex gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200">
          <button
            onClick={() => navigate('/quotations/new')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              tab === 'new' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Plus className="w-3.5 h-3.5" /> New Quotation
          </button>
          <button
            onClick={() => navigate('/quotations/history')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              tab === 'history' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <History className="w-3.5 h-3.5" /> History / Ledger ({kpis.totalQuotations ?? 0})
          </button>
        </div>
      </div>

      {tab === 'new' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-8 space-y-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Customer Name *</label>
                <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="e.g. Tariq Mehmood" className="w-full px-3 py-2 text-sm border rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Customer Phone / Number</label>
                <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="e.g. 03001234567" className="w-full px-3 py-2 text-sm border rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Quotation Date</label>
                <input type="date" value={quoteDate} onChange={(e) => setQuoteDate(e.target.value)} className="w-full px-3 py-2 text-sm border rounded-xl" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-600 mb-1">Customer Address / City (Optional)</label>
                <input value={customerAddress} onChange={(e) => setCustomerAddress(e.target.value)} placeholder="e.g. Shop #12, Nishtar Road, Karachi" className="w-full px-3 py-2 text-sm border rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Validity Period</label>
                <select value={validityDays} onChange={(e) => setValidityDays(Number(e.target.value))} className="w-full px-3 py-2 text-sm border rounded-xl bg-white">
                  <option value={3}>3 Days (Valid until {validUntil})</option>
                  <option value={7}>7 Days</option>
                  <option value={15}>15 Days</option>
                  <option value={30}>30 Days</option>
                </select>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-slate-900 text-sm">Products &amp; Items (پروڈکٹس درج کریں)</div>
                <button
                  type="button"
                  onClick={() =>
                    setItems([...items, { productName: 'Custom Equipment / Installation', quantity: 1, unitPrice: 0, discountAmount: 0 }])
                  }
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                >
                  + Add New / Custom Product
                </button>
              </div>

              <div className="relative">
                <input
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  placeholder="Search existing store products by name, barcode, brand, category..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
                {prodResults?.items?.length > 0 && prodSearch.trim().length >= 2 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white rounded-xl shadow-xl border border-slate-200 z-30 max-h-60 overflow-y-auto">
                    {prodResults.items.map((p: any) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setItems([
                            ...items,
                            { productId: p.id, productName: p.name, barcode: p.barcode, quantity: 1, unitPrice: p.price, discountAmount: 0 },
                          ]);
                          setProdSearch('');
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-indigo-50 flex justify-between text-xs border-b last:border-0 cursor-pointer"
                      >
                        <span className="font-bold text-slate-900">{p.name}</span>
                        <span className="font-bold text-indigo-700">{formatPKR(p.price, currency)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-3 py-2 text-left">#</th>
                      <th className="px-3 py-2 text-left">Item Description</th>
                      <th className="px-3 py-2 text-center">Qty</th>
                      <th className="px-3 py-2 text-right">Unit Rate</th>
                      <th className="px-3 py-2 text-right">Disc / Item</th>
                      <th className="px-3 py-2 text-right">Total</th>
                      <th className="px-3 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                          No products added to this quotation yet.
                        </td>
                      </tr>
                    ) : (
                      items.map((it, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2">{idx + 1}</td>
                          <td className="px-3 py-2">
                            <input
                              value={it.productName}
                              onChange={(e) => {
                                const next = [...items];
                                next[idx].productName = e.target.value;
                                setItems(next);
                              }}
                              className="w-full px-2 py-1 border rounded-lg font-semibold"
                            />
                          </td>
                          <td className="px-3 py-2 text-center">
                            <input
                              type="number"
                              min={1}
                              value={it.quantity}
                              onChange={(e) => {
                                const next = [...items];
                                next[idx].quantity = Math.max(1, Number(e.target.value));
                                setItems(next);
                              }}
                              className="w-16 text-center py-1 border rounded-lg font-bold"
                            />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <input
                              type="number"
                              value={it.unitPrice}
                              onChange={(e) => {
                                const next = [...items];
                                next[idx].unitPrice = Number(e.target.value);
                                setItems(next);
                              }}
                              className="w-24 text-right px-2 py-1 border rounded-lg font-bold"
                            />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <input
                              type="number"
                              value={it.discountAmount}
                              onChange={(e) => {
                                const next = [...items];
                                next[idx].discountAmount = Number(e.target.value);
                                setItems(next);
                              }}
                              className="w-20 text-right px-2 py-1 border rounded-lg"
                            />
                          </td>
                          <td className="px-3 py-2 text-right font-extrabold text-indigo-700 tabular-nums">
                            {formatPKR(Math.max(0, it.quantity * it.unitPrice - it.discountAmount), currency)}
                          </td>
                          <td className="px-3 py-2">
                            <button onClick={() => setItems(items.filter((_, i) => i !== idx))} className="text-rose-500 cursor-pointer">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Quotation Terms &amp; Conditions</label>
                <textarea rows={4} value={terms} onChange={(e) => setTerms(e.target.value)} className="w-full px-3 py-2 text-xs border rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Client / Quotation Notes (Optional)</label>
                <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Free home delivery included if approved within 3 days." className="w-full px-3 py-2 text-xs border rounded-xl" />
              </div>
            </div>
          </div>

          {/* Right Summary & Actions Card */}
          <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 sticky top-4">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-slate-900 text-sm">Summary &amp; Actions</span>
              <span className="text-xs text-slate-500">{items.length} item(s)</span>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between"><span>Subtotal:</span><strong className="tabular-nums">{formatPKR(subtotal, currency)}</strong></div>
              <div className="flex justify-between text-emerald-700"><span>Discount Total:</span><strong>-{formatPKR(discountTotal, currency)}</strong></div>
              <div className="flex items-center justify-between">
                <span>Tax %:</span>
                <input type="number" value={taxPercent} onChange={(e) => setTaxPercent(Number(e.target.value))} className="w-20 text-right px-2 py-1 border rounded-lg font-bold" />
              </div>
              <div className="flex justify-between items-center pt-3 border-t border-slate-200">
                <span className="text-sm font-extrabold">Total Estimate:</span>
                <span className="text-xl font-extrabold text-indigo-700 tabular-nums">{formatPKR(totalEstimate, currency)}</span>
              </div>
            </div>
            <div className="space-y-2 pt-2">
              <button onClick={previewDraft} className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
                <Printer className="w-4 h-4" /> Print Quotation (A5)
              </button>
              <button onClick={previewDraft} className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
                <Eye className="w-4 h-4" /> Preview A5 Layout
              </button>
              <button
                disabled={!customerName.trim() || items.length === 0 || saveQuote.isPending}
                onClick={() =>
                  saveQuote.mutate({
                    customerName,
                    customerPhone,
                    customerAddress,
                    date: quoteDate,
                    validUntil,
                    taxPercent,
                    termsAndConditions: terms,
                    notes,
                    items: items.map((it) => ({
                      ...it,
                      totalPrice: Math.max(0, it.quantity * it.unitPrice - it.discountAmount),
                      finalPrice: Math.max(0, it.quantity * it.unitPrice - it.discountAmount),
                    })),
                  })
                }
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" /> Save to History / Ledger
              </button>
              <button onClick={() => { setItems([]); setCustomerName(''); setCustomerPhone(''); }} className="w-full py-2 text-xs text-slate-400 hover:text-rose-600 flex items-center justify-center gap-1 cursor-pointer">
                <RotateCcw className="w-3.5 h-3.5" /> Reset Form
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[10px] font-bold uppercase text-slate-400">Total Quotations</div>
              <div className="text-2xl font-extrabold mt-1">{kpis.totalQuotations ?? 0}</div>
            </div>
            <div className="bg-white rounded-2xl border border-indigo-200 p-4">
              <div className="text-[10px] font-bold uppercase text-indigo-500">Total Quoted Value</div>
              <div className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">{formatPKR(kpis.totalQuotedValue, currency)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-emerald-200 p-4">
              <div className="text-[10px] font-bold uppercase text-emerald-600">Approved / Converted</div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-1">{kpis.approvedConverted ?? 0}</div>
            </div>
            <div className="bg-white rounded-2xl border border-amber-200 p-4">
              <div className="text-[10px] font-bold uppercase text-amber-600">Open / Pending</div>
              <div className="text-2xl font-extrabold text-amber-700 mt-1">{kpis.openPending ?? 0}</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search history by customer name, phone, or quotation #..." className="flex-1 min-w-[220px] px-3 py-2 text-xs border rounded-xl" />
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 text-xs border rounded-xl bg-white">
                <option value="All">All Statuses</option>
                <option value="Draft">Draft</option>
                <option value="Approved">Approved</option>
                <option value="Converted">Converted</option>
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3 text-left">Ref #</th>
                    <th className="px-4 py-3 text-left">Customer Details</th>
                    <th className="px-4 py-3 text-left">Date / Valid Until</th>
                    <th className="px-4 py-3 text-left">Items Summary</th>
                    <th className="px-4 py-3 text-right">Total Amount</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(quotesData?.items || []).map((q: any) => (
                    <tr key={q.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-bold text-indigo-700">#{q.quotationNumber}</td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{q.customerName}</div>
                        <div className="text-[10px] text-slate-500">{q.customerPhone}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div>{q.date}</div>
                        <div className="text-[10px] text-slate-400">Until: {q.validUntil}</div>
                      </td>
                      <td className="px-4 py-3 max-w-xs truncate text-slate-600">
                        {(q.items || []).map((i: any) => i.productName).join(', ')} ({q.items?.length || 0} product(s))
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold tabular-nums">{formatPKR(q.totalAmount, currency)}</td>
                      <td className="px-4 py-3 text-center">
                        <select
                          value={q.status}
                          onChange={(e) => updateQuoteStatus.mutate({ id: q.id, status: e.target.value })}
                          className="px-2 py-1 rounded-lg border text-[11px] font-bold bg-white"
                        >
                          <option value="Draft">Draft</option>
                          <option value="Approved">Approved</option>
                          <option value="Converted">Converted</option>
                          <option value="Expired">Expired</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button onClick={() => setPrintJob({ kind: 'a5-quotation', data: q })} className="p-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 text-indigo-700 cursor-pointer" title="Preview / Print A5">
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => handleConvertToPOS(q)} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer" title="Convert to POS Sale">
                            <ShoppingCart className="w-3 h-3" /> POS
                          </button>
                          <button onClick={() => deleteQuote.mutate(q.id)} className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
