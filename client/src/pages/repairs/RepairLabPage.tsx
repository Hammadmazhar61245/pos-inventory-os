import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Wrench, Plus, History, Printer, CheckCircle2, Trash2, X } from 'lucide-react';
import { api, formatPKR } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

export function RepairLabPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { settings, setPrintJob } = useAppStore();
  const currency = settings?.currency || 'PKR';

  const tab = location.pathname.endsWith('/history') ? 'history' : 'new';

  const [form, setForm] = useState({
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    itemName: '',
    serialNumber: '',
    itemFault: '',
    accessoriesReceived: '',
    estimatedCost: 0,
    advancePaid: 0,
    expectedDeliveryDate: '',
    technicianName: '',
    internalNotes: '',
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [completeModal, setCompleteModal] = useState<any>(null);
  const [finalAmt, setFinalAmt] = useState(0);
  const [repairExp, setRepairExp] = useState(0);
  const [payMethod, setPayMethod] = useState('Cash');

  const { data: repData } = useQuery({
    queryKey: ['repairs', search, statusFilter],
    queryFn: () => api(`/api/operations/repairs?search=${encodeURIComponent(search)}&status=${statusFilter}`),
  });

  const createTicket = useMutation({
    mutationFn: (openSlip: boolean) =>
      api('/api/operations/repairs', { method: 'POST', body: JSON.stringify(form) }).then((res) => ({ res, openSlip })),
    onSuccess: ({ res, openSlip }) => {
      qc.invalidateQueries({ queryKey: ['repairs'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      if (openSlip) {
        setPrintJob({ kind: 'repair-intake', data: { ...form, ...res } });
      }
      setForm({
        customerName: '',
        customerPhone: '',
        customerAddress: '',
        itemName: '',
        serialNumber: '',
        itemFault: '',
        accessoriesReceived: '',
        estimatedCost: 0,
        advancePaid: 0,
        expectedDeliveryDate: '',
        technicianName: '',
        internalNotes: '',
      });
      navigate('/repairs/history');
    },
  });

  const finishTicket = useMutation({
    mutationFn: () =>
      api(`/api/operations/repairs/${completeModal.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ finalAmount: finalAmt, repairExpense: repairExp, paymentMethod: payMethod }),
      }),
    onSuccess: () => {
      setCompleteModal(null);
      qc.invalidateQueries({ queryKey: ['repairs'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const deleteTicket = useMutation({
    mutationFn: (id: string) => api(`/api/operations/repairs/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repairs'] }),
  });

  const kpis = repData?.kpis || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <Wrench className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Repairing Lab</h1>
            <p className="text-sm text-slate-500">Customer repair intake, 80mm thermal slip printing, fault tracking &amp; POS billing</p>
          </div>
        </div>
        <div className="flex gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200">
          <button onClick={() => navigate('/repairs/new')} className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${tab === 'new' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
            <Plus className="w-3.5 h-3.5" /> New Repair Ticket
          </button>
          <button onClick={() => navigate('/repairs/history')} className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${tab === 'history' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
            <History className="w-3.5 h-3.5" /> History &amp; Ledger ({kpis.pendingRepairs ?? 0})
          </button>
        </div>
      </div>

      {/* 5 KPI Cards (Screenshot #12) */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[10px] font-bold uppercase text-slate-400">Total Tickets</div>
          <div className="text-2xl font-extrabold mt-1">{kpis.totalTickets ?? 0}</div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4">
          <div className="text-[10px] font-bold uppercase text-amber-600">Pending Repairs</div>
          <div className="text-2xl font-extrabold text-amber-700 mt-1">{kpis.pendingRepairs ?? 0}</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <div className="text-[10px] font-bold uppercase text-emerald-600">Completed / Delivered</div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">{kpis.completedDelivered ?? 0}</div>
        </div>
        <div className="bg-white rounded-2xl border border-indigo-200 p-4">
          <div className="text-[10px] font-bold uppercase text-indigo-500">Repair Revenue</div>
          <div className="text-xl font-extrabold text-indigo-700 mt-1 tabular-nums">{formatPKR(kpis.repairRevenue, currency)}</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <div className="text-[10px] font-bold uppercase text-emerald-600">Net Profit</div>
          <div className="text-xl font-extrabold text-emerald-700 mt-1 tabular-nums">{formatPKR(kpis.netProfit, currency)}</div>
        </div>
      </div>

      {tab === 'new' ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-4xl mx-auto space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <h2 className="text-base font-extrabold text-slate-900">New Repair Job Intake Slip</h2>
            <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">80mm Thermal Printer Ready</span>
          </div>

          <div className="space-y-4">
            <div className="text-xs font-extrabold uppercase text-indigo-700">1. Customer Details</div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <input placeholder="Customer Name *" value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} className="px-3.5 py-2.5 text-sm border rounded-xl" />
              <input placeholder="Customer Phone *" value={form.customerPhone} onChange={(e) => setForm({ ...form, customerPhone: e.target.value })} className="px-3.5 py-2.5 text-sm border rounded-xl" />
              <input placeholder="Address / City (Optional)" value={form.customerAddress} onChange={(e) => setForm({ ...form, customerAddress: e.target.value })} className="px-3.5 py-2.5 text-sm border rounded-xl" />
            </div>

            <div className="text-xs font-extrabold uppercase text-indigo-700 pt-2">2. Item &amp; Fault Description</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input placeholder="Item Name & Model *" value={form.itemName} onChange={(e) => setForm({ ...form, itemName: e.target.value })} className="px-3.5 py-2.5 text-sm border rounded-xl" />
              <input placeholder="Serial Number / Body No. (Optional)" value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} className="px-3.5 py-2.5 text-sm border rounded-xl font-mono" />
              <textarea rows={2} placeholder="Item Fault / Issue Identified *" value={form.itemFault} onChange={(e) => setForm({ ...form, itemFault: e.target.value })} className="md:col-span-2 px-3.5 py-2.5 text-sm border rounded-xl" />
              <input placeholder="Accessories Received with Item (e.g. Adapter, Box)" value={form.accessoriesReceived} onChange={(e) => setForm({ ...form, accessoriesReceived: e.target.value })} className="md:col-span-2 px-3.5 py-2.5 text-sm border rounded-xl" />
            </div>

            <div className="text-xs font-extrabold uppercase text-indigo-700 pt-2">3. Cost Estimation &amp; Schedule</div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">Estimated Cost ({currency})</label>
                <input type="number" value={form.estimatedCost} onChange={(e) => setForm({ ...form, estimatedCost: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border rounded-xl font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">Advance Paid ({currency})</label>
                <input type="number" value={form.advancePaid} onChange={(e) => setForm({ ...form, advancePaid: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border rounded-xl font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">Expected Delivery Date</label>
                <input type="date" value={form.expectedDeliveryDate} onChange={(e) => setForm({ ...form, expectedDeliveryDate: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-xl" />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              disabled={!form.customerName.trim() || !form.itemName.trim() || !form.itemFault.trim()}
              onClick={() => createTicket.mutate(false)}
              className="px-5 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              Save Ticket Only
            </button>
            <button
              disabled={!form.customerName.trim() || !form.itemName.trim() || !form.itemFault.trim()}
              onClick={() => createTicket.mutate(true)}
              className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" /> Save &amp; Preview 80mm Intake Slip
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search ticket #, customer name, phone, item or serial..." className="flex-1 min-w-[220px] px-3 py-2 text-xs border rounded-xl" />
            <div className="flex gap-1.5 bg-slate-100 p-1 rounded-xl">
              {['All', 'Pending', 'Completed'].map((st) => (
                <button key={st} onClick={() => setStatusFilter(st)} className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>
                  {st}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3 text-left">Ticket / Date</th>
                  <th className="px-4 py-3 text-left">Customer</th>
                  <th className="px-4 py-3 text-left">Item &amp; Fault</th>
                  <th className="px-4 py-3 text-right">Est. Cost &amp; Advance</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Final Billed / Expense</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(repData?.items || []).map((r: any) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-indigo-700">#{r.jobTicketNumber}</div>
                      <div className="text-[10px] text-slate-400">{r.bookingDate} · {r.bookingTime}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{r.customerName}</div>
                      <div className="text-[10px] text-slate-500">{r.customerPhone}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{r.itemName}</div>
                      <div className="text-[11px] text-rose-600 font-semibold">{r.itemFault}</div>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <div className="font-bold">{formatPKR(r.estimatedCost, currency)}</div>
                      <div className="text-[10px] text-emerald-600">{r.advancePaid > 0 ? `Adv: ${formatPKR(r.advancePaid, currency)}` : 'No advance'}</div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${r.status === 'Pending' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {r.status === 'Pending' ? (
                        <span className="text-slate-400 italic">Unsettled</span>
                      ) : (
                        <>
                          <div className="font-extrabold text-emerald-700">{formatPKR(r.finalAmount, currency)}</div>
                          <div className="text-[10px] text-slate-400">Exp: {formatPKR(r.repairExpense, currency)}</div>
                        </>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {r.status === 'Pending' && (
                          <button
                            onClick={() => {
                              setCompleteModal(r);
                              setFinalAmt(r.estimatedCost);
                              setRepairExp(0);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Complete &amp; Bill
                          </button>
                        )}
                        <button onClick={() => setPrintJob({ kind: 'repair-intake', data: r })} className="p-1.5 rounded-lg bg-indigo-50 text-indigo-700 cursor-pointer" title="Print 80mm Slip">
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => deleteTicket.mutate(r.id)} className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer">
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

      {/* Complete & Bill Modal */}
      {completeModal && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Complete &amp; Bill #{completeModal.jobTicketNumber}</h3>
              <button onClick={() => setCompleteModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-600">Final Billed Amount ({currency})</label>
                <input type="number" value={finalAmt} onChange={(e) => setFinalAmt(Number(e.target.value))} className="w-full mt-1 px-3 py-2 border rounded-xl text-sm font-bold" />
              </div>
              <div>
                <label className="font-bold text-slate-600">Parts / Repair Expense ({currency})</label>
                <input type="number" value={repairExp} onChange={(e) => setRepairExp(Number(e.target.value))} className="w-full mt-1 px-3 py-2 border rounded-xl text-sm" />
              </div>
              <div>
                <label className="font-bold text-slate-600">Payment Method</label>
                <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="w-full mt-1 px-3 py-2 border rounded-xl text-sm bg-white">
                  <option value="Cash">Cash</option>
                  <option value="Online">Online / Bank</option>
                </select>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 font-bold text-emerald-800 flex justify-between">
                <span>Net Repair Profit:</span>
                <span>{formatPKR(finalAmt - repairExp, currency)}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setCompleteModal(null)} className="px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer">Cancel</button>
              <button onClick={() => finishTicket.mutate()} className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer">
                <CheckCircle2 className="w-4 h-4" /> Complete &amp; Bill
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
