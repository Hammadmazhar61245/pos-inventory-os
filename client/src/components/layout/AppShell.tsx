import React, { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard,
  ShoppingCart,
  ReceiptText,
  FileSpreadsheet,
  ClipboardCheck,
  Wrench,
  Package,
  Boxes,
  Truck,
  Users,
  Wallet,
  ShieldCheck,
  BarChart3,
  Settings,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  Clock,
  PlusCircle,
  Bell,
  LogOut,
  UserCircle2,
  KeyRound,
  X,
  CheckCircle2,
} from 'lucide-react';
import { api, formatPKR } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

interface NavGroup {
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  to?: string;
  badgeKey?: 'quotations' | 'repairsPending' | 'securityPending';
  children?: Array<{ label: string; to: string }>;
}

const NAV_GROUPS: NavGroup[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, to: '/' },
  { key: 'pos', label: 'POS Terminal', icon: ShoppingCart, to: '/pos' },
  { key: 'sales', label: 'Sale History', icon: ReceiptText, to: '/sales' },
  {
    key: 'quotations',
    label: 'Quotation',
    icon: FileSpreadsheet,
    badgeKey: 'quotations',
    children: [
      { label: 'New Quotation', to: '/quotations/new' },
      { label: 'History / Ledger', to: '/quotations/history' },
    ],
  },
  {
    key: 'security',
    label: 'Security Register',
    icon: ClipboardCheck,
    children: [
      { label: 'New Entry', to: '/security/new' },
      { label: 'History / Ledger', to: '/security/history' },
    ],
  },
  {
    key: 'repairs',
    label: 'Repairing Lab',
    icon: Wrench,
    badgeKey: 'repairsPending',
    children: [
      { label: 'New Repair', to: '/repairs/new' },
      { label: 'History / Ledger', to: '/repairs/history' },
    ],
  },
  {
    key: 'products',
    label: 'Products',
    icon: Package,
    children: [
      { label: 'All Products', to: '/products' },
      { label: 'Add Product', to: '/products/add' },
      { label: 'Brands', to: '/products/brands' },
      { label: 'Categories', to: '/products/categories' },
      { label: 'Print Barcodes', to: '/products/barcodes' },
    ],
  },
  { key: 'inventory', label: 'Inventory', icon: Boxes, to: '/inventory' },
  {
    key: 'purchasing',
    label: 'Purchasing',
    icon: Truck,
    children: [
      { label: 'New Purchase', to: '/purchasing/new' },
      { label: 'Purchase History', to: '/purchasing/history' },
      { label: 'Purchase Ledger', to: '/purchasing/ledger' },
      { label: 'Suppliers', to: '/purchasing/suppliers' },
      { label: 'Supplier Payments', to: '/purchasing/payments' },
    ],
  },
  {
    key: 'staff',
    label: 'Staff Management',
    icon: Users,
    children: [
      { label: 'Staff', to: '/staff' },
      { label: 'Staff Attendance', to: '/staff/attendance' },
      { label: 'Staff Salary', to: '/staff/payroll' },
    ],
  },
  {
    key: 'accounts',
    label: 'Accounts',
    icon: Wallet,
    children: [
      { label: 'Overview & Ledger', to: '/accounts' },
      { label: 'Customer Credit', to: '/accounts/credit' },
      { label: 'Expenses', to: '/accounts/expenses' },
      { label: 'Bank Management', to: '/accounts/banks' },
      { label: 'Profit & Loss (P&L)', to: '/accounts/pnl' },
    ],
  },
  {
    key: 'warranty',
    label: 'Warranty Claim',
    icon: ShieldCheck,
    children: [
      { label: 'Warranty Claim', to: '/warranty' },
      { label: 'Repair Manager', to: '/warranty/manager' },
      { label: 'History / Ledger', to: '/warranty/ledger' },
    ],
  },
  {
    key: 'reports',
    label: 'Reports Center',
    icon: BarChart3,
    children: [
      { label: 'Product Costing', to: '/reports/costing' },
      { label: 'Sales Report', to: '/reports/sales' },
      { label: 'Stock Report', to: '/reports/stock' },
      { label: 'Inventory Valuation', to: '/reports/valuation' },
      { label: 'Accounts & Tax', to: '/reports/accounts-tax' },
      { label: 'Cash Flow Report', to: '/reports/cash-flow' },
      { label: 'Product Performance', to: '/reports/performance' },
    ],
  },
  { key: 'settings', label: 'Settings', icon: Settings, to: '/settings' },
];

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, settings, sidebarCollapsed, toggleSidebar, setUser } = useAppStore();

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [clock, setClock] = useState(() => new Date());
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwdMsg, setPwdMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 15000);
    return () => clearInterval(id);
  }, []);

  // Auto-expand sidebar group matching current route
  useEffect(() => {
    for (const g of NAV_GROUPS) {
      if (g.children?.some((c) => location.pathname === c.to || location.pathname.startsWith(`${c.to}/`))) {
        setExpanded((prev) => ({ ...prev, [g.key]: true }));
      }
    }
  }, [location.pathname]);

  // Global keyboard shortcuts (F2 -> POS Terminal)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        navigate('/pos');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api('/api/auth/notifications'),
    refetchInterval: 30000,
  });

  const { data: searchResults } = useQuery({
    queryKey: ['global-search', searchQuery],
    queryFn: () => api(`/api/auth/global-search?q=${encodeURIComponent(searchQuery)}`),
    enabled: searchQuery.trim().length >= 2,
  });

  const dateStr = clock.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const timeStr = clock.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

  const handleLogout = async () => {
    await api('/api/auth/logout', { method: 'POST' });
    setUser(null);
    navigate('/login');
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    try {
      await api('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(pwdForm),
      });
      setPwdMsg({ type: 'ok', text: 'Security password updated successfully.' });
      setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setTimeout(() => setPasswordModalOpen(false), 900);
    } catch (err: any) {
      setPwdMsg({ type: 'err', text: err.message });
    }
  };

  const shopName = settings?.shopName || 'Five Star Electronics Plus';
  const badges = notifData?.badges || {};

  return (
    <div className="flex h-screen overflow-hidden bg-[#F8FAFC]">
      {/* Dark Navy Left Sidebar */}
      <aside
        className={`${
          sidebarCollapsed ? 'w-[72px]' : 'w-[248px]'
        } no-print flex flex-col bg-[#0D111D] text-slate-300 transition-all duration-200 shrink-0 select-none border-r border-slate-800/80`}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between h-16 px-4 border-b border-slate-800/70">
          {!sidebarCollapsed && (
            <div className="min-w-0 pr-2">
              <div className="font-bold text-white text-[15px] tracking-tight truncate">{shopName}</div>
              <div className="text-[10px] font-semibold tracking-widest text-indigo-400 uppercase mt-0.5">
                POS & INVENTORY OS
              </div>
            </div>
          )}
          <button
            onClick={toggleSidebar}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            title={sidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
          {NAV_GROUPS.map((group) => {
            const Icon = group.icon;
            const badgeCount = group.badgeKey ? Number(badges[group.badgeKey] || 0) : 0;

            if (group.to) {
              return (
                <NavLink
                  key={group.key}
                  to={group.to}
                  end={group.to === '/'}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all ${
                      isActive
                        ? 'bg-gradient-to-r from-[#5B3DF5] to-[#4F46E5] text-white shadow-md shadow-indigo-950/50'
                        : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                    }`
                  }
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{group.label}</span>}
                </NavLink>
              );
            }

            const isGroupActive = group.children?.some(
              (c) => location.pathname === c.to || location.pathname.startsWith(`${c.to}/`)
            );
            const isOpen = Boolean(expanded[group.key]);

            return (
              <div key={group.key}>
                <button
                  onClick={() => {
                    if (sidebarCollapsed && group.children?.[0]) {
                      navigate(group.children[0].to);
                    } else {
                      setExpanded((prev) => ({ ...prev, [group.key]: !prev[group.key] }));
                    }
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all cursor-pointer ${
                    isGroupActive
                      ? 'bg-gradient-to-r from-[#5B3DF5] to-[#4F46E5] text-white shadow-md shadow-indigo-950/50'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-[18px] h-[18px] shrink-0" />
                    {!sidebarCollapsed && <span className="truncate">{group.label}</span>}
                  </span>
                  {!sidebarCollapsed && (
                    <span className="flex items-center gap-1.5">
                      {badgeCount > 0 && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                          {badgeCount}
                        </span>
                      )}
                      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </span>
                  )}
                </button>

                {!sidebarCollapsed && isOpen && group.children && (
                  <div className="mt-1 ml-3 pl-3 border-l border-slate-800 space-y-0.5">
                    {group.children.map((child) => (
                      <NavLink
                        key={child.to}
                        to={child.to}
                        end
                        className={({ isActive }) =>
                          `block px-3 py-2 rounded-lg text-[12.5px] font-medium transition-colors ${
                            isActive
                              ? 'bg-[#4F46E5]/90 text-white'
                              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                          }`
                        }
                      >
                        {child.label}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Footer Pill */}
        {!sidebarCollapsed && (
          <div className="p-3 border-t border-slate-800/70">
            <div className="px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-800 text-center text-[11px] font-medium text-slate-400 truncate">
              {settings?.quotationFooterNote?.split('(')[0]?.trim() || 'POS & Inventory OS'}
            </div>
          </div>
        )}
      </aside>

      {/* Right Main Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Global White Topbar */}
        <header className="no-print h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-4 shrink-0 z-30">
          {/* Global Search */}
          <div ref={searchRef} className="relative w-full max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search products, barcodes, or invoices..."
              className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 focus:bg-white transition"
            />
            {searchOpen && searchQuery.trim().length >= 2 && searchResults && (
              <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-2xl shadow-xl border border-slate-200 p-3 z-50 max-h-96 overflow-y-auto">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Quick Results</span>
                  <button onClick={() => setSearchOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {searchResults.products?.length > 0 && (
                  <div className="mb-3">
                    <div className="text-[10px] font-bold uppercase text-indigo-600 mb-1">Products</div>
                    {searchResults.products.map((p: any) => (
                      <button
                        key={p.id}
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery('');
                          navigate(`/products?search=${encodeURIComponent(p.name)}`);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-50 flex items-center justify-between text-xs cursor-pointer"
                      >
                        <span className="font-medium text-slate-800 truncate pr-2">{p.name}</span>
                        <span className="font-mono-num text-indigo-600 font-semibold shrink-0">
                          {formatPKR(p.price)} · {p.stock} qty
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {searchResults.invoices?.length > 0 && (
                  <div>
                    <div className="text-[10px] font-bold uppercase text-emerald-600 mb-1">Invoices</div>
                    {searchResults.invoices.map((inv: any) => (
                      <button
                        key={inv.id}
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery('');
                          navigate(`/sales?search=${encodeURIComponent(inv.invoiceNumber)}`);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-50 flex items-center justify-between text-xs cursor-pointer"
                      >
                        <span className="font-semibold text-slate-800">
                          {inv.invoiceNumber} · {inv.customerName}
                        </span>
                        <span className="font-mono-num text-emerald-700 font-semibold">{formatPKR(inv.grandTotal)}</span>
                      </button>
                    ))}
                  </div>
                )}
                {!searchResults.products?.length && !searchResults.invoices?.length && (
                  <p className="text-xs text-slate-400 text-center py-4">No matching products or invoices found.</p>
                )}
              </div>
            )}
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden lg:flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-indigo-50/70 border border-indigo-100 text-xs font-medium text-slate-700">
              <Clock className="w-3.5 h-3.5 text-indigo-500" />
              <span>{dateStr}</span>
              <span className="text-slate-300">|</span>
              <span className="font-semibold text-indigo-700 tabular-nums">{timeStr}</span>
            </div>

            <button
              onClick={() => navigate('/pos')}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-[#5B3DF5] to-[#4F46E5] hover:from-[#4F46E5] hover:to-[#4338CA] text-white text-xs font-semibold shadow-sm shadow-indigo-500/25 transition cursor-pointer"
              title="Shortcut: F2"
            >
              <PlusCircle className="w-4 h-4" />
              <span>New Sale (POS)</span>
            </button>

            {/* Notifications Bell */}
            <div className="relative">
              <button
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileMenuOpen(false);
                }}
                className="relative p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {(notifData?.unreadCount || 0) > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {notifData.unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-full mt-2 w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-800">Notifications</span>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600 text-[10px] font-semibold">
                        Inventory & Sales
                      </span>
                    </div>
                    <button
                      onClick={() => {
                        setNotifOpen(false);
                        navigate('/inventory?tab=audit');
                      }}
                      className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                    >
                      Open Inventory
                    </button>
                  </div>
                  <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                    {(notifData?.logs || []).slice(0, 12).map((log: any) => (
                      <div key={log.id} className="px-4 py-3 hover:bg-slate-50/70 transition">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 truncate">{log.productName}</span>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 shrink-0">
                            {log.previousValue} → {log.newValue}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{log.reason || log.action}</p>
                        <div className="text-[10px] text-slate-400 mt-1">{log.date}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Operator Profile Dropdown */}
            <div className="relative">
              <button
                onClick={() => {
                  setProfileMenuOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2.5 pl-1.5 pr-2.5 py-1 rounded-full hover:bg-slate-50 border border-slate-200 transition cursor-pointer"
              >
                <div className="w-8 h-8 rounded-full bg-indigo-600 text-white font-bold text-xs flex items-center justify-center">
                  {(user?.name || 'A').slice(0, 2).toUpperCase()}
                </div>
                <div className="text-left hidden sm:block">
                  <div className="text-xs font-bold text-slate-800 leading-tight">{user?.name || 'Admin'}</div>
                  <div className="text-[10px] font-medium text-slate-500 leading-tight">{user?.roleName || 'Admin'}</div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-56 bg-white rounded-2xl shadow-xl border border-slate-200 p-1.5 z-50">
                  <button
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setProfileModalOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-xl cursor-pointer"
                  >
                    <UserCircle2 className="w-4 h-4 text-indigo-500" />
                    Staff Profile Details
                  </button>
                  <button
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setPwdMsg(null);
                      setPasswordModalOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-xl cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4 text-amber-500" />
                    Change Security Password
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-xl cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>

      {/* Staff Profile Details Modal (Screenshot #55) */}
      {profileModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-base font-bold text-slate-900">Staff Profile Details</h3>
              <button onClick={() => setProfileModalOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-100 mb-5">
              <div className="w-12 h-12 rounded-full bg-indigo-600 text-white font-bold text-base flex items-center justify-center">
                {(user?.name || 'A').slice(0, 2).toUpperCase()}
              </div>
              <div>
                <div className="font-bold text-slate-900">{user?.name}</div>
                <div className="text-xs text-slate-500">{user?.email}</div>
                <span className="inline-block mt-1 px-2 py-0.5 text-[10px] font-bold rounded-full bg-indigo-100 text-indigo-700">
                  {user?.roleName}
                </span>
              </div>
            </div>
            <div className="space-y-2.5 text-sm mb-6">
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-500">Assigned Role:</span>
                <span className="font-semibold text-slate-900">{user?.roleName}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-500">Status:</span>
                <span className="font-semibold text-emerald-600">Active Operator</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-slate-500">Terminal Access:</span>
                <span className="font-semibold text-slate-700">Local Browser Session</span>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => setProfileModalOpen(false)}
                className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Security Password Modal (Screenshot #56) */}
      {passwordModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-base font-bold text-slate-900">Change Security Password</h3>
              <button onClick={() => setPasswordModalOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handlePasswordChange} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={pwdForm.currentPassword}
                  onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">New Password</label>
                <input
                  type="password"
                  required
                  value={pwdForm.newPassword}
                  onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Confirm New Password</label>
                <input
                  type="password"
                  required
                  value={pwdForm.confirmPassword}
                  onChange={(e) => setPwdForm({ ...pwdForm, confirmPassword: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
              </div>
              {pwdMsg && (
                <div
                  className={`p-3 rounded-xl text-xs font-medium flex items-center gap-2 ${
                    pwdMsg.type === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {pwdMsg.type === 'ok' && <CheckCircle2 className="w-4 h-4" />}
                  {pwdMsg.text}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer"
                >
                  Update Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
