import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardCheck, Plus, History, CheckCircle2, Trash2, Printer, X } from 'lucide-react';
import { api, formatPKR } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

export function SecurityRegisterPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { settings, setPrintJob } = useAppStore();
  const currency = settings?.currency || 'PKR';

  const tab = location.pathname.endsWith('/history') ? 'history' : 'new';

  const [form, setForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    technicianName: 'Store Technician',
    notes: '',
  });
  const [prodSearch, setProdSearch] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  // Reconcile & Settle modal
  const [settleJob, setSettleJob] = useState<any>(null);
  const [reconcileItems, setReconcileItems] = useState<any[]>([]);
  const [settlePay, setSettlePay] = useState('Cash');
  const [settleDiscount, setSettleDiscount] = useState(0);

  const { data: secData } = useQuery({
    queryKey: ['security-register', search, statusFilter],
    queryFn: () => api(`/api/operations/security-register?search=${encodeURIComponent(search)}&status=${statusFilter}`),
  });

  const { data: prodResults } = useQuery({
    queryKey: ['sec-prod-search', prodSearch],
    queryFn: () => api(`/api/products?search=${encodeURIComponent(prodSearch)}&limit=8`),
    enabled: tab === 'new' && prodSearch.trim().length >= 2,
  });

  const createJob = useMutation({
    mutationFn: (payload: any) => api('/api/operations/security-register', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (res) => {
      setItems([]);
      setForm({ ...form, customerName: '', customerPhone: '', customerAddress: '', notes: '' });
      qc.invalidateQueries({ queryKey: ['security-register'] });
      qc.invalidateQueries({ queryKey: ['products'] });
      alert(`Security Register job ${res.registerNumber} dispatched!`);
      navigate('/security/history');
    },
  });

  const completeJob = useMutation({
    mutationFn: () =>
      api(`/api/operations/security-register/${settleJob.id}/settle`, {
        method: 'POST',
        body: JSON.stringify({ items: reconcileItems, paymentMethod: settlePay, discountTotal: settleDiscount }),
      }),
    onSuccess: (res) => {
      setSettleJob(null);
      qc.invalidateQueries({ queryKey: ['security-register'] });
      qc.invalidateQueries({ queryKey: ['sales'] });
      qc.invalidateQueries({ queryKey: ['products'] });
      alert(`Settled & Invoiced as ${res.invoiceNumber}!`);
    },
  });

  const deleteJob = useMutation({
    mutationFn: (id: string) => api(`/api/operations/security-register/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['security-register'] }),
  });

  const kpis = secData?.kpis || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Security Register</h1>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
                {kpis.pendingOnSite ?? 0} On-Site Pending
              </span>
            </div>
            <p className="text-sm text-slate-500">Dispatch camera packages for on-site estimation, reconcile returned equipment, and settle deferred bills</p>
          </div>
        </div>
        <div className="flex gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200">
          <button onClick={() => navigate('/security/new')} className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${tab === 'new' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
            <Plus className="w-3.5 h-3.5" /> New Entry (Dispatch)
          </button>
          <button onClick={() => navigate('/security/history')} className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${tab === 'history' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
            <History className="w-3.5 h-3.5" /> History &amp; Ledger ({kpis.pendingOnSite ?? 0})
          </button>
        </div>
      </div>

      {/* 4 KPI Cards (Screenshot #10) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[10px] font-bold uppercase text-slate-400">Total Registered</div>
          <div className="text-2xl font-extrabold mt-1">{kpis.totalRegistered ?? 0} Jobs</div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4">
          <div className="text-[10px] font-bold uppercase text-amber-600">Pending On-Site</div>
          <div className="text-2xl font-extrabold text-amber-700 mt-1">{kpis.pendingOnSite ?? 0} Active</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[10px] font-bold uppercase text-slate-400">Pending Goods Value</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{formatPKR(kpis.pendingGoodsValue, currency)}</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <div className="text-[10px] font-bold uppercase text-emerald-600">Completed &amp; Invoiced</div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">{formatPKR(kpis.completedInvoiced, currency)}</div>
        </div>
      </div>

      {tab === 'new' ? (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="font-bold text-xs uppercase tracking-wider text-slate-500">Customer &amp; Installation Site Details</div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Dispatch Date *</label>
                <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Client / Office Name *</label>
                <input value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} placeholder="Client name" className="w-full px-3 py-2 text-sm border rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Contact Phone</label>
                <input value={form.customerPhone} onChange={(e) => setForm({ ...form, customerPhone: e.target.value })} placeholder="0300..." className="w-full px-3 py-2 text-sm border rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Installation Site Address</label>
                <input value={form.customerAddress} onChange={(e) => setForm({ ...form, customerAddress: e.target.value })} placeholder="DHA / Multan / Site" className="w-full px-3 py-2 text-sm border rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Assigned Technician</label>
                <input value={form.technicianName} onChange={(e) => setForm({ ...form, technicianName: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-xl" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Instructions / Notes</label>
                <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-xl" />
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-xs uppercase tracking-wider text-slate-500">Equipment Dispatched for On-Site Installation</div>
              <button
                type="button"
                onClick={() =>
                  setItems([
                    ...items,
                    { productName: 'Wire / Connectors', barcode: '', costPrice: 0, unitPrice: 0, dispatchedQuantity: 1, isCustomAccessory: true },
                  ])
                }
                className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                + Custom Accessory (Cable/Connectors)
              </button>
            </div>

            <div className="relative">
              <input
                value={prodSearch}
                onChange={(e) => setProdSearch(e.target.value)}
                placeholder="Scan barcode with gun OR type product name..."
                className="w-full px-3.5 py-2.5 text-sm border border-indigo-200 rounded-xl"
              />
              {prodResults?.items?.length > 0 && prodSearch.trim().length >= 2 && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white rounded-xl shadow-xl border z-30 max-h-56 overflow-y-auto">
                  {prodResults.items.map((p: any) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setItems([
                          ...items,
                          { productId: p.id, productName: p.name, barcode: p.barcode, costPrice: p.costPrice, unitPrice: p.price, dispatchedQuantity: 1, isCustomAccessory: false },
                        ]);
                        setProdSearch('');
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-indigo-50 flex justify-between text-xs border-b last:border-0 cursor-pointer"
                    >
                      <span className="font-bold">{p.name}</span>
                      <span className="text-indigo-700 font-bold">{formatPKR(p.price, currency)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="overflow-x-auto border rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-3 py-2 text-left">Item Description</th>
                    <th className="px-3 py-2 text-right">Cost</th>
                    <th className="px-3 py-2 text-right">Sell Price</th>
                    <th className="px-3 py-2 text-center">Dispatched Qty</th>
                    <th className="px-3 py-2 text-right">Est. Total</th>
                    <th className="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2">
                        <input value={it.productName} onChange={(e) => { const n = [...items]; n[idx].productName = e.target.value; setItems(n); }} className="w-full px-2 py-1 border rounded-lg font-bold" />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <input type="number" value={it.costPrice} onChange={(e) => { const n = [...items]; n[idx].costPrice = Number(e.target.value); setItems(n); }} className="w-20 text-right px-2 py-1 border rounded-lg" />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <input type="number" value={it.unitPrice} onChange={(e) => { const n = [...items]; n[idx].unitPrice = Number(e.target.value); setItems(n); }} className="w-24 text-right px-2 py-1 border rounded-lg font-bold" />
                      </td>
                      <td className="px-3 py-2 text-center">
                        <input type="number" min={1} value={it.dispatchedQuantity} onChange={(e) => { const n = [...items]; n[idx].dispatchedQuantity = Math.max(1, Number(e.target.value)); setItems(n); }} className="w-16 text-center py-1 border rounded-lg font-bold" />
                      </td>
                      <td className="px-3 py-2 text-right font-extrabold text-indigo-700">{formatPKR(it.dispatchedQuantity * it.unitPrice, currency)}</td>
                      <td className="px-3 py-2"><button onClick={() => setItems(items.filter((_, i) => i !== idx))} className="text-rose-500 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <button
                disabled={!form.customerName.trim() || items.length === 0 || createJob.isPending}
                onClick={() => createJob.mutate({ ...form, items })}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer"
              >
                Dispatch Equipment to Site
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by Job #, client, phone, technician, or invoice..." className="flex-1 min-w-[220px] px-3 py-2 text-xs border rounded-xl" />
            <div className="flex gap-1.5">
              {['All', 'Pending', 'Completed'].map((st) => (
                <button key={st} onClick={() => setStatusFilter(st)} className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${statusFilter === st ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                  {st}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3 text-left">Job / Reg #</th>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-left">Client &amp; Site</th>
                  <th className="px-4 py-3 text-left">Technician</th>
                  <th className="px-4 py-3 text-left">Items Breakdown</th>
                  <th className="px-4 py-3 text-right">Dispatched Val</th>
                  <th className="px-4 py-3 text-right">Billed Val</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(secData?.items || []).map((j: any) => (
                  <tr key={j.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-bold text-indigo-700">{j.registerNumber}</td>
                    <td className="px-4 py-3">{j.date}</td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{j.customerName}</div>
                      <div className="text-[10px] text-slate-500">{j.customerAddress || j.customerPhone}</div>
                    </td>
                    <td className="px-4 py-3">{j.technicianName}</td>
                    <td className="px-4 py-3 max-w-xs">
                      {(j.items || []).slice(0, 2).map((it: any, idx: number) => (
                        <div key={idx} className="text-[11px] truncate">
                          {it.dispatchedQuantity}× {it.productName}{' '}
                          <span className="text-emerald-600 font-semibold">({it.installedQuantity ?? it.dispatchedQuantity} installed)</span>
                        </div>
                      ))}
                    </td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">{formatPKR(j.dispatchedTotalAmount, currency)}</td>
                    <td className="px-4 py-3 text-right font-extrabold text-emerald-700 tabular-nums">
                      {j.status === 'Pending' ? <span className="text-slate-400 font-normal">Pending Install</span> : formatPKR(j.finalAmount, currency)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${j.status === 'Pending' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
                        {j.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {j.status === 'Pending' ? (
                          <button
                            onClick={() => {
                              setSettleJob(j);
                              setReconcileItems((j.items || []).map((x: any) => ({ ...x, installedQuantity: x.dispatchedQuantity })));
                            }}
                            className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Complete / Settle
                          </button>
                        ) : (
                          j.invoiceNumber && (
                            <button
                              onClick={async () => {
                                const sale = await api(`/api/sales/${j.invoiceNumber}`);
                                setPrintJob({ kind: 'thermal-receipt', data: sale });
                              }}
                              className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Printer className="w-3 h-3" /> {j.invoiceNumber}
                            </button>
                          )
                        )}
                        <button onClick={() => deleteJob.mutate(j.id)} className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer">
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
      )}

      {/* Reconcile & Settle Modal */}
      {settleJob && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900">Reconcile &amp; Settle {settleJob.registerNumber}</h3>
                <p className="text-xs text-slate-500">Adjust installed quantity (unused items remain unbilled)</p>
              </div>
              <button onClick={() => setSettleJob(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {reconcileItems.map((it, idx) => (
                <div key={idx} className="p-3 rounded-xl bg-slate-50 border flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">{it.productName}</div>
                    <div className="text-slate-500">Dispatched: {it.dispatchedQuantity} · Rate: {formatPKR(it.unitPrice, currency)}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-500">Installed:</span>
                    <input
                      type="number"
                      min={0}
                      max={it.dispatchedQuantity}
                      value={it.installedQuantity}
                      onChange={(e) => {
                        const n = [...reconcileItems];
                        n[idx].installedQuantity = Math.max(0, Number(e.target.value));
                        setReconcileItems(n);
                      }}
                      className="w-16 text-center py-1 bg-white border rounded-lg font-bold"
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold text-slate-600">Payment Method</label>
                <select value={settlePay} onChange={(e) => setSettlePay(e.target.value)} className="w-full mt-1 px-3 py-2 border rounded-xl bg-white">
                  <option value="Cash">Cash</option>
                  <option value="Online">Online</option>
                  <option value="Credit">Credit</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-600">Discount ({currency})</label>
                <input type="number" value={settleDiscount} onChange={(e) => setSettleDiscount(Number(e.target.value))} className="w-full mt-1 px-3 py-2 border rounded-xl font-bold" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setSettleJob(null)} className="px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer">Cancel</button>
              <button onClick={() => completeJob.mutate()} className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                <CheckCircle2 className="w-4 h-4" /> Complete &amp; Generate Invoice
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
