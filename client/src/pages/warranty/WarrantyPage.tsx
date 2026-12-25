import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, Wrench, History, ScanBarcode, CheckCircle2, Trash2, Download, X } from 'lucide-react';
import { api, exportTablePDF, formatPKR } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

export function WarrantyPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { settings } = useAppStore();
  const currency = settings?.currency || 'PKR';

  const tab = location.pathname.endsWith('/manager')
    ? 'manager'
    : location.pathname.endsWith('/ledger')
      ? 'ledger'
      : 'claim';

  const [search, setSearch] = useState('');
  const [soldFilter, setSoldFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('All');

  const [sendModal, setSendModal] = useState<any>(null);
  const [rmaForm, setRmaForm] = useState({ companyName: 'RMA LAHORE', faultDescription: '', repairAmount: 0, paymentMethod: 'Cash' });

  const { data: soldData } = useQuery({
    queryKey: ['warranty-sold', search, soldFilter],
    queryFn: () => api(`/api/operations/warranty/sold-items?search=${encodeURIComponent(search)}&filter=${soldFilter}`),
    enabled: tab === 'claim',
  });

  const { data: claimsData } = useQuery({
    queryKey: ['warranty-claims', search, statusFilter],
    queryFn: () => api(`/api/operations/warranty/claims?search=${encodeURIComponent(search)}&status=${statusFilter}`),
  });

  const createClaim = useMutation({
    mutationFn: (payload: any) => api('/api/operations/warranty/claims', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (res) => {
      setSendModal(null);
      qc.invalidateQueries({ queryKey: ['warranty-claims'] });
      alert(`Warranty Claim ${res.claimNumber} dispatched to RMA center!`);
      navigate('/warranty/manager');
    },
  });

  const completeClaim = useMutation({
    mutationFn: (id: string) => api(`/api/operations/warranty/claims/${id}/complete`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['warranty-claims'] }),
  });

  const deleteClaim = useMutation({
    mutationFn: (id: string) => api(`/api/operations/warranty/claims/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['warranty-claims'] }),
  });

  const kpis = claimsData?.kpis || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Warranty &amp; Repair Management</h1>
            <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold">Live Tracking</span>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">Track warranty validity from sale date, dispatch repairs to authorized RMA centers, and audit ledgers</p>
        </div>
        <div className="flex gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200">
          <button onClick={() => navigate('/warranty')} className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${tab === 'claim' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
            <ShieldCheck className="w-3.5 h-3.5" /> Warranty Claim
          </button>
          <button onClick={() => navigate('/warranty/manager')} className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${tab === 'manager' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
            <Wrench className="w-3.5 h-3.5" /> Repair Manager ({kpis.activeInRepair ?? 0})
          </button>
          <button onClick={() => navigate('/warranty/ledger')} className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${tab === 'ledger' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
            <History className="w-3.5 h-3.5" /> History / Ledger
          </button>
        </div>
      </div>

      {/* TAB 1: WARRANTY CLAIM LOOKUP (Screenshot #42) */}
      {tab === 'claim' && soldData && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">Search Sold Products for Warranty Claim</h2>
                <p className="text-xs text-slate-500">Scan barcode with gun or search by Customer Name, Phone, Product Name, or Invoice Number</p>
              </div>
              <div className="flex gap-1.5">
                {[
                  { key: 'all', label: `All Items (${soldData.counts.all})` },
                  { key: 'active', label: `Active Warranty (${soldData.counts.active})` },
                  { key: 'expired', label: `Expired (${soldData.counts.expired})` },
                ].map((f) => (
                  <button key={f.key} onClick={() => setSoldFilter(f.key)} className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${soldFilter === f.key ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="relative">
              <ScanBarcode className="w-4 h-4 text-indigo-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Scan barcode with scanner gun or type Customer Name, Phone, Product, or Invoice #..."
                className="w-full pl-10 pr-28 py-2.5 text-sm border border-indigo-200 rounded-xl"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                Gun Ready
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {soldData.items.map((item: any) => (
              <div key={item.key} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-slate-900 text-xs line-clamp-2">{item.productName}</div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${item.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                      {item.isActive ? 'Active' : 'Expired'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-bold text-indigo-700">Inv: #{item.invoiceNumber}</span>
                    <span className="font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px]">{item.barcode || 'No Serial'}</span>
                  </div>
                  <div className="text-[11px] text-slate-600 space-y-0.5">
                    <div>Customer: <strong>{item.customerName}</strong> {item.customerPhone ? `(${item.customerPhone})` : ''}</div>
                    <div>Sold On: <strong>{item.saleDate}</strong></div>
                  </div>
                  <div className={`p-2.5 rounded-xl text-[11px] border ${item.isActive ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900' : 'bg-rose-50/70 border-rose-200 text-rose-900'}`}>
                    <div className="font-bold">Warranty Period: {item.periodLabel}</div>
                    <div>Expires: {item.expiresOn} · <strong>{item.remainingText}</strong></div>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setSendModal(item);
                    setRmaForm({ companyName: 'RMA LAHORE', faultDescription: '', repairAmount: item.isActive ? 0 : 600, paymentMethod: 'Cash' });
                  }}
                  className={`w-full py-2.5 rounded-xl text-white text-xs font-bold cursor-pointer ${
                    item.isActive ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-amber-500 hover:bg-amber-600'
                  }`}
                >
                  {item.isActive ? 'Send to Company (Warranty Claim)' : 'Send to Company (Expired - Paid Repair)'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: REPAIR MANAGER (Screenshot #43) */}
      {tab === 'manager' && claimsData && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-amber-200 p-4">
              <div className="text-[10px] font-bold uppercase text-amber-600">Active in Repair</div>
              <div className="text-2xl font-extrabold text-amber-700 mt-1">{kpis.activeInRepair}</div>
            </div>
            <div className="bg-white rounded-2xl border border-emerald-200 p-4">
              <div className="text-[10px] font-bold uppercase text-emerald-600">Completed Repairs</div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-1">{kpis.completedRepairs}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[10px] font-bold uppercase text-slate-400">Total Claims Logged</div>
              <div className="text-2xl font-extrabold mt-1">{kpis.totalClaims}</div>
            </div>
            <div className="bg-white rounded-2xl border border-indigo-200 p-4">
              <div className="text-[10px] font-bold uppercase text-indigo-500">Expired Repair Fees</div>
              <div className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">{formatPKR(kpis.expiredRepairFees, currency)}</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3 text-left">Claim #</th>
                    <th className="px-4 py-3 text-left">Customer</th>
                    <th className="px-4 py-3 text-left">Product / Barcode</th>
                    <th className="px-4 py-3 text-left">Sent Date &amp; Company</th>
                    <th className="px-4 py-3 text-left">Fault</th>
                    <th className="px-4 py-3 text-left">Warranty / Charges</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {claimsData.items.map((c: any) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-indigo-700">{c.claimNumber}</div>
                        <div className="text-[10px] text-slate-400">Inv #{c.invoiceNumber}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{c.customerName}</div>
                        <div className="text-[10px] text-slate-500">{c.customerPhone}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-800">{c.productName}</div>
                        {c.barcode && <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 font-mono text-[10px]">{c.barcode}</span>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{c.companyName}</div>
                        <div className="text-[10px] text-slate-400">Sent: {c.sentToCompanyDate}</div>
                      </td>
                      <td className="px-4 py-3 text-rose-600 font-semibold">{c.faultDescription || '—'}</td>
                      <td className="px-4 py-3">
                        {c.repairAmount > 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold text-[10px]">
                            {formatPKR(c.repairAmount, currency)} ({c.paymentStatus})
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                            FREE (Warranty)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {c.status === 'completed' ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px]">Completed</span>
                        ) : (
                          <button
                            onClick={() => completeClaim.mutate(c.id)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Complete
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button onClick={() => deleteClaim.mutate(c.id)} className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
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

      {/* TAB 3: HISTORY / LEDGER (Screenshot #44) */}
      {tab === 'ledger' && claimsData && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-emerald-200 p-4">
              <div className="text-[10px] font-bold uppercase text-emerald-600">Total Collected (Paid)</div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">{formatPKR(kpis.totalPaid, currency)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-amber-200 p-4">
              <div className="text-[10px] font-bold uppercase text-amber-600">Pending Charges</div>
              <div className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">{formatPKR(kpis.pendingCharges, currency)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[10px] font-bold uppercase text-slate-400">Cash Inflows</div>
              <div className="text-2xl font-extrabold mt-1 tabular-nums">{formatPKR(kpis.cashInflows, currency)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-indigo-200 p-4">
              <div className="text-[10px] font-bold uppercase text-indigo-500">Bank / Online &amp; Card</div>
              <div className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">{formatPKR(kpis.bankInflows, currency)}</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Claim #, Inv #, Customer, Product..." className="flex-1 min-w-[200px] px-3 py-2 text-xs border rounded-xl" />
              <div className="flex gap-2">
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 text-xs border rounded-xl bg-white">
                  <option value="All">All Statuses</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                </select>
                <button
                  onClick={() =>
                    exportTablePDF({
                      title: 'Warranty & Repair Claims Ledger',
                      shopName: settings?.shopName,
                      columns: ['Claim #', 'Invoice', 'Customer', 'Product', 'RMA Center', 'Charges', 'Status', 'Completed'],
                      rows: claimsData.items.map((c: any) => [c.claimNumber, c.invoiceNumber, c.customerName, c.productName, c.companyName, c.repairAmount > 0 ? formatPKR(c.repairAmount, currency) : 'FREE', c.status, c.completedDate || '-']),
                      filename: 'warranty-claims-ledger.pdf',
                    })
                  }
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Export PDF Ledger
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-3 py-3 text-left">Claim #</th>
                    <th className="px-3 py-3 text-left">Invoice</th>
                    <th className="px-3 py-3 text-left">Customer</th>
                    <th className="px-3 py-3 text-left">Product &amp; Serial</th>
                    <th className="px-3 py-3 text-left">Sent</th>
                    <th className="px-3 py-3 text-left">Service Center</th>
                    <th className="px-3 py-3 text-left">Charges</th>
                    <th className="px-3 py-3 text-center">Status</th>
                    <th className="px-3 py-3 text-left">Completed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {claimsData.items.map((c: any) => (
                    <tr key={c.id}>
                      <td className="px-3 py-2.5 font-mono font-bold text-indigo-700">{c.claimNumber}</td>
                      <td className="px-3 py-2.5">{c.invoiceNumber}</td>
                      <td className="px-3 py-2.5 font-bold">{c.customerName}</td>
                      <td className="px-3 py-2.5">{c.productName} {c.barcode ? `(${c.barcode})` : ''}</td>
                      <td className="px-3 py-2.5">{c.sentToCompanyDate}</td>
                      <td className="px-3 py-2.5 font-semibold">{c.companyName}</td>
                      <td className="px-3 py-2.5 font-bold">{c.repairAmount > 0 ? formatPKR(c.repairAmount, currency) : 'FREE'}</td>
                      <td className="px-3 py-2.5 text-center">{c.status === 'completed' ? '✓ Completed' : 'In Progress'}</td>
                      <td className="px-3 py-2.5">{c.completedDate || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Dispatch Warranty / Paid Repair Modal */}
      {sendModal && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Dispatch to Authorized Service Center</h3>
              <button onClick={() => setSendModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 text-xs">
              <div className="font-bold text-slate-900">{sendModal.productName}</div>
              <div className="text-slate-500">Inv #{sendModal.invoiceNumber} · {sendModal.customerName}</div>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-600">RMA Company / Service Center *</label>
                <input value={rmaForm.companyName} onChange={(e) => setRmaForm({ ...rmaForm, companyName: e.target.value })} placeholder="e.g. RMA LAHORE, RMA pindi" className="w-full mt-1 px-3 py-2 border rounded-xl text-sm" />
              </div>
              <div>
                <label className="font-bold text-slate-600">Fault Description *</label>
                <input value={rmaForm.faultDescription} onChange={(e) => setRmaForm({ ...rmaForm, faultDescription: e.target.value })} placeholder="e.g. DEAD, No display, Lens blur" className="w-full mt-1 px-3 py-2 border rounded-xl text-sm" />
              </div>
              {!sendModal.isActive && (
                <div>
                  <label className="font-bold text-slate-600">Expired Repair Charges ({currency})</label>
                  <input type="number" value={rmaForm.repairAmount} onChange={(e) => setRmaForm({ ...rmaForm, repairAmount: Number(e.target.value) })} className="w-full mt-1 px-3 py-2 border rounded-xl text-sm font-bold" />
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setSendModal(null)} className="px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer">Cancel</button>
              <button
                onClick={() =>
                  createClaim.mutate({
                    saleInvoiceId: sendModal.saleId,
                    invoiceNumber: sendModal.invoiceNumber,
                    saleDate: sendModal.saleDate,
                    customerName: sendModal.customerName,
                    customerPhone: sendModal.customerPhone,
                    productId: sendModal.productId,
                    productName: sendModal.productName,
                    barcode: sendModal.barcode,
                    haveWarranty: sendModal.haveWarranty,
                    warrantyPeriodType: sendModal.warrantyPeriodType,
                    warrantyPeriodValue: sendModal.warrantyPeriodValue,
                    warrantyEndDate: sendModal.expiresOn,
                    isWarrantyValidAtClaim: sendModal.isActive,
                    remainingWarrantyText: sendModal.remainingText,
                    ...rmaForm,
                  })
                }
                className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                Dispatch RMA Claim
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
