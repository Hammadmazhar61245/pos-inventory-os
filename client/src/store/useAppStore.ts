import { create } from 'zustand';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  roleId: string;
  roleName: string;
  status: string;
  avatar: string;
  permissions: Record<string, any>;
}

export interface StoreSettings {
  shopName: string;
  shopAddress: string;
  contactNumber: string;
  whatsappNumber: string;
  emailAddress: string;
  website: string;
  logoUrl: string;
  currency: string;
  taxRate: number;
  receiptHeader: string;
  receiptFooter1: string;
  receiptFooter2: string;
  invoicePrefix: string;
  billPrefix: string;
  invoiceNotes: string;
  termsConditions: string;
  quotationPrefix: string;
  quotationDefaultValidityDays: number;
  quotationDefaultNotes: string;
  quotationTermsConditions: string;
  quotationFooterNote: string;
  printerBrand: string;
  printerModel: string;
  printerPaperWidth: string;
  printerSpeed: string;
  autoPrintOnCheckout: boolean;
  cipherMap: Record<string, string>;
  labelSheetRows: number;
  labelSheetCols: number;
  lowStockThreshold: number;
}

export interface CartItem {
  key: string;
  productId: string | null;
  productName: string;
  barcode: string;
  selectedBarcodes: string[];
  availableSerials: string[];
  quantity: number;
  maxStock: number;
  costPrice: number;
  actualPrice: number;
  sellingPrice: number;
  discountAmount: number;
  haveWarranty: boolean;
  warrantyPeriodType: string;
  warrantyPeriodValue: number;
}

export interface PrintJob {
  kind: 'thermal-receipt' | 'a5-invoice' | 'a5-quotation' | 'repair-intake' | 'purchase-slip';
  data: any;
}

interface AppState {
  user: AuthUser | null;
  settings: StoreSettings | null;
  sidebarCollapsed: boolean;
  scannerBeep: boolean;
  cart: CartItem[];
  cartCustomer: { id?: string; name: string; phone: string };
  printJob: PrintJob | null;
  setUser: (u: AuthUser | null) => void;
  setSettings: (s: StoreSettings | null) => void;
  toggleSidebar: () => void;
  toggleScannerBeep: () => void;
  addToCart: (item: Omit<CartItem, 'key'>) => void;
  updateCartQty: (key: string, qty: number) => void;
  updateCartPrice: (key: string, price: number) => void;
  updateCartSerials: (key: string, serials: string[]) => void;
  removeFromCart: (key: string) => void;
  clearCart: () => void;
  setCartCustomer: (c: { id?: string; name: string; phone: string }) => void;
  loadCartFromQuotation: (items: CartItem[], customer: { name: string; phone: string }) => void;
  setPrintJob: (job: PrintJob | null) => void;
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  settings: null,
  sidebarCollapsed: false,
  scannerBeep: true,
  cart: [],
  cartCustomer: { name: 'Walk-In Customer', phone: '' },
  printJob: null,

  setUser: (user) => set({ user }),
  setSettings: (settings) => set({ settings }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  toggleScannerBeep: () => set((s) => ({ scannerBeep: !s.scannerBeep })),

  addToCart: (item) =>
    set((state) => {
      const existingIdx = state.cart.findIndex(
        (c) => (item.productId && c.productId === item.productId) || (!item.productId && c.productName === item.productName)
      );
      if (existingIdx >= 0) {
        const next = [...state.cart];
        const cur = next[existingIdx];
        const mergedSerials = Array.from(new Set([...cur.selectedBarcodes, ...item.selectedBarcodes]));
        next[existingIdx] = {
          ...cur,
          quantity: cur.quantity + item.quantity,
          selectedBarcodes: mergedSerials,
        };
        return { cart: next };
      }
      return {
        cart: [
          ...state.cart,
          {
            ...item,
            key: `${item.productId || 'custom'}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          },
        ],
      };
    }),

  updateCartQty: (key, qty) =>
    set((state) => ({
      cart:
        qty <= 0
          ? state.cart.filter((c) => c.key !== key)
          : state.cart.map((c) => (c.key === key ? { ...c, quantity: qty } : c)),
    })),

  updateCartPrice: (key, sellingPrice) =>
    set((state) => ({
      cart: state.cart.map((c) => (c.key === key ? { ...c, sellingPrice } : c)),
    })),

  updateCartSerials: (key, selectedBarcodes) =>
    set((state) => ({
      cart: state.cart.map((c) =>
        c.key === key
          ? { ...c, selectedBarcodes, quantity: selectedBarcodes.length > 0 ? selectedBarcodes.length : c.quantity }
          : c
      ),
    })),

  removeFromCart: (key) => set((state) => ({ cart: state.cart.filter((c) => c.key !== key) })),
  clearCart: () => set({ cart: [], cartCustomer: { name: 'Walk-In Customer', phone: '' } }),
  setCartCustomer: (cartCustomer) => set({ cartCustomer }),
  loadCartFromQuotation: (items, customer) =>
    set({
      cart: items,
      cartCustomer: { name: customer.name || 'Walk-In Customer', phone: customer.phone || '' },
    }),
  setPrintJob: (printJob) => set({ printJob }),
}));
