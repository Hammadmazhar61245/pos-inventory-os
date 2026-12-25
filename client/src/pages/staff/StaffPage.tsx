import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Users,
  CalendarCheck2,
  Banknote,
  Plus,
  LayoutGrid,
  List,
  Trash2,
  Edit3,
  X,
  CheckCircle2,
} from 'lucide-react';
import { api, formatPKR } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

export function StaffPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { settings } = useAppStore();
  const currency = settings?.currency || 'PKR';

  const tab = location.pathname.endsWith('/attendance')
    ? 'attendance'
    : location.pathname.endsWith('/payroll')
      ? 'payroll'
      : 'directory';

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [staffModal, setStaffModal] = useState(false);
  const [staffForm, setStaffForm] = useState({
    id: '',
    name: '',
    position: '',
    role: 'Sales',
    phone: '',
    baseSalary: 0,
    joiningDate: new Date().toISOString().slice(0, 10),
    status: 'Active',
  });

  // Advance Cash modal
  const [advModal, setAdvModal] = useState<any>(null);
  const [advAmount, setAdvAmount] = useState(0);
  const [advReason, setAdvReason] = useState('Staff Personal Advance');
  const [advMonth, setAdvMonth] = useState(new Date().toISOString().slice(0, 7));

  // Attendance state
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [attEdits, setAttEdits] = useState<Record<string, string>>({});

  // Payroll state
  const [payMonth, setPayMonth] = useState(new Date().toISOString().slice(0, 7));
  const [paySubTab, setPaySubTab] = useState<'sheet' | 'advances'>('sheet');

  const { data: staffData } = useQuery({ queryKey: ['staff'], queryFn: () => api('/api/staff') });
  const { data: attData } = useQuery({
    queryKey: ['staff-attendance', attDate],
    queryFn: () => api(`/api/staff/attendance?date=${attDate}`),
    enabled: tab === 'attendance',
  });
  const { data: payrollData } = useQuery({
    queryKey: ['staff-payroll', payMonth],
    queryFn: () => api(`/api/staff/payroll?month=${payMonth}`),
    enabled: tab === 'payroll',
  });

  const saveStaff = useMutation({
    mutationFn: () =>
      staffForm.id
        ? api(`/api/staff/${staffForm.id}`, { method: 'PUT', body: JSON.stringify(staffForm) })
        : api('/api/staff', { method: 'POST', body: JSON.stringify(staffForm) }),
    onSuccess: () => {
      setStaffModal(false);
      qc.invalidateQueries({ queryKey: ['staff'] });
    },
  });

  const deleteStaff = useMutation({
    mutationFn: (id: string) => api(`/api/staff/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['staff'] }),
  });

  const issueAdvance = useMutation({
    mutationFn: () =>
      api('/api/staff/advances', {
        method: 'POST',
        body: JSON.stringify({ staffId: advModal.id, amount: advAmount, reason: advReason, monthToDeduct: advMonth }),
      }),
    onSuccess: () => {
      setAdvModal(null);
      setAdvAmount(0);
      qc.invalidateQueries({ queryKey: ['staff-payroll'] });
      alert('Advance cash recorded.');
    },
  });

  const saveAttendance = useMutation({
    mutationFn: () => {
      const entries = (attData?.rows || []).map((r: any) => ({
        staffId: r.staffId,
        status: attEdits[r.staffId] || r.todayStatus,
      }));
      return api('/api/staff/attendance', { method: 'POST', body: JSON.stringify({ date: attDate, entries }) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['staff-attendance'] });
      alert('Attendance saved for ' + attDate);
    },
  });

  const generatePayroll = useMutation({
    mutationFn: () => api('/api/staff/payroll/generate', { method: 'POST', body: JSON.stringify({ month: payMonth }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['staff-payroll'] }),
  });

  const paySlip = useMutation({
    mutationFn: (slipId: string) => api(`/api/staff/payroll/${slipId}/pay`, { method: 'POST', body: JSON.stringify({ paymentMethod: 'Cash' }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['staff-payroll'] });
      qc.invalidateQueries({ queryKey: ['accounts-overview'] });
    },
  });

  const kpis = staffData?.kpis || {};
  const members = (staffData?.items || []).filter((s: any) => {
    if (deptFilter !== 'All' && s.role !== deptFilter) return false;
    if (search && !`${s.name} ${s.position} ${s.phone}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-widest text-indigo-600">Store Operations • Human Resources</div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Staff Management &amp; Payroll</h1>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
            ● {kpis.activeOnDuty ?? 0} Active Staff Members
          </span>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 w-fit">
        <button onClick={() => navigate('/staff')} className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${tab === 'directory' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
          <Users className="w-3.5 h-3.5" /> Staff Directory ({kpis.totalStaff ?? 0})
        </button>
        <button onClick={() => navigate('/staff/attendance')} className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${tab === 'attendance' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
          <CalendarCheck2 className="w-3.5 h-3.5" /> Staff Attendance
        </button>
        <button onClick={() => navigate('/staff/payroll')} className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${tab === 'payroll' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
          <Banknote className="w-3.5 h-3.5" /> Staff Salary &amp; Payroll
        </button>
      </div>

      {/* TAB 1: DIRECTORY (Screenshots #33-#34) */}
      {tab === 'directory' && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[10px] font-bold uppercase text-slate-400">Total Staff</div>
              <div className="text-2xl font-extrabold mt-1">{kpis.totalStaff ?? 0}</div>
              <div className="text-[11px] text-slate-500">Enrolled employees</div>
            </div>
            <div className="bg-white rounded-2xl border border-emerald-200 p-4">
              <div className="text-[10px] font-bold uppercase text-emerald-600">Active on Duty</div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-1">{kpis.activeOnDuty ?? 0}</div>
              <div className="text-[11px] text-slate-500">Currently working</div>
            </div>
            <div className="bg-white rounded-2xl border border-amber-200 p-4">
              <div className="text-[10px] font-bold uppercase text-amber-600">On Leave</div>
              <div className="text-2xl font-extrabold text-amber-700 mt-1">{kpis.onLeave ?? 0}</div>
              <div className="text-[11px] text-slate-500">Approved leave</div>
            </div>
            <div className="bg-white rounded-2xl border border-indigo-200 p-4">
              <div className="text-[10px] font-bold uppercase text-indigo-500">Monthly Base Payroll</div>
              <div className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">{formatPKR(kpis.monthlyBasePayroll, currency)}</div>
              <div className="text-[11px] text-slate-500">Active salary total</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2 flex-1">
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, position, phone..." className="flex-1 min-w-[200px] px-3 py-2 text-xs border rounded-xl" />
              <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="px-3 py-2 text-xs border rounded-xl bg-white">
                <option value="All">All Departments</option>
                <option value="Sales">Sales</option>
                <option value="Technician">Technician</option>
                <option value="Accounts">Accounts</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex bg-slate-100 p-1 rounded-xl">
                <button onClick={() => setViewMode('grid')} className={`p-1.5 rounded-lg cursor-pointer ${viewMode === 'grid' ? 'bg-white shadow-xs' : ''}`}><LayoutGrid className="w-4 h-4" /></button>
                <button onClick={() => setViewMode('list')} className={`p-1.5 rounded-lg cursor-pointer ${viewMode === 'list' ? 'bg-white shadow-xs' : ''}`}><List className="w-4 h-4" /></button>
              </div>
              <button
                onClick={() => {
                  setStaffForm({ id: '', name: '', position: '', role: 'Sales', phone: '', baseSalary: 0, joiningDate: new Date().toISOString().slice(0, 10), status: 'Active' });
                  setStaffModal(true);
                }}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add Staff Member
              </button>
            </div>
          </div>

          <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4' : 'space-y-2.5'}>
            {members.map((m: any) => (
              <div key={m.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white font-extrabold text-sm flex items-center justify-center">
                      {m.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="font-extrabold text-slate-900 text-sm">{m.name}</div>
                      <div className="text-xs text-slate-500">{m.position || m.role}</div>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">{m.status}</span>
                </div>
                <div className="text-xs text-slate-600 space-y-1">
                  <div className="flex justify-between"><span>Department:</span><strong>{m.role}</strong></div>
                  <div className="flex justify-between"><span>Phone:</span><strong>{m.phone || '—'}</strong></div>
                  <div className="flex justify-between">
                    <span>Monthly Salary:</span>
                    <strong className="text-indigo-700 tabular-nums">{formatPKR(m.baseSalary, currency)}/mo ({formatPKR(m.dailyRate, currency)}/day)</strong>
                  </div>
                  <div className="flex justify-between"><span>Joined:</span><span>{m.joiningDate}</span></div>
                </div>
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex gap-1">
                    <button onClick={() => { setStaffForm(m); setStaffModal(true); }} className="p-1.5 rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 cursor-pointer"><Edit3 className="w-4 h-4" /></button>
                    <button onClick={() => { if (confirm(`Delete ${m.name}?`)) deleteStaff.mutate(m.id); }} className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                  </div>
                  <button
                    onClick={() => { setAdvModal(m); setAdvAmount(0); }}
                    className="px-3 py-1.5 rounded-xl border border-indigo-200 text-indigo-700 hover:bg-indigo-50 text-xs font-bold cursor-pointer"
                  >
                    + Advance Cash
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* TAB 2: ATTENDANCE */}
      {tab === 'attendance' && attData && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-sm font-bold text-slate-900">Daily Attendance Sheet</span>
              <input type="date" value={attDate} onChange={(e) => { setAttDate(e.target.value); setAttEdits({}); }} className="px-3 py-1.5 text-xs border rounded-xl font-bold" />
            </div>
            <button onClick={() => saveAttendance.mutate()} className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">
              Save Attendance
            </button>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="px-4 py-3 text-left">Employee</th>
                <th className="px-4 py-3 text-left">Daily Rate</th>
                <th className="px-4 py-3 text-center">Month Present / Absent</th>
                <th className="px-4 py-3 text-right">Status ({attDate})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {attData.rows.map((r: any) => {
                const cur = attEdits[r.staffId] || r.todayStatus;
                return (
                  <tr key={r.staffId}>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{r.name}</div>
                      <div className="text-[10px] text-slate-500">{r.position || r.department}</div>
                    </td>
                    <td className="px-4 py-3 font-semibold">{formatPKR(r.dailyRate, currency)}/day</td>
                    <td className="px-4 py-3 text-center">
                      <span className="text-emerald-700 font-bold">{r.monthStats.presentDays}P</span> / <span className="text-rose-600 font-bold">{r.monthStats.absentDays}A</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        {['Present', 'Absent', 'Half Day', 'Leave'].map((st) => (
                          <button
                            key={st}
                            onClick={() => setAttEdits({ ...attEdits, [r.staffId]: st })}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                              cur === st
                                ? st === 'Present'
                                  ? 'bg-emerald-600 text-white'
                                  : st === 'Absent'
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-amber-500 text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: PAYROLL (Screenshot #35) */}
      {tab === 'payroll' && payrollData && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <input type="month" value={payMonth} onChange={(e) => setPayMonth(e.target.value)} className="px-3.5 py-2 text-xs font-bold border rounded-xl bg-white" />
              <button onClick={() => generatePayroll.mutate()} className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer">
                Generate / Sync Payroll
              </button>
            </div>
            <div className="inline-flex bg-white p-1 rounded-xl border text-xs font-bold">
              <button onClick={() => setPaySubTab('sheet')} className={`px-3 py-1.5 rounded-lg cursor-pointer ${paySubTab === 'sheet' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>Monthly Payroll Sheet ({payMonth})</button>
              <button onClick={() => setPaySubTab('advances')} className={`px-3 py-1.5 rounded-lg cursor-pointer ${paySubTab === 'advances' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>Advance Cash &amp; Loans ({payrollData.advances.length})</button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3.5">
            <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] font-bold uppercase text-slate-400">Payroll Due</div><div className="text-xl font-extrabold mt-1 tabular-nums">{formatPKR(payrollData.kpis.payrollDue, currency)}</div></div>
            <div className="bg-white rounded-2xl border border-emerald-200 p-4"><div className="text-[10px] font-bold uppercase text-emerald-600">Disbursed Paid</div><div className="text-xl font-extrabold text-emerald-700 mt-1 tabular-nums">{formatPKR(payrollData.kpis.disbursedPaid, currency)}</div></div>
            <div className="bg-white rounded-2xl border border-amber-200 p-4"><div className="text-[10px] font-bold uppercase text-amber-600">Pending Balance</div><div className="text-xl font-extrabold text-amber-700 mt-1 tabular-nums">{formatPKR(payrollData.kpis.pendingBalance, currency)}</div></div>
            <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] font-bold uppercase text-rose-500">Attendance Cuts</div><div className="text-xl font-extrabold text-rose-600 mt-1 tabular-nums">{formatPKR(payrollData.kpis.attendanceCuts, currency)}</div></div>
            <div className="bg-white rounded-2xl border p-4"><div className="text-[10px] font-bold uppercase text-indigo-500">Advance Cuts</div><div className="text-xl font-extrabold text-indigo-700 mt-1 tabular-nums">{formatPKR(payrollData.kpis.advanceCuts, currency)}</div></div>
          </div>

          {paySubTab === 'sheet' ? (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              {payrollData.slips.length === 0 ? (
                <div className="p-12 text-center space-y-3">
                  <div className="text-sm font-bold text-slate-700">No salary slips for {payMonth}</div>
                  <p className="text-xs text-slate-500">Click Generate Payroll above to create draft vouchers for all active employees.</p>
                  <button onClick={() => generatePayroll.mutate()} className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">
                    Generate {payMonth} Payroll
                  </button>
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3 text-left">Slip #</th>
                      <th className="px-4 py-3 text-left">Staff Member</th>
                      <th className="px-4 py-3 text-right">Base Salary</th>
                      <th className="px-4 py-3 text-right">Attendance Cuts</th>
                      <th className="px-4 py-3 text-right">Advance Cuts</th>
                      <th className="px-4 py-3 text-right">Net Payable</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payrollData.slips.map((s: any) => (
                      <tr key={s.id}>
                        <td className="px-4 py-3 font-mono font-bold text-indigo-700">{s.slip_number}</td>
                        <td className="px-4 py-3 font-bold text-slate-900">{s.staff_name}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatPKR(s.base_salary, currency)}</td>
                        <td className="px-4 py-3 text-right text-rose-600 tabular-nums">-{formatPKR(s.attendance_cuts, currency)}</td>
                        <td className="px-4 py-3 text-right text-amber-700 tabular-nums">-{formatPKR(s.advance_cuts, currency)}</td>
                        <td className="px-4 py-3 text-right font-extrabold text-slate-900 tabular-nums">{formatPKR(s.net_payable, currency)}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${s.status === 'Paid' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                            {s.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {s.status !== 'Paid' && (
                            <button onClick={() => paySlip.mutate(s.id)} className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                              <CheckCircle2 className="w-3 h-3" /> Pay Slip
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3 text-left">Staff</th>
                    <th className="px-4 py-3 text-left">Date</th>
                    <th className="px-4 py-3 text-left">Deduct Month</th>
                    <th className="px-4 py-3 text-left">Reason</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payrollData.advances.map((a: any) => (
                    <tr key={a.id}>
                      <td className="px-4 py-3 font-bold text-slate-900">{a.staff_name}</td>
                      <td className="px-4 py-3">{a.date}</td>
                      <td className="px-4 py-3 font-mono">{a.month_to_deduct}</td>
                      <td className="px-4 py-3">{a.reason}</td>
                      <td className="px-4 py-3 text-right font-extrabold">{formatPKR(a.amount, currency)}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${a.status === 'Deducted' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                          {a.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add/Edit Staff Modal */}
      {staffModal && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">{staffForm.id ? 'Edit Staff Member' : 'Add Staff Member'}</h3>
              <button onClick={() => setStaffModal(false)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <input placeholder="Full Name *" value={staffForm.name} onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
            <input placeholder="Position (e.g. Technician, Cashier)" value={staffForm.position} onChange={(e) => setStaffForm({ ...staffForm, position: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
            <input placeholder="Phone Number" value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
            <input type="number" placeholder="Monthly Base Salary (PKR)" value={staffForm.baseSalary} onChange={(e) => setStaffForm({ ...staffForm, baseSalary: Number(e.target.value) })} className="w-full px-3 py-2 border rounded-xl text-sm font-bold" />
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setStaffModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer">Cancel</button>
              <button onClick={() => saveStaff.mutate()} className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">Save</button>
            </div>
          </div>
        </div>
      )}

      {/* Advance Cash Modal */}
      {advModal && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-3">
            <h3 className="font-bold text-slate-900">Disburse Advance Cash — {advModal.name}</h3>
            <input type="number" placeholder="Amount (PKR)" value={advAmount} onChange={(e) => setAdvAmount(Number(e.target.value))} className="w-full px-3 py-2 border rounded-xl text-sm font-bold" />
            <input type="month" value={advMonth} onChange={(e) => setAdvMonth(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            <input placeholder="Reason" value={advReason} onChange={(e) => setAdvReason(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setAdvModal(null)} className="px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer">Cancel</button>
              <button onClick={() => issueAdvance.mutate()} className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">Disburse</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
