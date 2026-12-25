import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ScanBarcode,
  ShoppingCart,
  Lock,
  Eye,
  EyeOff,
  Trash2,
  Plus,
  Minus,
  Banknote,
  CreditCard,
  Landmark,
  Clock,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { api, formatPKR, playScannerBeep } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

type PayMethod = 'Cash' | 'Card' | 'Online' | 'Credit' | 'Replace';

export function PosTerminalPage() {
  const qc = useQueryClient();
  const {
    settings,
    cart,
    cartCustomer,
    scannerBeep,
    addToCart,
    updateCartQty,
    updateCartPrice,
    updateCartSerials,
    removeFromCart,
    clearCart,
    setCartCustomer,
    setPrintJob,
  } = useAppStore();

  const currency = settings?.currency || 'PKR';
  const scanInputRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [hoverZoom, setHoverZoom] = useState(false);
  const [revealedCost, setRevealedCost] = useState<Record<string, boolean>>({});
  const [scanStatus, setScanStatus] = useState<string>('');

  // Quick-add customer inline
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');

  // Payment mode states (Screenshots #57-#60)
  const [splitMode, setSplitMode] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PayMethod>('Cash');
  const [splitMethods, setSplitMethods] = useState<PayMethod[]>(['Cash', 'Online']);
  const [splitAmt1, setSplitAmt1] = useState<number>(0);
  const [splitAmt2, setSplitAmt2] = useState<number>(0);

  // Online bank selection
  const [selectedBankId, setSelectedBankId] = useState<string>('');
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>('');

  // Credit (Udhar) settings
  const defaultDue = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
  const [creditDueDate, setCreditDueDate] = useState(defaultDue);
  const [cashPaidNow, setCashPaidNow] = useState(0);

  // Replace / Trade-in search
  const [replaceQuery, setReplaceQuery] = useState('');
  const [replacedInvoice, setReplacedInvoice] = useState<any>(null);

  const [discountAmount, setDiscountAmount] = useState(0);
  const [checkoutError, setCheckoutError] = useState('');

  const { data: productsData } = useQuery({
    queryKey: ['pos-products', search, page, perPage],
    queryFn: () =>
      api(`/api/products?search=${encodeURIComponent(search)}&page=${page}&limit=${perPage}`),
  });

  const { data: customers = [] } = useQuery({
    queryKey: ['customers'],
    queryFn: () => api('/api/sales/customers'),
  });

  const { data: bankData } = useQuery({
    queryKey: ['banks-for-pos'],
    queryFn: () => api('/api/accounts/banks'),
  });

  const { data: replaceResults } = useQuery({
    queryKey: ['replace-search', replaceQuery],
    queryFn: () => api(`/api/sales?search=${encodeURIComponent(replaceQuery)}&limit=5`),
    enabled: paymentMethod === 'Replace' && replaceQuery.trim().length >= 2,
  });

  // Auto-select first active bank/account
  useEffect(() => {
    if (bankData?.accounts?.length && !selectedBankAccountId) {
      const first = bankData.accounts[0];
      setSelectedBankId(first.bankId);
      setSelectedBankAccountId(first.id);
    }
  }, [bankData, selectedBankAccountId]);

  // Keyboard shortcuts: F1 focuses barcode scanner, F9 submits sale
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        scanInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const quickAddCustomer = useMutation({
    mutationFn: () =>
      api('/api/sales/customers', {
        method: 'POST',
        body: JSON.stringify({ name: newCustName, phone: newCustPhone }),
      }),
    onSuccess: (cust) => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      setCartCustomer({ id: cust.id, name: cust.name, phone: cust.phone });
      setNewCustName('');
      setNewCustPhone('');
    },
  });

  const subtotal = cart.reduce((sum, item) => sum + item.quantity * item.sellingPrice - item.discountAmount, 0);
  const taxRate = Number(settings?.taxRate || 0);
  const afterDisc = Math.max(0, subtotal - discountAmount);
  const taxAmount = Number(((afterDisc * taxRate) / 100).toFixed(2));
  const grandTotal = Number((afterDisc + taxAmount).toFixed(2));

  // Keep split default synced when cart total changes
  useEffect(() => {
    if (splitMode) {
      setSplitAmt1(grandTotal);
      setSplitAmt2(0);
    }
  }, [grandTotal, splitMode]);

  const completeSale = useMutation({
    mutationFn: (payload: any) => api('/api/sales', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (createdSale) => {
      clearCart();
      setDiscountAmount(0);
      setCashPaidNow(0);
      setCheckoutError('');
      setReplacedInvoice(null);
      qc.invalidateQueries({ queryKey: ['pos-products'] });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['sales'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      if (scannerBeep) playScannerBeep(true);
      setPrintJob({ kind: 'thermal-receipt', data: createdSale });
    },
    onError: (err: any) => {
      if (scannerBeep) playScannerBeep(false);
      setCheckoutError(err.message);
    },
  });

  const handleProductClick = (p: any, matchedSerial?: string) => {
    if (Number(p.stock) <= 0) return;
    addToCart({
      productId: p.id,
      productName: p.name,
      barcode: matchedSerial || p.barcode || '',
      selectedBarcodes: matchedSerial ? [matchedSerial] : p.unitBarcodes?.length ? [p.unitBarcodes[0]] : [],
      availableSerials: p.unitBarcodes || [],
      quantity: 1,
      maxStock: Number(p.stock || 0),
      costPrice: Number(p.costPrice || 0),
      actualPrice: Number(p.price || 0),
      sellingPrice: Number(p.price || 0),
      discountAmount: 0,
      haveWarranty: Boolean(p.haveWarranty),
      warrantyPeriodType: p.warrantyPeriodType || 'year',
      warrantyPeriodValue: Number(p.warrantyPeriodValue || 0),
    });
    if (scannerBeep) playScannerBeep(true);
  };

  // Barcode scanner gun Enter handler
  const handleBarcodeEnter = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const code = search.trim();
    if (!code) return;
    e.preventDefault();
    try {
      const match = await api(`/api/products/lookup/${encodeURIComponent(code)}`);
      if (match?.product) {
        if (match.product.stock <= 0) {
          setScanStatus(`Out of stock: ${match.product.name}`);
          if (scannerBeep) playScannerBeep(false);
        } else {
          handleProductClick(match.product, match.matchedSerial || undefined);
          setScanStatus(`Added: ${match.product.name}${match.matchedSerial ? ` (${match.matchedSerial})` : ''}`);
          setSearch('');
        }
        setTimeout(() => setScanStatus(''), 2500);
      }
    } catch {
      // keep normal search filtering
    }
  };

  const toggleSplitMethod = (m: PayMethod) => {
    if (!splitMode) {
      setPaymentMethod(m);
      return;
    }
    if (splitMethods.includes(m)) {
      if (splitMethods.length > 1) setSplitMethods(splitMethods.filter((x) => x !== m));
    } else {
      const next = splitMethods.length >= 2 ? [splitMethods[1], m] : [...splitMethods, m];
      setSplitMethods(next);
    }
  };

  const handleCheckout = () => {
    setCheckoutError('');
    if (cart.length === 0) return;

    const usesOnline = splitMode ? splitMethods.includes('Online') : paymentMethod === 'Online';
    const payload: any = {
      customerId: cartCustomer.id || null,
      customerName: cartCustomer.name || 'Walk-In Customer',
      customerPhone: cartCustomer.phone || '',
      discountTotal: discountAmount,
      taxRate,
      paymentMethod: splitMode ? 'Split' : paymentMethod,
      bankAccountId: usesOnline ? selectedBankAccountId || null : null,
      items: cart.map((c) => ({
        productId: c.productId,
        productName: c.productName,
        barcode: c.selectedBarcodes.length ? c.selectedBarcodes.join(', ') : c.barcode,
        selectedBarcodes: c.selectedBarcodes,
        quantity: c.quantity,
        costPrice: c.costPrice,
        actualPrice: c.actualPrice,
        sellingPrice: c.sellingPrice,
        discountAmount: c.discountAmount,
        haveWarranty: c.haveWarranty,
        warrantyPeriodType: c.warrantyPeriodType,
        warrantyPeriodValue: c.warrantyPeriodValue,
      })),
    };

    if (splitMode) {
      payload.splitPayments = [
        { method: splitMethods[0], amount: Number(splitAmt1 || 0) },
        { method: splitMethods[1], amount: Number(splitAmt2 || 0) },
      ];
    } else if (paymentMethod === 'Credit') {
      payload.creditDueDate = creditDueDate;
      payload.upfrontPaidAmount = Number(cashPaidNow || 0);
    } else if (paymentMethod === 'Replace' && replacedInvoice) {
      payload.replacedInvoiceId = replacedInvoice.id;
      payload.notes = `Trade-in / Replace against ${replacedInvoice.invoiceNumber}`;
    }

    completeSale.mutate(payload);
  };

  const items = productsData?.items || [];
  const banks = bankData?.banks || [];
  const bankAccounts = (bankData?.accounts || []).filter((a: any) => !selectedBankId || a.bankId === selectedBankId);
  const splitEntered = Number(splitAmt1 || 0) + Number(splitAmt2 || 0);
  const splitExact = Math.abs(splitEntered - grandTotal) < 0.01;
  const usesOnline = splitMode ? splitMethods.includes('Online') : paymentMethod === 'Online';

  return (
    <div className="space-y-4">
      {/* Top POS Toolbar (Matches Screenshot #3 & #57) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[280px]">
          <ScanBarcode className="w-4 h-4 text-indigo-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            ref={scanInputRef}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            onKeyDown={handleBarcodeEnter}
            placeholder="Scan barcode with gun to add to cart OR type to search products... (F1)"
            className="w-full pl-10 pr-24 py-2.5 text-sm border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">
            {productsData?.total ?? 0} items
          </span>
        </div>

        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer px-2">
          <input
            type="checkbox"
            checked={hoverZoom}
            onChange={(e) => setHoverZoom(e.target.checked)}
            className="w-4 h-4 accent-indigo-600"
          />
          Hover Zoom
        </label>

        {/* Customer Selector + Inline Quick-Add */}
        <div className="flex flex-wrap items-center gap-2 border-l border-slate-200 pl-3">
          <select
            value={cartCustomer.id || 'walk-in'}
            onChange={(e) => {
              if (e.target.value === 'walk-in') {
                setCartCustomer({ name: 'Walk-In Customer', phone: '' });
              } else {
                const c = customers.find((x: any) => x.id === e.target.value);
                if (c) setCartCustomer({ id: c.id, name: c.name, phone: c.phone });
              }
            }}
            className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl bg-slate-50 max-w-[180px]"
          >
            <option value="walk-in">Walk-In Customer</option>
            {customers.map((c: any) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.phone ? `(${c.phone})` : ''}
              </option>
            ))}
          </select>

          <input
            value={newCustName}
            onChange={(e) => setNewCustName(e.target.value)}
            placeholder="Customer Name"
            className="w-32 px-2.5 py-2 text-xs border border-slate-200 rounded-xl"
          />
          <input
            value={newCustPhone}
            onChange={(e) => setNewCustPhone(e.target.value)}
            placeholder="Customer Number"
            className="w-32 px-2.5 py-2 text-xs border border-slate-200 rounded-xl"
          />
          <button
            type="button"
            disabled={!newCustName.trim() || quickAddCustomer.isPending}
            onClick={() => quickAddCustomer.mutate()}
            className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
          >
            + Add
          </button>
        </div>
      </div>

      {scanStatus && (
        <div className="px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {scanStatus}
        </div>
      )}

      {/* 2-Column POS Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: 3-Column Product Grid */}
        <div className="xl:col-span-8 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {items.map((p: any) => {
              const outOfStock = Number(p.stock) <= 0;
              const isRevealed = Boolean(revealedCost[p.id]);
              return (
                <div
                  key={p.id}
                  className={`bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-2.5 transition-all ${
                    hoverZoom ? 'hover:scale-[1.02] hover:shadow-lg' : 'hover:shadow-md'
                  } ${outOfStock ? 'opacity-75' : ''}`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-bold uppercase truncate max-w-[115px]">
                        {p.brand}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          outOfStock ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {outOfStock ? '0 stock' : `${p.stock} in stock`}
                      </span>
                    </div>

                    <div className="text-[10px] font-semibold uppercase text-slate-400 truncate">{p.category}</div>
                    <div className="text-xs font-extrabold text-slate-900 line-clamp-2 min-h-[32px]">{p.name}</div>

                    {/* Serial / Barcode Info Box */}
                    <div className="p-2 rounded-xl bg-slate-50 border border-slate-100 text-[10px]">
                      {p.isNonBarcode ? (
                        <div className="font-semibold text-amber-700">PRODUCT TYPE: Non-Barcode Product</div>
                      ) : (
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono font-bold text-slate-700 truncate">
                            {p.barcode || 'No Barcode'}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {p.unitBarcodes?.length > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-bold">
                                {p.unitBarcodes.length} Units
                              </span>
                            )}
                            {p.haveWarranty && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold flex items-center gap-0.5">
                                <ShieldCheck className="w-2.5 h-2.5" /> Warranty
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {p.supplierName && (
                      <div className="px-2 py-1 rounded-lg bg-sky-50 text-sky-700 text-[10px] font-semibold truncate">
                        Supplier: {p.supplierName}
                      </div>
                    )}

                    {/* Yellow Masked Cost Price Strip (Counter Privacy) */}
                    <div className="px-2.5 py-1.5 rounded-xl bg-amber-50/80 border border-amber-200/80 flex items-center justify-between text-[10px]">
                      <span className="flex items-center gap-1 font-bold text-amber-800">
                        <Lock className="w-3 h-3" /> COST PRICE:
                      </span>
                      <button
                        type="button"
                        onClick={() => setRevealedCost((r) => ({ ...r, [p.id]: !r[p.id] }))}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-amber-200 text-amber-900 font-bold cursor-pointer"
                      >
                        {isRevealed ? (
                          <>
                            <Eye className="w-3 h-3" /> {formatPKR(p.costPrice, currency)}
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3 h-3" /> Hidden
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Sell Action Button */}
                  <button
                    type="button"
                    disabled={outOfStock}
                    onClick={() => handleProductClick(p)}
                    className={`w-full py-2.5 rounded-xl text-xs font-extrabold transition ${
                      outOfStock
                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white cursor-pointer'
                    }`}
                  >
                    {outOfStock ? 'Out of Stock' : `SELL: ${formatPKR(p.price, currency)}`}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Pagination Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <span>
                Showing {items.length ? (page - 1) * perPage + 1 : 0} to {(page - 1) * perPage + items.length} of{' '}
                <strong>{productsData?.total ?? 0}</strong> items | Per page:
              </span>
              {[20, 30].map((n) => (
                <button
                  key={n}
                  onClick={() => {
                    setPerPage(n);
                    setPage(1);
                  }}
                  className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                    perPage === n ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 rounded-lg border disabled:opacity-40 cursor-pointer">
                &lt; Prev
              </button>
              <span className="px-3 py-1 rounded-lg bg-indigo-600 text-white font-bold">
                {page} / {productsData?.totalPages ?? 1}
              </span>
              <button disabled={page >= (productsData?.totalPages ?? 1)} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 rounded-lg border disabled:opacity-40 cursor-pointer">
                Next &gt;
              </button>
            </div>
          </div>
        </div>

        {/* Right Sticky Cart & Payment Modes Panel */}
        <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col sticky top-4 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-indigo-600" />
              <span className="text-sm font-extrabold text-slate-900">Cart Items</span>
              <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-bold">
                {cart.length}
              </span>
            </div>
            {cart.length > 0 && (
              <button onClick={clearCart} className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer">
                Clear All
              </button>
            )}
          </div>

          {/* Cart Line Items */}
          <div className="p-4 max-h-[290px] overflow-y-auto space-y-2.5">
            {cart.length === 0 ? (
              <div className="py-10 text-center">
                <ShoppingCart className="w-10 h-10 text-slate-200 mx-auto mb-2" />
                <div className="text-xs font-bold text-slate-500">Cart is currently empty</div>
                <div className="text-[11px] text-slate-400 mt-0.5">Scan a barcode or click any product to begin sale</div>
              </div>
            ) : (
              cart.map((item) => (
                <div key={item.key} className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900 leading-snug">{item.productName}</div>
                    <button onClick={() => removeFromCart(item.key)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => updateCartQty(item.key, item.quantity - 1)}
                        className="w-6 h-6 rounded-lg bg-white border border-slate-200 flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        value={item.quantity}
                        onChange={(e) => updateCartQty(item.key, Number(e.target.value))}
                        className="w-12 text-center py-0.5 text-xs font-bold bg-white border border-slate-200 rounded-lg"
                      />
                      <button
                        onClick={() => updateCartQty(item.key, item.quantity + 1)}
                        className="w-6 h-6 rounded-lg bg-white border border-slate-200 flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="flex items-center gap-1 text-xs">
                      <span className="text-slate-400">@</span>
                      <input
                        type="number"
                        value={item.sellingPrice}
                        onChange={(e) => updateCartPrice(item.key, Number(e.target.value))}
                        className="w-20 text-right px-2 py-0.5 text-xs font-bold bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                  {item.availableSerials.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1 border-t border-slate-200/60">
                      {item.availableSerials.slice(0, 8).map((sn) => {
                        const chosen = item.selectedBarcodes.includes(sn);
                        return (
                          <button
                            key={sn}
                            type="button"
                            onClick={() => {
                              const next = chosen
                                ? item.selectedBarcodes.filter((x) => x !== sn)
                                : [...item.selectedBarcodes, sn];
                              updateCartSerials(item.key, next);
                            }}
                            className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-bold border cursor-pointer ${
                              chosen
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'
                            }`}
                          >
                            {sn}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Payment Method & Split Payment Controls (Screenshots #57-#60) */}
          <div className="p-4 border-t border-slate-100 space-y-3 bg-slate-50/40">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Payment Method</span>
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={splitMode}
                  onChange={(e) => setSplitMode(e.target.checked)}
                  className="accent-indigo-600"
                />
                Split Payment
              </label>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {(
                [
                  { key: 'Cash', icon: Banknote, activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                  { key: 'Card', icon: CreditCard, activeCls: 'bg-indigo-600 text-white border-indigo-600' },
                  { key: 'Online', icon: Landmark, activeCls: 'bg-violet-600 text-white border-violet-600' },
                  { key: 'Credit', icon: Clock, activeCls: 'bg-amber-500 text-white border-amber-500' },
                  { key: 'Replace', icon: ArrowLeftRight, activeCls: 'bg-teal-600 text-white border-teal-600' },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const splitIdx = splitMode ? splitMethods.indexOf(m.key) : -1;
                const isSelected = splitMode ? splitIdx >= 0 : paymentMethod === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => toggleSplitMethod(m.key)}
                    className={`relative py-2 px-1 rounded-xl border text-[10px] font-bold flex flex-col items-center gap-1 transition cursor-pointer ${
                      isSelected ? m.activeCls : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {splitMode && splitIdx >= 0 && (
                      <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-slate-900 text-white text-[9px] font-bold flex items-center justify-center">
                        {splitIdx + 1}
                      </span>
                    )}
                    <Icon className="w-3.5 h-3.5" />
                    <span>{m.key}</span>
                  </button>
                );
              })}
            </div>

            {/* Split Breakdown Box (Screenshot #57) */}
            {splitMode && (
              <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2 text-xs">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase text-indigo-800">
                  <span>Split Breakdown ({splitMethods.join(' + ')})</span>
                  <span>Pick 2 methods</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-600">{splitMethods[0]} Amount</label>
                    <input
                      type="number"
                      value={splitAmt1}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setSplitAmt1(v);
                        setSplitAmt2(Math.max(0, grandTotal - v));
                      }}
                      className="w-full mt-0.5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-600">{splitMethods[1]} Amount</label>
                    <input
                      type="number"
                      value={splitAmt2}
                      onChange={(e) => setSplitAmt2(Number(e.target.value))}
                      className="w-full mt-0.5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-bold"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] font-bold pt-1">
                  <span>
                    Total Entered: {formatPKR(splitEntered, currency)} / {formatPKR(grandTotal, currency)}
                  </span>
                  <span className={splitExact ? 'text-emerald-700' : 'text-rose-600'}>
                    {splitExact ? 'Exact Match' : 'Mismatch'}
                  </span>
                </div>
              </div>
            )}

            {/* Online Deposit Bank Account Selector (Screenshot #57) */}
            {usesOnline && (
              <div className="p-3 rounded-xl bg-violet-50/70 border border-violet-200 space-y-2 text-xs">
                <div>
                  <label className="text-[10px] font-bold uppercase text-violet-800">Deposit Bank</label>
                  <select
                    value={selectedBankId}
                    onChange={(e) => {
                      setSelectedBankId(e.target.value);
                      const first = (bankData?.accounts || []).find((a: any) => a.bankId === e.target.value);
                      setSelectedBankAccountId(first?.id || '');
                    }}
                    className="w-full mt-0.5 px-2.5 py-1.5 bg-white border border-violet-200 rounded-lg font-semibold"
                  >
                    {banks.map((b: any) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-violet-800">Account (Masked)</label>
                  <select
                    value={selectedBankAccountId}
                    onChange={(e) => setSelectedBankAccountId(e.target.value)}
                    className="w-full mt-0.5 px-2.5 py-1.5 bg-white border border-violet-200 rounded-lg font-semibold"
                  >
                    {bankAccounts.map((a: any) => (
                      <option key={a.id} value={a.id}>
                        {a.maskedLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Credit (Udhar) Settings Panel (Screenshot #58) */}
            {!splitMode && paymentMethod === 'Credit' && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold uppercase text-amber-800">Credit (Udhar) Settings</span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-amber-200/70 text-amber-900 font-bold">
                    Tip: Select named customer
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-600">Pay Due Date *</label>
                    <input
                      type="date"
                      value={creditDueDate}
                      onChange={(e) => setCreditDueDate(e.target.value)}
                      className="w-full mt-0.5 px-2 py-1.5 bg-white border border-amber-200 rounded-lg font-semibold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-600">Cash Paid Now (Rs)</label>
                    <input
                      type="number"
                      min={0}
                      max={grandTotal}
                      value={cashPaidNow}
                      onChange={(e) => setCashPaidNow(Number(e.target.value))}
                      className="w-full mt-0.5 px-2 py-1.5 bg-white border border-amber-200 rounded-lg font-bold"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between font-bold text-amber-900 pt-1 border-t border-amber-200/70">
                  <span>Remaining Udhar Balance:</span>
                  <span>{formatPKR(Math.max(0, grandTotal - cashPaidNow), currency)}</span>
                </div>
              </div>
            )}

            {/* Replace / Trade-In Panel (Screenshot #59) */}
            {!splitMode && paymentMethod === 'Replace' && (
              <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold uppercase text-teal-800">Trade-In / Replace Product</span>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('Cash')}
                    className="text-[10px] font-bold text-teal-700 hover:underline cursor-pointer"
                  >
                    × Close
                  </button>
                </div>
                <input
                  value={replaceQuery}
                  onChange={(e) => setReplaceQuery(e.target.value)}
                  placeholder="Search previous invoice # (e.g. INV-000167) or customer..."
                  className="w-full px-2.5 py-1.5 bg-white border border-teal-200 rounded-lg"
                />
                {replacedInvoice && (
                  <div className="p-2 rounded-lg bg-white border border-teal-300 flex items-center justify-between">
                    <span className="font-bold text-teal-900">
                      Linked: {replacedInvoice.invoiceNumber} ({replacedInvoice.customerName})
                    </span>
                    <button onClick={() => setReplacedInvoice(null)} className="text-slate-400 cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {replaceResults?.items?.length > 0 && !replacedInvoice && (
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {replaceResults.items.map((inv: any) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => setReplacedInvoice(inv)}
                        className="w-full text-left px-2 py-1 rounded bg-white hover:bg-teal-100 flex justify-between text-[11px] cursor-pointer"
                      >
                        <span className="font-bold">{inv.invoiceNumber} · {inv.customerName}</span>
                        <span>{formatPKR(inv.grandTotal, currency)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Totals Footer */}
            <div className="space-y-2 pt-2 border-t border-slate-200 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-bold text-slate-900 tabular-nums">{formatPKR(subtotal, currency)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Discount Amount (Rs)</span>
                <input
                  type="number"
                  min={0}
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value)))}
                  className="w-24 text-right px-2.5 py-1 bg-white border border-slate-200 rounded-lg font-bold"
                />
              </div>
              {taxRate > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Tax ({taxRate}%)</span>
                  <span className="font-bold tabular-nums">{formatPKR(taxAmount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                <span className="text-sm font-extrabold text-slate-900">Grand Total</span>
                <span className="text-xl font-extrabold text-indigo-700 tabular-nums">
                  {formatPKR(grandTotal, currency)}
                </span>
              </div>
            </div>

            {checkoutError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold">
                {checkoutError}
              </div>
            )}

            <button
              type="button"
              disabled={cart.length === 0 || completeSale.isPending || (splitMode && !splitExact)}
              onClick={handleCheckout}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#5B3DF5] to-[#4F46E5] hover:opacity-95 disabled:opacity-40 text-white text-sm font-extrabold shadow-md shadow-indigo-500/20 flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <span>{completeSale.isPending ? 'Processing Sale...' : 'Complete Sale & Print'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
