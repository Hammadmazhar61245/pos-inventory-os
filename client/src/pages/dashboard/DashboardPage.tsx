import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  PlusCircle,
  PackagePlus,
  Boxes,
  ShoppingBag,
  Receipt,
  DollarSign,
  TrendingUp,
  ChevronRight,
  Eye,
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
import { api, formatPKR } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

export function DashboardPage() {
  const navigate = useNavigate();
  const { settings, setPrintJob } = useAppStore();
  const [chartTab, setChartTab] = useState<'hourly' | 'weekly'>('hourly');
  const [payTab, setPayTab] = useState<'today' | 'allTime'>('today');

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api('/api/reports/dashboard'),
  });

  if (isLoading || !data) {
    return <div className="p-8 text-sm text-slate-500">Loading store performance telemetry...</div>;
  }

  const currency = settings?.currency || 'PKR';
  const pay = payTab === 'today' ? data.paymentDistribution.today : data.paymentDistribution.allTime;
  const totalPayBase = Math.max(1, Math.max(0, pay.cashNet) + Math.max(0, pay.cardNet) + Math.max(0, pay.onlineNet));
  const cashPct = Math.round((Math.max(0, pay.cashNet) / totalPayBase) * 100);
  const cardPct = Math.round((Math.max(0, pay.cardNet) / totalPayBase) * 100);
  const onlinePct = Math.max(0, 100 - cashPct - cardPct);

  const donutData = [
    { name: 'Cash', value: Math.max(0, pay.cashNet), color: '#10B981' },
    { name: 'Card', value: Math.max(0, pay.cardNet), color: '#6366F1' },
    { name: 'Online', value: Math.max(0, pay.onlineNet), color: '#F59E0B' },
  ];

  const inv = data.inventoryHealth || { totalProducts: 1, normalStock: 0, lowStock: 0, outOfStock: 0, retailValuation: 0 };
  const invTotal = Math.max(1, inv.totalProducts);

  const handleOpenReceipt = async (saleId: string) => {
    const sale = await api(`/api/sales/${saleId}`);
    setPrintJob({ kind: 'thermal-receipt', data: sale });
  };

  return (
    <div className="space-y-6">
      {/* Header + Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Store Performance & Overview</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time sales, inventory telemetry, and financial health for{' '}
            <span className="font-semibold text-slate-700">{settings?.shopName || 'Your Store'}</span>
            {data.activeDate && <span className="ml-2 text-xs text-indigo-600 font-semibold">(Active Date: {data.activeDate})</span>}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => navigate('/pos')}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#5B3DF5] to-[#4F46E5] text-white text-xs font-bold shadow-sm hover:opacity-95 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" /> New POS Sale
          </button>
          <button
            onClick={() => navigate('/products/add')}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
          >
            <PackagePlus className="w-4 h-4 text-indigo-600" /> Add Product
          </button>
          <button
            onClick={() => navigate('/inventory')}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
          >
            <Boxes className="w-4 h-4 text-slate-600" /> View Stock
          </button>
        </div>
      </div>

      {/* 3 Primary KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs flex items-start justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Today&apos;s Sales</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">
              {formatPKR(data.kpis.todaySales, currency)}
            </div>
            <div className="flex items-center gap-1 text-xs font-semibold text-emerald-600 mt-2">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>{data.kpis.salesDeltaPct >= 0 ? `+${data.kpis.salesDeltaPct}%` : `${data.kpis.salesDeltaPct}%`}</span>
              <span className="text-slate-400 font-normal">vs previous day</span>
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <ShoppingBag className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs flex items-start justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Today&apos;s Orders</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">
              {data.kpis.todayOrders} Invoices
            </div>
            <div className="flex items-center gap-1 text-xs font-semibold text-emerald-600 mt-2">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Active billing velocity</span>
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
            <Receipt className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs flex items-start justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Gross Revenue</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">
              {formatPKR(data.kpis.grossRevenue, currency)}
            </div>
            <div className="flex items-center gap-1 text-xs font-semibold text-emerald-600 mt-2">
              <TrendingUp className="w-3.5 h-3.5" />
              <span className="text-slate-400 font-normal">All-time cumulative</span>
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Charts Row (2:1 Split) */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Left: Sales & Revenue Analytics */}
        <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-200/90 p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">Sales & Revenue Analytics</h2>
              <p className="text-xs text-slate-500">
                {chartTab === 'hourly' ? 'Hourly sales curve and performance trend' : '7-day daily revenue trend'}
              </p>
            </div>
            <div className="inline-flex bg-slate-100 p-1 rounded-xl">
              <button
                onClick={() => setChartTab('hourly')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  chartTab === 'hourly' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                Hourly Curve
              </button>
              <button
                onClick={() => setChartTab('weekly')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  chartTab === 'weekly' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                Weekly Performance
              </button>
            </div>
          </div>

          <div className="h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartTab === 'hourly' ? data.hourlyCurve : data.weeklyCurve}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#4F46E5" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  formatter={(v: any) => [formatPKR(v, currency), 'Sales']}
                  contentStyle={{ borderRadius: 12, border: '1px solid #E2E8F0', fontSize: 12 }}
                />
                <Area
                  type="monotone"
                  dataKey="amount"
                  stroke="#4F46E5"
                  strokeWidth={2.5}
                  fill="url(#revGrad)"
                  dot={{ r: 4, fill: '#fff', stroke: '#4F46E5', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right: Payment Distribution */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2 mb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Payment Distribution</h2>
                <p className="text-xs text-slate-500">Net balance across cash, card & bank</p>
              </div>
              <div className="inline-flex bg-slate-100 p-0.5 rounded-lg text-[11px]">
                <button
                  onClick={() => setPayTab('today')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    payTab === 'today' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Today
                </button>
                <button
                  onClick={() => setPayTab('allTime')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    payTab === 'allTime' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  All Time
                </button>
              </div>
            </div>

            <div className="px-3 py-2 rounded-xl bg-indigo-50/70 border border-indigo-100 text-[11px] text-slate-600 flex items-center justify-between mb-3">
              <span>Includes Sales, Udhar (+), Warranty/Repairs (+), Expenses & Salaries (-)</span>
              <span className="font-bold text-indigo-700 uppercase shrink-0 ml-2">
                {payTab === 'today' ? "Today's Net" : 'All Net'}
              </span>
            </div>

            <div className="flex items-center gap-4 my-2">
              <div className="w-36 h-36 relative shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={donutData} dataKey="value" innerRadius={44} outerRadius={62} paddingAngle={2}>
                      {donutData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-[9px] font-bold uppercase text-slate-400">Total</span>
                  <span className="text-xs font-extrabold text-slate-900 tabular-nums">
                    {formatPKR(pay.netBalance, currency)}
                  </span>
                </div>
              </div>
              <div className="flex-1 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-600">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Cash
                  </span>
                  <span className="font-bold text-slate-900">{cashPct}%</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-600">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Card
                  </span>
                  <span className="font-bold text-slate-900">{cardPct}%</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-600">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Online
                  </span>
                  <span className="font-bold text-slate-900">{onlinePct}%</span>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-3 mt-2">
            <div className="grid grid-cols-3 gap-2">
              <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-center">
                <div className="text-[9px] font-bold uppercase text-emerald-700">Cash Net</div>
                <div className="text-xs font-extrabold text-slate-900 mt-0.5 tabular-nums">{formatPKR(pay.cashNet, currency)}</div>
                <div className="text-[9px] text-emerald-700 mt-0.5">
                  +{Math.round(pay.cashInflows).toLocaleString()} / -{Math.round(pay.cashOutflows).toLocaleString()}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-200/80 text-center">
                <div className="text-[9px] font-bold uppercase text-sky-700">Card Net</div>
                <div className="text-xs font-extrabold text-slate-900 mt-0.5 tabular-nums">{formatPKR(pay.cardNet, currency)}</div>
                <div className="text-[9px] text-sky-700 mt-0.5">+{Math.round(pay.cardInflows).toLocaleString()} in</div>
              </div>
              <div className="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200/80 text-center">
                <div className="text-[9px] font-bold uppercase text-indigo-700">Online / Bank</div>
                <div className="text-xs font-extrabold text-slate-900 mt-0.5 tabular-nums">{formatPKR(pay.onlineNet, currency)}</div>
                <div className="text-[9px] text-indigo-700 mt-0.5">
                  +{Math.round(pay.onlineInflows).toLocaleString()} / -{Math.round(pay.onlineOutflows).toLocaleString()}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-100">
              <span>Udhar: <strong className="text-emerald-600">+{formatPKR(pay.udharRecovered, currency)}</strong></span>
              <span>Warranty: <strong className="text-indigo-600">+{formatPKR(pay.warrantyAndRepairInflows, currency)}</strong></span>
              <span>Expenses: <strong className="text-rose-600">-{formatPKR(pay.operatingExpenses, currency)}</strong></span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 3-Column Row (Screenshot #2) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Top Selling Products */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Top Selling Products</h3>
              <p className="text-[11px] text-slate-500">Highest grossing equipment</p>
            </div>
            <button onClick={() => navigate('/reports/performance')} className="text-xs font-semibold text-indigo-600 flex items-center gap-0.5 hover:underline cursor-pointer">
              View all <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-3">
            {data.topSelling.map((p: any, idx: number) => (
              <div key={idx} className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 last:border-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 truncate">{p.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {p.qty} sold · <span className="font-semibold text-emerald-700">{formatPKR(p.revenue, currency)}</span>
                    </div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-medium shrink-0 max-w-[110px] truncate">
                  {p.category}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Transactions */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Recent Transactions</h3>
              <p className="text-[11px] text-slate-500">Latest completed invoices</p>
            </div>
            <button onClick={() => navigate('/sales')} className="text-xs font-semibold text-indigo-600 flex items-center gap-0.5 hover:underline cursor-pointer">
              Sale History <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-3">
            {data.recentTransactions.map((tx: any) => (
              <div key={tx.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 last:border-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900">{tx.invoiceNumber}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        tx.paymentMethod === 'Online'
                          ? 'bg-amber-50 text-amber-700'
                          : tx.paymentMethod === 'Credit'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {tx.paymentMethod}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">{tx.customerName}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-slate-900 tabular-nums">{formatPKR(tx.grandTotal, currency)}</div>
                  <button
                    onClick={() => handleOpenReceipt(tx.id)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                  >
                    <Eye className="w-3 h-3" /> Receipt
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Inventory Health */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Inventory Health</h3>
                <p className="text-[11px] text-slate-500">Real-time stock level ratios</p>
              </div>
              <button onClick={() => navigate('/inventory')} className="text-xs font-semibold text-indigo-600 flex items-center gap-0.5 hover:underline cursor-pointer">
                Manage <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Segmented Progress Bar */}
            <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden flex mb-5">
              <div style={{ width: `${(inv.normalStock / invTotal) * 100}%` }} className="bg-emerald-500" />
              <div style={{ width: `${(inv.lowStock / invTotal) * 100}%` }} className="bg-amber-400" />
              <div style={{ width: `${(inv.outOfStock / invTotal) * 100}%` }} className="bg-rose-500" />
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> In Stock (Normal)
                </span>
                <span className="font-bold text-slate-900">{inv.normalStock} items</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Low Stock (&lt; 5 units)
                </span>
                <span className="font-bold text-amber-600">{inv.lowStock} items</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Out of Stock (Zero)
                </span>
                <span className="font-bold text-rose-600">{inv.outOfStock} items</span>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between">
            <span className="text-xs text-slate-500 font-medium">Total Inventory Valuation</span>
            <span className="text-sm font-extrabold text-indigo-700 tabular-nums">
              {formatPKR(inv.retailValuation, currency)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
