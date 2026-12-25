import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { api } from './lib/api';
import { useAppStore } from './store/useAppStore';
import { AppShell } from './components/layout/AppShell';
import { PrintModal } from './components/print/PrintModal';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { PosTerminalPage } from './pages/pos/PosTerminalPage';
import { SaleHistoryPage } from './pages/sales/SaleHistoryPage';
import { QuotationsPage } from './pages/quotations/QuotationsPage';
import { SecurityRegisterPage } from './pages/security/SecurityRegisterPage';
import { RepairLabPage } from './pages/repairs/RepairLabPage';
import { ProductsPage } from './pages/products/ProductsPage';
import { InventoryPage } from './pages/inventory/InventoryPage';
import { PurchasingPage } from './pages/purchasing/PurchasingPage';
import { StaffPage } from './pages/staff/StaffPage';
import { AccountsPage } from './pages/accounts/AccountsPage';
import { WarrantyPage } from './pages/warranty/WarrantyPage';
import { ReportsCenterPage } from './pages/reports/ReportsCenterPage';
import { SettingsPage } from './pages/settings/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15000,
      retry: 1,
    },
  },
});

function ProtectedRoutes() {
  const { user, setUser, setSettings } = useAppStore();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await api('/api/auth/me');
        if (mounted) setUser(res.user);
        const s = await api('/api/settings');
        if (mounted) setSettings(s);
      } catch {
        if (mounted) setUser(null);
      } finally {
        if (mounted) setChecking(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [setUser, setSettings]);

  if (checking) {
    return (
      <div className="min-h-screen bg-[#0D111D] flex items-center justify-center text-white text-sm font-semibold">
        Loading POS &amp; Inventory OS...
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  return <AppShell />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<ProtectedRoutes />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/pos" element={<PosTerminalPage />} />
            <Route path="/sales" element={<SaleHistoryPage />} />

            <Route path="/quotations/*" element={<QuotationsPage />} />
            <Route path="/security/*" element={<SecurityRegisterPage />} />
            <Route path="/repairs/*" element={<RepairLabPage />} />

            <Route path="/products" element={<ProductsPage />} />
            <Route path="/products/*" element={<ProductsPage />} />
            <Route path="/inventory" element={<InventoryPage />} />

            <Route path="/purchasing/*" element={<PurchasingPage />} />
            <Route path="/staff" element={<StaffPage />} />
            <Route path="/staff/*" element={<StaffPage />} />
            <Route path="/accounts" element={<AccountsPage />} />
            <Route path="/accounts/*" element={<AccountsPage />} />
            <Route path="/warranty" element={<WarrantyPage />} />
            <Route path="/warranty/*" element={<WarrantyPage />} />
            <Route path="/reports/*" element={<ReportsCenterPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <PrintModal />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
