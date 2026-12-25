import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Wallet,
  BookOpen,
  Receipt,
  Landmark,
  TrendingUp,
  Download,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  ArrowDownLeft,
  X,
  CheckCircle2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { api, exportTablePDF, formatPKR, formatSignedPKR, getDateRangePreset } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

export function AccountsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { settings, setPrintJob } = useAppStore();
  const currency = settings?.currency || 'PKR';

  const tab = location.pathname.endsWith('/credit')
    ? 'credit'
    : location.pathname.endsWith('/expenses')
      ? 'expenses'
      : location.pathname.endsWith('/banks')
        ? 'banks'
        : location.pathname.endsWith('/pnl')
          ? 'pnl'
          : 'overview';

  const [preset, setPreset] = useState('All Time');
  const [catFilter, setCatFilter] = useState('All');
  const [tenderFilter, setTenderFilter] = useState('All');
  const [search, setSearch] = useState('');

  // Udhar Credit states
  const [creditView, setCreditView] = useState<'accounts' | 'khata'>('accounts');
  const [creditStatus, setCreditStatus] = useState('All');
  const [receiveModal, setReceiveModal] = useState<any>(null);
  const [receiveAmt, setReceiveAmt] = useState(0);
  const [receiveMethod, setReceiveMethod] = useState('Cash');
  const [receiveBankId, setReceiveBankId] = useState('');

  // Expenses form states
  const [expSubTab, setExpSubTab] = useState<'record' | 'history' | 'categories'>('record');
  const [expForm, setExpForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    category: 'Staff Salary',
    title: '',
    amount: 0,
    paymentMethod: 'Cash',
    bankAccountId: '',
    notes: '',
  });
  const [newExpCat, setNewExpCat] = useState('');

  // Bank Management states
  const [revealedAcc, setRevealedAcc] = useState<Record<string, boolean>>({});
  const [bankModal, setBankModal] = useState(false);
  const [bankForm, setBankForm] = useState({ name: '', code: '' });
  const [accModal, setAccModal] = useState(false);
  const [accForm, setAccForm] = useState({ bankId: '', accountTitle: '', accountNumber: '', accountType: 'Current', branchName: '', openingBalance: 0 });

  // P&L states
  const [pnlTab, setPnlTab] = useState<'products' | 'sales' | 'returns' | 'purchases' | 'expenses'>('products');
  const [pnlSearch, setPnlSearch] = useState('');
  const [toast, setToast] = useState('');

  const range = getDateRangePreset(preset);

  const { data: overview } = useQuery({
    queryKey: ['accounts-overview', preset, catFilter, tenderFilter, search],
    queryFn: () =>
      api(
        `/api/accounts/overview?startDate=${range.startDate}&endDate=${range.endDate}&category=${encodeURIComponent(catFilter)}&tender=${encodeURIComponent(tenderFilter)}&search=${encodeURIComponent(search)}`
      ),
    enabled: tab === 'overview',
  });

  const { data: creditData } = useQuery({
    queryKey: ['accounts-credit', search, creditStatus],
    queryFn: () => api(`/api/accounts/credit?search=${encodeURIComponent(search)}&status=${encodeURIComponent(creditStatus)}`),
    enabled: tab === 'credit',
  });

  const { data: expData } = useQuery({
    queryKey: ['accounts-expenses'],
    queryFn: () => api('/api/accounts/expenses'),
    enabled: tab === 'expenses',
  });

  const { data: bankData } = useQuery({
    queryKey: ['accounts-banks'],
    queryFn: () => api('/api/accounts/banks'),
  });

  const { data: pnlData } = useQuery({
    queryKey: ['accounts-pnl', preset],
    queryFn: () => api(`/api/accounts/pnl?startDate=${range.startDate}&endDate=${range.endDate}`),
    enabled: tab === 'pnl',
  });

  const notify = (t: string) => {
    setToast(t);
    setTimeout(() => setToast(''), 3000);
  };

  const receiveCredit = useMutation({
    mutationFn: () =>
      api(`/api/accounts/credit/${receiveModal.id}/receive`, {
        method: 'POST',
        body: JSON.stringify({ amount: receiveAmt, paymentMethod: receiveMethod, bankAccountId: receiveBankId || null }),
      }),
    onSuccess: (r) => {
      setReceiveModal(null);
      qc.invalidateQueries({ queryKey: ['accounts-credit'] });
      qc.invalidateQueries({ queryKey: ['accounts-overview'] });
      qc.invalidateQueries({ queryKey: ['accounts-banks'] });
      notify(`Udhar Recovery ${r.receiptNumber} recorded!`);
    },
  });

  const createExpense = useMutation({
    mutationFn: () => api('/api/accounts/expenses', { method: 'POST', body: JSON.stringify(expForm) }),
    onSuccess: (r) => {
      setExpForm({ ...expForm, title: '', amount: 0, notes: '' });
      qc.invalidateQueries({ queryKey: ['accounts-expenses'] });
      qc.invalidateQueries({ queryKey: ['accounts-overview'] });
      notify(`Expense ${r.voucherNumber} saved!`);
    },
    onError: (err: any) => alert(err.message),
  });

  const createExpCat = useMutation({
    mutationFn: () => api('/api/accounts/expense-categories', { method: 'POST', body: JSON.stringify({ name: newExpCat }) }),
    onSuccess: () => {
      setNewExpCat('');
      qc.invalidateQueries({ queryKey: ['accounts-expenses'] });
    },
  });

  const createBank = useMutation({
    mutationFn: () => api('/api/accounts/banks', { method: 'POST', body: JSON.stringify(bankForm) }),
    onSuccess: () => {
      setBankModal(false);
      setBankForm({ name: '', code: '' });
      qc.invalidateQueries({ queryKey: ['accounts-banks'] });
    },
  });

  const createBankAcc = useMutation({
    mutationFn: () => api('/api/accounts/bank-accounts', { method: 'POST', body: JSON.stringify(accForm) }),
    onSuccess: () => {
      setAccModal(false);
      setAccForm({ bankId: '', accountTitle: '', accountNumber: '', accountType: 'Current', branchName: '', openingBalance: 0 });
      qc.invalidateQueries({ queryKey: ['accounts-banks'] });
    },
  });

  const banks = bankData?.banks || [];
  const bankAccounts = bankData?.accounts || [];

  return (
    <div className="space-y-6">
      {/* Header + 5 Module Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Accounts &amp; Financial Ledger</h1>
          <p className="text-sm text-slate-500 mt-0.5">Unified double-sided cashbook, Udhar khata, expenses, bank reserves &amp; real-time P&amp;L</p>
        </div>
        <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-xs">
          {[
            { key: 'overview', label: 'Overview & Ledger', to: '/accounts', icon: Wallet },
            { key: 'credit', label: 'Customer Credit (Udhar)', to: '/accounts/credit', icon: BookOpen },
            { key: 'expenses', label: 'Expenses', to: '/accounts/expenses', icon: Receipt },
            { key: 'banks', label: 'Bank Management', to: '/accounts/banks', icon: Landmark },
            { key: 'pnl', label: 'Profit & Loss (P&L)', to: '/accounts/pnl', icon: TrendingUp },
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

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {toast}
        </div>
      )}

      {/* ==================== TAB 1: OVERVIEW & LEDGER ==================== */}
      {tab === 'overview' && overview && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {['Today', 'Yesterday', 'Last 7 Days', 'This Month', 'This Year', 'All Time'].map((p) => (
                <button
                  key={p}
                  onClick={() => setPreset(p)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    preset === p ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <button
              onClick={() =>
                exportTablePDF({
                  title: 'Accounts & Financial Ledger',
                  subtitle: `Period: ${preset} · Net Balance: ${formatPKR(overview.summary.netBalance, currency)}`,
                  shopName: settings?.shopName,
                  columns: ['Voucher #', 'Date', 'Type', 'Party', 'Tender', 'Amount'],
                  rows: overview.ledger.slice(0, 120).map((r: any) => [
                    r.voucherNumber,
                    r.date,
                    r.type,
                    r.partyName,
                    r.tender,
                    formatSignedPKR(r.amount, currency),
                  ]),
                  filename: 'accounts-ledger.pdf',
                })
              }
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export PDF
            </button>
          </div>

          {/* 4 Financial KPI Cards (Screenshot #36) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="text-[10px] font-bold uppercase text-slate-400">Net Audited Balance</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{formatPKR(overview.summary.netBalance, currency)}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                Inflows: <strong className="text-emerald-600">+{Math.round(overview.summary.totalInflows).toLocaleString()}</strong> · Outflows: <strong className="text-rose-600">-{Math.round(overview.summary.totalOutflows).toLocaleString()}</strong>
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-emerald-200 p-5">
              <div className="text-[10px] font-bold uppercase text-emerald-600">Cash in Drawer</div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">{formatPKR(overview.summary.cashNet, currency)}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                +{Math.round(overview.summary.cashInflows).toLocaleString()} in · -{Math.round(overview.summary.cashOutflows).toLocaleString()} out
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-indigo-200 p-5">
              <div className="text-[10px] font-bold uppercase text-indigo-600">Card Revenue</div>
              <div className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">{formatPKR(overview.summary.cardNet, currency)}</div>
              <div className="text-[11px] text-slate-500 mt-1">POS Card Terminals</div>
            </div>
            <div className="bg-white rounded-2xl border border-amber-200 p-5">
              <div className="text-[10px] font-bold uppercase text-amber-600">Online / Bank Net</div>
              <div className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">{formatPKR(overview.summary.onlineNet, currency)}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                +{Math.round(overview.summary.onlineInflows).toLocaleString()} in · -{Math.round(overview.summary.onlineOutflows).toLocaleString()} out
              </div>
            </div>
          </div>

          {/* Disbursed Alerts (Screenshot #36) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-3">
              <div className="text-xs">
                <div className="font-extrabold text-rose-900">Customer Returns Disbursed ({overview.summary.returnsCount} returns)</div>
                <div className="text-rose-700 mt-0.5">
                  A total of <strong>{formatPKR(overview.summary.returnsTotal, currency)}</strong> was deducted and returned items restored to stock.
                </div>
              </div>
              <button onClick={() => setCatFilter('Sale Return')} className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-[11px] font-bold shrink-0 cursor-pointer">
                View Returns
              </button>
            </div>
            <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-between gap-3">
              <div className="text-xs">
                <div className="font-extrabold text-indigo-900">Supplier Payments Disbursed ({overview.summary.supplierPaymentsCount} vouchers)</div>
                <div className="text-indigo-700 mt-0.5">
                  A total of <strong>{formatPKR(overview.summary.supplierPaymentsTotal, currency)}</strong> was deducted as vendor clearing payments.
                </div>
              </div>
              <button onClick={() => setCatFilter('Supplier Payment')} className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-[11px] font-bold shrink-0 cursor-pointer">
                View Vouchers
              </button>
            </div>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5">
              <h3 className="text-sm font-bold text-slate-900">Revenue Performance Curve</h3>
              <p className="text-xs text-slate-500 mb-4">Hourly inflows for audited transactions</p>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={overview.revenueCurve}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                    <XAxis dataKey="time" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                    <Tooltip formatter={(v: any) => [formatPKR(v, currency), 'Inflow']} />
                    <Area type="monotone" dataKey="amount" stroke="#4F46E5" fill="#4F46E5" fillOpacity={0.14} strokeWidth={2.5} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <h3 className="text-sm font-bold text-slate-900">Tender Breakdown</h3>
              <p className="text-xs text-slate-500 mb-2">Proportion by payment method</p>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={[
                        { name: 'Cash', value: Math.max(0, overview.summary.cashNet), color: '#10B981' },
                        { name: 'Card', value: Math.max(0, overview.summary.cardNet), color: '#6366F1' },
                        { name: 'Online', value: Math.max(0, overview.summary.onlineNet), color: '#F59E0B' },
                      ]}
                      dataKey="value"
                      innerRadius={48}
                      outerRadius={72}
                    >
                      <Cell fill="#10B981" />
                      <Cell fill="#6366F1" />
                      <Cell fill="#F59E0B" />
                    </Pie>
                    <Tooltip formatter={(v: any) => formatPKR(v, currency)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Unified Transaction Ledger Table (Screenshot #37) */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100 space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: 'All', label: `All (${overview.counts.all})` },
                  { key: 'Inflows', label: `Inflows (+)` },
                  { key: 'Outflows', label: `Outflows (-)` },
                  { key: 'Sale', label: `Sales (${overview.counts.sales})` },
                  { key: 'Udhar Recovery', label: `Udhar Recoveries (${overview.counts.udhar})` },
                  { key: 'Expense', label: `Expenses (${overview.counts.expenses})` },
                  { key: 'Supplier Payment', label: `Suppliers (${overview.counts.suppliers})` },
                  { key: 'Sale Return', label: `Sale Returns (${overview.counts.saleReturns})` },
                ].map((c) => (
                  <button
                    key={c.key}
                    onClick={() => setCatFilter(c.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                      catFilter === c.key ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search voucher #, customer, payee, or description..."
                  className="flex-1 min-w-[220px] max-w-md px-3.5 py-2 text-xs border border-slate-200 rounded-xl"
                />
                <div className="flex gap-1.5">
                  {['All', 'Cash', 'Card', 'Online'].map((t) => (
                    <button
                      key={t}
                      onClick={() => setTenderFilter(t)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                        tenderFilter === t ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3 text-left">Ref / Voucher #</th>
                    <th className="px-4 py-3 text-left">Date</th>
                    <th className="px-4 py-3 text-left">Customer / Payee</th>
                    <th className="px-4 py-3 text-left">Tender / Account</th>
                    <th className="px-4 py-3 text-left">Description</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Audit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overview.ledger.slice(0, 80).map((r: any) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5">
                        <div className="font-mono font-bold text-slate-900">{r.voucherNumber}</div>
                        <span className="text-[10px] font-bold text-indigo-600">{r.type}</span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{r.date}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-bold text-slate-900">{r.partyName}</div>
                        {r.refNo && <div className="text-[10px] text-slate-400">Ref: {r.refNo}</div>}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          r.direction === 'Inflow' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                        }`}>
                          {r.tender} ({r.direction})
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 max-w-xs truncate">{r.description}</td>
                      <td className={`px-4 py-2.5 text-right font-extrabold tabular-nums ${r.amount >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {formatSignedPKR(r.amount, currency)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {r.type === 'Sale' && (
                          <button
                            onClick={async () => {
                              const sale = await api(`/api/sales/${r.sourceId}`);
                              setPrintJob({ kind: 'thermal-receipt', data: sale });
                            }}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-bold text-[10px] cursor-pointer"
                          >
                            Receipt
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ==================== TAB 2: CUSTOMER CREDIT (UDHAR) ==================== */}
      {tab === 'credit' && creditData && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-rose-200 p-5">
              <div className="text-[10px] font-bold uppercase text-rose-500">Total Outstanding (Udhar)</div>
              <div className="text-2xl font-extrabold text-rose-600 mt-1 tabular-nums">{formatPKR(creditData.kpis.totalOutstanding, currency)}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Across {creditData.kpis.activeCreditCustomers} credit customer(s)</div>
            </div>
            <div className="bg-white rounded-2xl border border-emerald-200 p-5">
              <div className="text-[10px] font-bold uppercase text-emerald-600">Total Credit Recovered</div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">{formatPKR(creditData.kpis.totalRecovered, currency)}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Collected &amp; synced with accounts</div>
            </div>
            <div className="bg-white rounded-2xl border border-amber-200 p-5">
              <div className="text-[10px] font-bold uppercase text-amber-600">Overdue Due Date</div>
              <div className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">{formatPKR(creditData.kpis.overdueAmount, currency)}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{creditData.kpis.overdueCount} overdue invoice(s)</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="text-[10px] font-bold uppercase text-slate-400">Active Credit Customers</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1">{creditData.kpis.activeCreditCustomers}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{creditData.kpis.totalCreditInvoices} total credit invoices</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-bold">
                <button onClick={() => setCreditView('accounts')} className={`px-3.5 py-1.5 rounded-lg cursor-pointer ${creditView === 'accounts' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>
                  Customer Accounts &amp; Balances ({creditData.items.length})
                </button>
                <button onClick={() => setCreditView('khata')} className={`px-3.5 py-1.5 rounded-lg cursor-pointer ${creditView === 'khata' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>
                  General Khata Ledger ({creditData.khataEntries.length})
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['All', 'Due / Overdue', 'Overdue Only', 'Fully Settled'].map((st) => (
                  <button key={st} onClick={() => setCreditStatus(st)} className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${creditStatus === st ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {creditView === 'accounts' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3 text-left">Customer Details</th>
                      <th className="px-4 py-3 text-left">Invoice / Bill #</th>
                      <th className="px-4 py-3 text-left">Sale Date</th>
                      <th className="px-4 py-3 text-right">Total Bill</th>
                      <th className="px-4 py-3 text-right">Paid So Far</th>
                      <th className="px-4 py-3 text-right">Balance Due</th>
                      <th className="px-4 py-3 text-left">Due Date</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {creditData.items.map((r: any) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{r.customerName}</div>
                          <div className="text-[10px] text-slate-500">{r.customerPhone}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-indigo-700">{r.invoiceNumber}</div>
                          <div className="text-[10px] text-slate-400">Bill: {r.billNumber}</div>
                        </td>
                        <td className="px-4 py-3">{r.saleDate}</td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums">{formatPKR(r.totalBill, currency)}</td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-700 tabular-nums">{formatPKR(r.paidSoFar, currency)}</td>
                        <td className={`px-4 py-3 text-right font-extrabold tabular-nums ${r.balanceDue > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                          {formatPKR(r.balanceDue, currency)}
                        </td>
                        <td className="px-4 py-3">{r.dueDate || '—'}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            r.status === 'Settled' ? 'bg-emerald-50 text-emerald-700' : r.status === 'Overdue' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'
                          }`}>
                            {r.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {r.balanceDue > 0 && (
                            <button
                              onClick={() => {
                                setReceiveModal(r);
                                setReceiveAmt(r.balanceDue);
                              }}
                              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <ArrowDownLeft className="w-3.5 h-3.5" /> Receive
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3 text-left">Receipt #</th>
                      <th className="px-4 py-3 text-left">Date</th>
                      <th className="px-4 py-3 text-left">Customer</th>
                      <th className="px-4 py-3 text-left">Invoice #</th>
                      <th className="px-4 py-3 text-left">Method</th>
                      <th className="px-4 py-3 text-right">Recovered Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {creditData.khataEntries.map((k: any) => (
                      <tr key={k.id}>
                        <td className="px-4 py-3 font-mono font-bold text-indigo-700">{k.receipt_number}</td>
                        <td className="px-4 py-3">{k.date}</td>
                        <td className="px-4 py-3 font-bold text-slate-900">{k.customer_name}</td>
                        <td className="px-4 py-3">{k.invoice_number}</td>
                        <td className="px-4 py-3">{k.payment_method}</td>
                        <td className="px-4 py-3 text-right font-extrabold text-emerald-700">+{formatPKR(k.amount, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: EXPENSES ==================== */}
      {tab === 'expenses' && expData && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Expenses Management &amp; Ledger</h2>
              <p className="text-xs text-slate-500">Record shop running expenses, refreshments, utility bills, and track outflows</p>
            </div>
            <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200 text-xs font-bold">
              <button onClick={() => setExpSubTab('record')} className={`px-3.5 py-1.5 rounded-lg cursor-pointer ${expSubTab === 'record' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>+ Record Expense</button>
              <button onClick={() => setExpSubTab('history')} className={`px-3.5 py-1.5 rounded-lg cursor-pointer ${expSubTab === 'history' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>History &amp; Ledger ({expData.items.length})</button>
              <button onClick={() => setExpSubTab('categories')} className={`px-3.5 py-1.5 rounded-lg cursor-pointer ${expSubTab === 'categories' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>Categories ({expData.categories.length})</button>
            </div>
          </div>

          {expSubTab === 'record' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-900">Record New Expense Entry</h3>
                  <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 font-mono text-[11px] font-bold">Auto Voucher: EXP</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Expense Date *</label>
                    <input type="date" value={expForm.date} onChange={(e) => setExpForm({ ...expForm, date: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-xl" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Expense Category *</label>
                    <select value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-xl bg-white">
                      {expData.categories.map((c: any) => <option key={c.id} value={c.name}>{c.name}</option>)}
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {expData.categories.map((c: any) => (
                    <button key={c.id} type="button" onClick={() => setExpForm({ ...expForm, category: c.name })} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${expForm.category === c.name ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 text-slate-600 border-slate-200'}`}>
                      {c.name}
                    </button>
                  ))}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Expense Purpose / Title *</label>
                  <input value={expForm.title} onChange={(e) => setExpForm({ ...expForm, title: e.target.value })} placeholder="e.g. Evening tea & snacks, WAPDA electricity bill..." className="w-full px-3.5 py-2.5 text-sm border rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Expense Amount ({currency}) *</label>
                  <input type="number" value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: Number(e.target.value) })} className="w-full px-3.5 py-2.5 text-base font-extrabold border rounded-xl" />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[100, 200, 500, 1000, 2000, 5000].map((inc) => (
                      <button key={inc} type="button" onClick={() => setExpForm({ ...expForm, amount: Number(expForm.amount || 0) + inc })} className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-xs font-bold cursor-pointer">
                        +{inc >= 1000 ? `${inc / 1000}k` : inc}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button type="button" onClick={() => setExpForm({ ...expForm, paymentMethod: 'Cash' })} className={`p-3.5 rounded-xl border text-left cursor-pointer ${expForm.paymentMethod === 'Cash' ? 'bg-emerald-50 border-emerald-500' : 'bg-white border-slate-200'}`}>
                    <div className="text-xs font-extrabold text-slate-900">Cash Drawer</div>
                    <div className="text-[11px] text-emerald-700 font-bold mt-0.5">Available: {formatPKR(expData.funds.cashAvailable, currency)}</div>
                  </button>
                  <button type="button" onClick={() => setExpForm({ ...expForm, paymentMethod: 'Online' })} className={`p-3.5 rounded-xl border text-left cursor-pointer ${expForm.paymentMethod === 'Online' ? 'bg-indigo-50 border-indigo-500' : 'bg-white border-slate-200'}`}>
                    <div className="text-xs font-extrabold text-slate-900">Bank Account / Online</div>
                    <div className="text-[11px] text-indigo-700 font-bold mt-0.5">Available: {formatPKR(expData.funds.bankAvailable, currency)}</div>
                  </button>
                </div>
                {expForm.paymentMethod === 'Online' && (
                  <select value={expForm.bankAccountId} onChange={(e) => setExpForm({ ...expForm, bankAccountId: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-xl bg-white">
                    <option value="">Select Bank Account</option>
                    {bankAccounts.map((a: any) => <option key={a.id} value={a.id}>{a.maskedLabel}</option>)}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => createExpense.mutate()}
                  className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold cursor-pointer"
                >
                  Save Expense Voucher
                </button>
              </div>

              <div className="space-y-4">
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5">
                  <div className="text-xs font-bold text-amber-800">Today&apos;s Outflow Summary ({expData.todaySummary.date})</div>
                  <div className="text-2xl font-extrabold text-amber-900 mt-1 tabular-nums">{formatPKR(expData.todaySummary.total, currency)}</div>
                  <div className="grid grid-cols-2 gap-2 mt-3 text-xs">
                    <div className="p-2.5 rounded-xl bg-white/80">
                      <div className="text-[10px] font-bold text-slate-400">CASH PAID</div>
                      <div className="font-extrabold text-slate-900">{formatPKR(expData.todaySummary.cash, currency)}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white/80">
                      <div className="text-[10px] font-bold text-slate-400">BANK PAID</div>
                      <div className="font-extrabold text-slate-900">{formatPKR(expData.todaySummary.bank, currency)}</div>
                    </div>
                  </div>
                </div>
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
                  <div className="font-bold text-xs text-slate-800">Recent Recorded Expenses</div>
                  {expData.items.slice(0, 6).map((ex: any) => (
                    <div key={ex.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex justify-between text-xs">
                      <div className="min-w-0 pr-2">
                        <div className="font-mono text-[10px] text-indigo-600 font-bold">{ex.voucher_number} · {ex.date}</div>
                        <div className="font-bold text-slate-900 truncate">{ex.title}</div>
                        <div className="text-[10px] text-slate-500">{ex.category} · {ex.payment_method}</div>
                      </div>
                      <div className="font-extrabold text-rose-600 shrink-0 tabular-nums">{formatPKR(ex.amount, currency)}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {expSubTab === 'history' && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3 text-left">Voucher #</th>
                    <th className="px-4 py-3 text-left">Date</th>
                    <th className="px-4 py-3 text-left">Title</th>
                    <th className="px-4 py-3 text-left">Category</th>
                    <th className="px-4 py-3 text-left">Method</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {expData.items.map((ex: any) => (
                    <tr key={ex.id}>
                      <td className="px-4 py-3 font-mono font-bold text-indigo-700">{ex.voucher_number}</td>
                      <td className="px-4 py-3">{ex.date}</td>
                      <td className="px-4 py-3 font-bold text-slate-900">{ex.title}</td>
                      <td className="px-4 py-3">{ex.category}</td>
                      <td className="px-4 py-3">{ex.payment_method}</td>
                      <td className="px-4 py-3 text-right font-extrabold text-rose-600">{formatPKR(ex.amount, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {expSubTab === 'categories' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-xl space-y-4">
              <div className="flex gap-2">
                <input value={newExpCat} onChange={(e) => setNewExpCat(e.target.value)} placeholder="New expense category name..." className="flex-1 px-3 py-2 text-sm border rounded-xl" />
                <button onClick={() => newExpCat.trim() && createExpCat.mutate()} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">+ Add</button>
              </div>
              <div className="space-y-2">
                {expData.categories.map((c: any) => (
                  <div key={c.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs font-bold">
                    <span>{c.name}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 4: BANK MANAGEMENT (Screenshot #40) ==================== */}
      {tab === 'banks' && bankData && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Bank Accounts &amp; Cash Reserve Management</h2>
              <p className="text-xs text-slate-500">Configure business bank accounts, masked account numbers, and monitor electronic deposits</p>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setBankModal(true)} className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer">
                Add Bank Name
              </button>
              <button onClick={() => { setAccForm({ ...accForm, bankId: banks[0]?.id || '' }); setAccModal(true); }} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">
                + Add Bank Account
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-gradient-to-br from-[#0F172A] to-[#1E293B] text-white rounded-2xl p-6 shadow-md">
              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">Total Bank Reserves</div>
              <div className="text-3xl font-extrabold mt-2 tabular-nums">{formatPKR(bankData.kpis.totalReserves, currency)}</div>
              <div className="text-xs text-slate-300 mt-1">Across {bankData.kpis.activeAccounts} active accounts</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-6">
              <div className="text-[10px] font-bold uppercase text-slate-400">Configured Banks</div>
              <div className="text-3xl font-extrabold text-slate-900 mt-2">{bankData.kpis.configuredBanks}</div>
              <div className="text-xs text-slate-500 mt-1">Commercial banking partners</div>
            </div>
            <div className="bg-white rounded-2xl border border-emerald-200 p-6">
              <div className="text-[10px] font-bold uppercase text-emerald-600">Bank Transactions Logged</div>
              <div className="text-3xl font-extrabold text-emerald-700 mt-2">{bankData.kpis.bankTransactions}</div>
              <div className="text-xs text-slate-500 mt-1">Sales, intakes &amp; vendor debits</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 bg-white p-4 rounded-2xl border border-slate-200">
            <span className="text-xs font-bold text-slate-500 mr-1">Commercial Banks ({banks.length}):</span>
            {banks.map((b: any) => (
              <span key={b.id} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800">
                {b.name} <span className="text-indigo-600 font-mono text-[10px]">{b.code}</span>
                <span className="text-slate-400 font-normal">({b.accountCount} acc)</span>
              </span>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {bankAccounts.map((acc: any) => {
              const show = Boolean(revealedAcc[acc.id]);
              return (
                <div key={acc.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 font-extrabold text-xs flex items-center justify-center">
                        {acc.bankName.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-extrabold text-slate-900 text-sm">{acc.bankName}</div>
                        <div className="text-[11px] text-slate-500">{acc.accountType} Account</div>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">● Active</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between font-mono text-xs font-bold text-slate-800">
                    <span>{show ? acc.accountNumber : `•••• •••• •••• ${String(acc.accountNumber).slice(-4)}`}</span>
                    <button onClick={() => setRevealedAcc((r) => ({ ...r, [acc.id]: !r[acc.id] }))} className="text-slate-400 hover:text-indigo-600 cursor-pointer">
                      {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="text-xs text-slate-600 space-y-0.5">
                    <div>Title: <strong className="text-slate-900">{acc.accountTitle}</strong></div>
                    {acc.branchName && <div>Branch: <strong className="text-slate-800">{acc.branchName}</strong></div>}
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase text-slate-400">Available Balance</span>
                    <span className="text-base font-extrabold text-emerald-700 tabular-nums">{formatPKR(acc.currentBalance, currency)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== TAB 5: PROFIT & LOSS (P&L) (Screenshot #41) ==================== */}
      {tab === 'pnl' && pnlData && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {['Today', 'Yesterday', 'Last 7 Days', 'This Month', 'This Year', 'All Time'].map((p) => (
                <button key={p} onClick={() => setPreset(p)} className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${preset === p ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>
                  {p}
                </button>
              ))}
            </div>
            <button
              onClick={() =>
                exportTablePDF({
                  title: 'Net Profit & Loss (P&L) Statement',
                  subtitle: `Period: ${preset} · Net Profit: ${formatPKR(pnlData.kpis.netProfit, currency)} (${pnlData.kpis.netMarginPercent}%)`,
                  shopName: settings?.shopName,
                  columns: ['Equipment', 'Net Sold', 'Unit Cost', 'COGS', 'Net Revenue', 'Gross Profit', 'Margin %'],
                  rows: pnlData.productProfit.slice(0, 80).map((p: any) => [
                    p.productName,
                    p.netSold,
                    formatPKR(p.unitCost, currency),
                    formatPKR(p.netCost, currency),
                    formatPKR(p.netRevenue, currency),
                    formatPKR(p.grossProfit, currency),
                    `${p.marginPercent}%`,
                  ]),
                  filename: 'profit-and-loss.pdf',
                })
              }
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Download PDF
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[10px] font-bold uppercase text-slate-400">Net Sales Revenue</div>
              <div className="text-lg font-extrabold text-slate-900 mt-1 tabular-nums">{formatPKR(pnlData.kpis.netSales, currency)}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">Ref: -{Math.round(pnlData.kpis.refundsTotal).toLocaleString()}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[10px] font-bold uppercase text-slate-400">Purchases (Net)</div>
              <div className="text-lg font-extrabold text-slate-900 mt-1 tabular-nums">{formatPKR(pnlData.kpis.netPurchases, currency)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-amber-200 p-4">
              <div className="text-[10px] font-bold uppercase text-amber-600">Product Cost (COGS)</div>
              <div className="text-lg font-extrabold text-amber-700 mt-1 tabular-nums">{formatPKR(pnlData.kpis.cogs, currency)}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">Delivered units only</div>
            </div>
            <div className="bg-white rounded-2xl border border-indigo-200 p-4">
              <div className="text-[10px] font-bold uppercase text-indigo-600">Gross Profit</div>
              <div className="text-lg font-extrabold text-indigo-700 mt-1 tabular-nums">{formatPKR(pnlData.kpis.grossProfit, currency)}</div>
              <div className="text-[10px] text-indigo-600 font-bold mt-0.5">Margin: {pnlData.kpis.grossMarginPercent}%</div>
            </div>
            <div className="bg-white rounded-2xl border border-rose-200 p-4">
              <div className="text-[10px] font-bold uppercase text-rose-500">Operating Expenses</div>
              <div className="text-lg font-extrabold text-rose-600 mt-1 tabular-nums">{formatPKR(pnlData.kpis.operatingExpenses, currency)}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">{pnlData.kpis.operatingExpenseCount} vouchers</div>
            </div>
            <div className="bg-emerald-50 rounded-2xl border border-emerald-300 p-4">
              <div className="text-[10px] font-bold uppercase text-emerald-700">Net Profit</div>
              <div className="text-lg font-extrabold text-emerald-800 mt-1 tabular-nums">{formatPKR(pnlData.kpis.netProfit, currency)}</div>
              <div className="text-[10px] font-bold text-emerald-700 mt-0.5">Margin: {pnlData.kpis.netMarginPercent}%</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: 'products', label: `Product-Wise Profit (${pnlData.productProfit.length})` },
                  { key: 'sales', label: `Sales Invoices (${pnlData.salesInvoices.length})` },
                  { key: 'returns', label: `Returns (${pnlData.returns.length})` },
                  { key: 'purchases', label: `Purchasing (${pnlData.purchases.length})` },
                  { key: 'expenses', label: `Operating Expenses (${pnlData.expenses.length})` },
                ].map((t) => (
                  <button key={t.key} onClick={() => setPnlTab(t.key as any)} className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${pnlTab === t.key ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                    {t.label}
                  </button>
                ))}
              </div>
              <input value={pnlSearch} onChange={(e) => setPnlSearch(e.target.value)} placeholder="Search products..." className="px-3 py-1.5 text-xs border rounded-xl" />
            </div>

            {pnlTab === 'products' && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3 text-left">Equipment / Model</th>
                      <th className="px-4 py-3 text-left">Barcode</th>
                      <th className="px-4 py-3 text-right">Net Sold</th>
                      <th className="px-4 py-3 text-right">Unit Cost</th>
                      <th className="px-4 py-3 text-right">Net COGS</th>
                      <th className="px-4 py-3 text-right">Net Revenue</th>
                      <th className="px-4 py-3 text-right">Gross Profit</th>
                      <th className="px-4 py-3 text-center">Margin %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pnlData.productProfit
                      .filter((p: any) => !pnlSearch || p.productName.toLowerCase().includes(pnlSearch.toLowerCase()))
                      .slice(0, 80)
                      .map((p: any, idx: number) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5">
                            <div className="font-bold text-slate-900">{p.productName}</div>
                            <div className="text-[10px] text-slate-400">{p.brand} · {p.category}</div>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[10px] text-slate-600 max-w-[140px] truncate">{p.barcodes || '—'}</td>
                          <td className="px-4 py-2.5 text-right font-bold tabular-nums">{p.netSold}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{formatPKR(p.unitCost, currency)}</td>
                          <td className="px-4 py-2.5 text-right font-bold text-amber-700 tabular-nums">{formatPKR(p.netCost, currency)}</td>
                          <td className="px-4 py-2.5 text-right font-bold text-slate-900 tabular-nums">{formatPKR(p.netRevenue, currency)}</td>
                          <td className="px-4 py-2.5 text-right font-extrabold text-emerald-700 tabular-nums">{formatPKR(p.grossProfit, currency)}</td>
                          <td className="px-4 py-2.5 text-center">
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                              {p.marginPercent}%
                            </span>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Receive Udhar Modal */}
      {receiveModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Receive Udhar Recovery</h3>
              <button onClick={() => setReceiveModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 text-xs">
              <div className="font-bold text-slate-900">{receiveModal.customerName} ({receiveModal.invoiceNumber})</div>
              <div className="text-rose-600 font-bold mt-0.5">Balance Due: {formatPKR(receiveModal.balanceDue, currency)}</div>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-600">Amount Received ({currency})</label>
                <input type="number" value={receiveAmt} onChange={(e) => setReceiveAmt(Number(e.target.value))} className="w-full mt-1 px-3 py-2 border rounded-xl text-sm font-bold" />
              </div>
              <div>
                <label className="font-bold text-slate-600">Payment Method</label>
                <select value={receiveMethod} onChange={(e) => setReceiveMethod(e.target.value)} className="w-full mt-1 px-3 py-2 border rounded-xl text-sm bg-white">
                  <option value="Cash">Cash Drawer</option>
                  <option value="Online">Online / Bank Transfer</option>
                </select>
              </div>
              {receiveMethod === 'Online' && (
                <select value={receiveBankId} onChange={(e) => setReceiveBankId(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                  <option value="">Select Bank Account</option>
                  {bankAccounts.map((a: any) => <option key={a.id} value={a.id}>{a.maskedLabel}</option>)}
                </select>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setReceiveModal(null)} className="px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer">Cancel</button>
              <button onClick={() => receiveCredit.mutate()} className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer">Confirm Receipt</button>
            </div>
          </div>
        </div>
      )}

      {/* Add Bank Modal */}
      {bankModal && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
            <h3 className="font-bold text-slate-900">Add Commercial Bank</h3>
            <input placeholder="Bank Name (e.g. HBL)" value={bankForm.name} onChange={(e) => setBankForm({ ...bankForm, name: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
            <input placeholder="Short Code (e.g. HBL)" value={bankForm.code} onChange={(e) => setBankForm({ ...bankForm, code: e.target.value.toUpperCase() })} className="w-full px-3 py-2 border rounded-xl text-sm font-mono" />
            <div className="flex justify-end gap-2">
              <button onClick={() => setBankModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer">Cancel</button>
              <button onClick={() => createBank.mutate()} className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">Add Bank</button>
            </div>
          </div>
        </div>
      )}

      {/* Add Bank Account Modal */}
      {accModal && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-3">
            <h3 className="font-bold text-slate-900">Add Bank Account</h3>
            <select value={accForm.bankId} onChange={(e) => setAccForm({ ...accForm, bankId: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
              {banks.map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <input placeholder="Account Title *" value={accForm.accountTitle} onChange={(e) => setAccForm({ ...accForm, accountTitle: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
            <input placeholder="Account Number *" value={accForm.accountNumber} onChange={(e) => setAccForm({ ...accForm, accountNumber: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm font-mono" />
            <input placeholder="Branch Name" value={accForm.branchName} onChange={(e) => setAccForm({ ...accForm, branchName: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
            <input type="number" placeholder="Opening Balance" value={accForm.openingBalance} onChange={(e) => setAccForm({ ...accForm, openingBalance: Number(e.target.value) })} className="w-full px-3 py-2 border rounded-xl text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setAccModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer">Cancel</button>
              <button onClick={() => createBankAcc.mutate()} className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">Save Account</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
