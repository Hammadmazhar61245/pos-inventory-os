import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Store,
  Receipt,
  FileText,
  KeyRound,
  Percent,
  Shield,
  Users,
  Database,
  Save,
  Download,
  Upload,
  Plus,
  Trash2,
  CheckCircle2,
  HardDriveDownload,
} from 'lucide-react';
import { api, encodeCipher } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

const TABS = [
  { key: 'profile', label: 'Store Profile', icon: Store },
  { key: 'receipt', label: 'Receipt Designer', icon: Receipt },
  { key: 'quotation', label: 'Quotation Settings', icon: FileText },
  { key: 'cipher', label: 'Barcode Secret Cipher', icon: KeyRound },
  { key: 'tax', label: 'Tax Invoices', icon: Percent },
  { key: 'roles', label: 'Roles & RBAC', icon: Shield },
  { key: 'users', label: 'User Accounts', icon: Users },
  { key: 'backups', label: 'Data Backups', icon: Database },
];

export function SettingsPage() {
  const qc = useQueryClient();
  const { setSettings } = useAppStore();
  const [tab, setTab] = useState('profile');
  const [toast, setToast] = useState<string>('');
  const [form, setForm] = useState<any>(null);
  const [newUser, setNewUser] = useState({ name: '', email: '', password: '', roleId: 'role-cashier' });
  const [newRole, setNewRole] = useState({ name: '', description: '' });
  const [importResult, setImportResult] = useState<any>(null);

  const { data: settingsData } = useQuery({
    queryKey: ['settings'],
    queryFn: () => api('/api/settings'),
  });
  const { data: roles = [] } = useQuery({
    queryKey: ['settings-roles'],
    queryFn: () => api('/api/settings/roles'),
  });
  const { data: users = [] } = useQuery({
    queryKey: ['settings-users'],
    queryFn: () => api('/api/settings/users'),
  });

  useEffect(() => {
    if (settingsData && !form) setForm(settingsData);
  }, [settingsData, form]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const saveSettings = useMutation({
    mutationFn: (payload: any) => api('/api/settings', { method: 'PUT', body: JSON.stringify(payload) }),
    onSuccess: (updated) => {
      setSettings(updated);
      setForm(updated);
      qc.invalidateQueries({ queryKey: ['settings'] });
      showToast('Settings saved successfully.');
    },
  });

  const createUser = useMutation({
    mutationFn: (payload: any) => api('/api/settings/users', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      setNewUser({ name: '', email: '', password: '', roleId: 'role-cashier' });
      qc.invalidateQueries({ queryKey: ['settings-users'] });
      showToast('User account created.');
    },
  });

  const deleteUser = useMutation({
    mutationFn: (id: string) => api(`/api/settings/users/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settings-users'] });
      showToast('User deleted.');
    },
  });

  const createRole = useMutation({
    mutationFn: (payload: any) => api('/api/settings/roles', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      setNewRole({ name: '', description: '' });
      qc.invalidateQueries({ queryKey: ['settings-roles'] });
      showToast('Role created.');
    },
  });

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await api('/api/settings/backup/import', {
        method: 'POST',
        body: JSON.stringify(json),
      });
      setImportResult(res.summary);
      qc.invalidateQueries();
      showToast('Backup imported cleanly into SQLite!');
    } catch (err: any) {
      alert(`Import failed: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  };

  if (!form) return <div className="p-8 text-sm text-slate-500">Loading settings...</div>;

  const waDigits = String(form.whatsappNumber || '').replace(/\D/g, '');
  const waIntl = waDigits.startsWith('0') ? `92${waDigits.slice(1)}` : waDigits;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">System Configuration & Settings</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure store identity, receipts, security roles, secret cost cipher, and data backups
          </p>
        </div>
        {toast && (
          <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4" />
            {toast}
          </div>
        )}
      </div>

      {/* Responsive Wrapped Sub-Tabs (No clipping!) */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-xs">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Store Profile */}
      {tab === 'profile' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6">
          <div>
            <h2 className="text-base font-bold text-slate-900">Store Identity & Coordinates</h2>
            <p className="text-xs text-slate-500">Official store metadata printed across receipts, invoices, and reports</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Shop Name *</label>
              <input
                value={form.shopName}
                onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Contact Phone Number *</label>
              <input
                value={form.contactNumber}
                onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div className="md:col-span-2 p-4 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <label className="block text-xs font-bold text-emerald-800 mb-1.5">
                WhatsApp Number (For Invoice & Bill QR Code)
              </label>
              <input
                value={form.whatsappNumber}
                onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-emerald-300 rounded-xl"
              />
              {waIntl && (
                <p className="text-[11px] text-emerald-700 font-medium mt-1.5">
                  QR Link: <span className="font-mono">https://wa.me/{waIntl}</span> (Auto-printed on POS 80mm Bills & A5 Invoices)
                </p>
              )}
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Store Address *</label>
              <input
                value={form.shopAddress}
                onChange={(e) => setForm({ ...form, shopAddress: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Email Address</label>
              <input
                value={form.emailAddress}
                onChange={(e) => setForm({ ...form, emailAddress: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Website URL</label>
              <input
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Currency Symbol *</label>
              <input
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Default Sales Tax Rate (%)</label>
              <input
                type="number"
                value={form.taxRate}
                onChange={(e) => setForm({ ...form, taxRate: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              onClick={() => saveSettings.mutate(form)}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Save Store Profile
            </button>
          </div>
        </div>
      )}

      {/* Tab 2: Receipt Designer */}
      {tab === 'receipt' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
          <h2 className="text-base font-bold text-slate-900">80mm Thermal & A5 Receipt Configuration</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Printer Brand</label>
              <input value={form.printerBrand} onChange={(e) => setForm({ ...form, printerBrand: e.target.value })} className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Printer Model</label>
              <input value={form.printerModel} onChange={(e) => setForm({ ...form, printerModel: e.target.value })} className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Paper Width</label>
              <select value={form.printerPaperWidth} onChange={(e) => setForm({ ...form, printerPaperWidth: e.target.value })} className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl">
                <option value="80mm">80mm Thermal</option>
                <option value="58mm">58mm Thermal</option>
                <option value="A5">A5 Sheet</option>
              </select>
            </div>
            <div className="flex items-center gap-3 pt-5">
              <input
                type="checkbox"
                checked={Boolean(form.autoPrintOnCheckout)}
                onChange={(e) => setForm({ ...form, autoPrintOnCheckout: e.target.checked })}
                className="w-4 h-4 accent-indigo-600"
              />
              <span className="text-xs font-semibold text-slate-700">Auto-open Print Preview upon POS Checkout</span>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Receipt Header Note</label>
              <input value={form.receiptHeader} onChange={(e) => setForm({ ...form, receiptHeader: e.target.value })} className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Receipt Footer Line 1</label>
              <input value={form.receiptFooter1} onChange={(e) => setForm({ ...form, receiptFooter1: e.target.value })} className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Receipt Footer Line 2</label>
              <input value={form.receiptFooter2} onChange={(e) => setForm({ ...form, receiptFooter2: e.target.value })} className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
          </div>
          <div className="flex justify-end">
            <button onClick={() => saveSettings.mutate(form)} className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">
              Save Receipt Settings
            </button>
          </div>
        </div>
      )}

      {/* Tab 3: Quotation Settings */}
      {tab === 'quotation' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
          <h2 className="text-base font-bold text-slate-900">A5 Quotation Defaults</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Quotation Prefix</label>
              <input value={form.quotationPrefix} onChange={(e) => setForm({ ...form, quotationPrefix: e.target.value })} className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Default Validity (Days)</label>
              <input type="number" value={form.quotationDefaultValidityDays} onChange={(e) => setForm({ ...form, quotationDefaultValidityDays: Number(e.target.value) })} className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Default Terms & Conditions</label>
              <textarea rows={4} value={form.quotationTermsConditions} onChange={(e) => setForm({ ...form, quotationTermsConditions: e.target.value })} className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Quotation Footer Note</label>
              <input value={form.quotationFooterNote} onChange={(e) => setForm({ ...form, quotationFooterNote: e.target.value })} className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
          </div>
          <div className="flex justify-end">
            <button onClick={() => saveSettings.mutate(form)} className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">
              Save Quotation Defaults
            </button>
          </div>
        </div>
      )}

      {/* Tab 4: Barcode Secret Cipher */}
      {tab === 'cipher' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">Barcode Secret Costing Cipher</h2>
            <p className="text-xs text-slate-500">
              Map digits 0–9 to secret letters printed on barcode stickers so staff can read purchase cost without revealing it to customers.
            </p>
          </div>
          <div className="grid grid-cols-5 sm:grid-cols-10 gap-3">
            {['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <div key={digit} className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-center">
                <div className="text-[11px] font-bold text-slate-500 mb-1">Digit {digit}</div>
                <input
                  maxLength={2}
                  value={form.cipherMap?.[digit] || ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      cipherMap: { ...form.cipherMap, [digit]: e.target.value.toUpperCase() },
                    })
                  }
                  className="w-full text-center font-mono font-extrabold text-base text-amber-800 bg-white border border-amber-300 rounded-lg py-1"
                />
              </div>
            ))}
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs text-slate-600">
              Live Preview: Cost <span className="font-bold text-slate-900">PKR 18,200</span> →{' '}
              <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 font-mono font-bold">
                {encodeCipher(18200, form.cipherMap)}
              </span>
              {' · '}
              Cost <span className="font-bold text-slate-900">PKR 14,750</span> →{' '}
              <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 font-mono font-bold">
                {encodeCipher(14750, form.cipherMap)}
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <label className="font-semibold text-slate-600">A4 Sheet Grid:</label>
              <input
                type="number"
                min={1}
                max={12}
                value={form.labelSheetRows}
                onChange={(e) => setForm({ ...form, labelSheetRows: Number(e.target.value) })}
                className="w-16 px-2 py-1 border border-slate-200 rounded-lg text-center"
              />
              <span>Rows ×</span>
              <input
                type="number"
                min={1}
                max={8}
                value={form.labelSheetCols}
                onChange={(e) => setForm({ ...form, labelSheetCols: Number(e.target.value) })}
                className="w-16 px-2 py-1 border border-slate-200 rounded-lg text-center"
              />
              <span>Cols</span>
            </div>
          </div>
          <div className="flex justify-end">
            <button onClick={() => saveSettings.mutate(form)} className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">
              Save Cipher & Sheet Defaults
            </button>
          </div>
        </div>
      )}

      {/* Tab 5: Tax Invoices */}
      {tab === 'tax' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
          <h2 className="text-base font-bold text-slate-900">Invoice Prefixes & Tax Rules</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Invoice Prefix</label>
              <input value={form.invoicePrefix} onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })} className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Bill Prefix</label>
              <input value={form.billPrefix} onChange={(e) => setForm({ ...form, billPrefix: e.target.value })} className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Low Stock Alert Threshold</label>
              <input type="number" value={form.lowStockThreshold} onChange={(e) => setForm({ ...form, lowStockThreshold: Number(e.target.value) })} className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Default Invoice Terms & Conditions</label>
              <textarea rows={3} value={form.termsConditions} onChange={(e) => setForm({ ...form, termsConditions: e.target.value })} className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl" />
            </div>
          </div>
          <div className="flex justify-end">
            <button onClick={() => saveSettings.mutate(form)} className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">
              Save Invoice Settings
            </button>
          </div>
        </div>
      )}

      {/* Tab 6: Roles & RBAC */}
      {tab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 h-fit">
            <h3 className="text-sm font-bold text-slate-900">Create Custom Role</h3>
            <input
              placeholder="Role Name (e.g. Accountant)"
              value={newRole.name}
              onChange={(e) => setNewRole({ ...newRole, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
            <textarea
              placeholder="Role description"
              rows={2}
              value={newRole.description}
              onChange={(e) => setNewRole({ ...newRole, description: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
            <button
              onClick={() => createRole.mutate(newRole)}
              className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
            >
              + Create Role
            </button>
          </div>
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Configured Access Roles ({roles.length})</h3>
            {roles.map((r: any) => (
              <div key={r.id} className="p-4 rounded-xl border border-slate-200 flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900 text-sm">{r.name}</span>
                    {r.isSystem && (
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-indigo-50 text-indigo-700">
                        System Role
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{r.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 7: User Accounts */}
      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 h-fit">
            <h3 className="text-sm font-bold text-slate-900">Add Operator Account</h3>
            <input placeholder="Full Name *" value={newUser.name} onChange={(e) => setNewUser({ ...newUser, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
            <input placeholder="Email *" value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
            <input type="password" placeholder="Password *" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" />
            <select value={newUser.roleId} onChange={(e) => setNewUser({ ...newUser, roleId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl">
              {roles.map((r: any) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
            <button
              onClick={() => createUser.mutate(newUser)}
              className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Create Account
            </button>
          </div>

          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 font-bold text-sm text-slate-900">
              Store Operator Accounts ({users.length})
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3 text-left">Operator</th>
                  <th className="px-4 py-3 text-left">Role</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u: any) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{u.name}</div>
                      <div className="text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">{u.roleName}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">{u.status}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => deleteUser.mutate(u.id)} className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 8: Data Backups */}
      {tab === 'backups' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between gap-4">
            <div>
              <Download className="w-8 h-8 text-indigo-600 mb-3" />
              <h3 className="font-bold text-slate-900">Export Full JSON Backup</h3>
              <p className="text-xs text-slate-500 mt-1">
                Download a complete portable JSON snapshot of all products, serials, sales, ledgers, banks, and settings.
              </p>
            </div>
            <a
              href="/api/settings/backup/export"
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold text-center"
            >
              Download JSON Backup
            </a>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between gap-4">
            <div>
              <HardDriveDownload className="w-8 h-8 text-emerald-600 mb-3" />
              <h3 className="font-bold text-slate-900">Download Raw SQLite Database</h3>
              <p className="text-xs text-slate-500 mt-1">
                Download the exact ACID SQLite database file (`pos.db`) for archival or moving to another shop PC.
              </p>
            </div>
            <a
              href="/api/settings/backup/sqlite"
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold text-center"
            >
              Download pos.db
            </a>
          </div>

          <div className="bg-white rounded-2xl border border-amber-200 p-6 flex flex-col justify-between gap-4">
            <div>
              <Upload className="w-8 h-8 text-amber-600 mb-3" />
              <h3 className="font-bold text-slate-900">Restore / Import JSON Backup</h3>
              <p className="text-xs text-slate-500 mt-1">
                Import a `camera-pos-backup-*.json` file directly into SQLite (replaces current database atomically).
              </p>
            </div>
            <label className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold text-center cursor-pointer">
              Select Backup JSON File
              <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
            </label>
          </div>

          {importResult && (
            <div className="md:col-span-3 bg-emerald-50 border border-emerald-200 rounded-2xl p-5 text-xs text-emerald-900">
              <div className="font-bold mb-2">Backup Imported Successfully!</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>Products: <strong>{importResult.products}</strong></div>
                <div>Unit Serials: <strong>{importResult.productSerials}</strong></div>
                <div>Sales Invoices: <strong>{importResult.sales}</strong></div>
                <div>Inventory Logs: <strong>{importResult.inventoryLogs}</strong></div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
