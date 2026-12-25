import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Volume2,
  VolumeX,
  Download,
  ScanBarcode,
  Eye,
  Printer,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-react';
import { api, exportTablePDF, formatPKR, getDateRangePreset } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

export function SaleHistoryPage() {
  const [searchParams] = useSearchParams();
  const qc = useQueryClient();
  const { settings, scannerBeep, toggleScannerBeep, setPrintJob } = useAppStore();
  const currency = settings?.currency || 'PKR';

  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [preset, setPreset] = useState('All Time');
  const [hideReturned, setHideReturned] = useState(false);
  const [page, setPage] = useState(1);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [returnModalSale, setReturnModalSale] = useState<any>(null);
  const [returnQtyMap, setReturnQtyMap] = useState<Record<number, number>>({});
  const [refundMethod, setRefundMethod] = useState('Cash');
  const [returnReason, setReturnReason] = useState('Customer Return');

  const range = getDateRangePreset(preset);

  const { data, isLoading } = useQuery({
    queryKey: ['sales', search, preset, hideReturned, page],
    queryFn: () =>
      api(
        `/api/sales?search=${encodeURIComponent(search)}&startDate=${range.startDate}&endDate=${range.endDate}&hideReturned=${hideReturned}&page=${page}&limit=30`
      ),
  });

  const submitReturn = useMutation({
    mutationFn: ({ saleId, payload }: { saleId: string; payload: any }) =>
      api(`/api/sales/${saleId}/return`, { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sales'] });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setReturnModalSale(null);
    },
  });

  const kpis = data?.kpis || {};
  const items = data?.items || [];

  const handleExportPDF = () => {
    exportTablePDF({
      title: 'Sales Ledger & Invoices Report',
      subtitle: `Period: ${preset} · ${kpis.invoicesCount ?? 0} Invoices`,
      shopName: settings?.shopName,
      columns: ['Invoice #', 'Date', 'Customer', 'Payment', 'Cashier', 'Grand Total'],
      rows: items.map((s: any) => [
        s.invoiceNumber,
        s.date,
        s.customerName,
        s.paymentMethod,
        s.cashierName,
        formatPKR(s.grandTotal, currency),
      ]),
      filename: 'sales-ledger.pdf',
      summaryLine: `Total Net Revenue: ${formatPKR(kpis.totalRevenue, currency)}`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Sale History &amp; Invoices</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Filter by date, search by barcode gun, product serial no., item name, or customer
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={toggleScannerBeep}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              scannerBeep
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {scannerBeep ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            Scanner Beep {scannerBeep ? 'ON' : 'OFF'}
          </button>
          <button
            onClick={handleExportPDF}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-4 h-4" /> Download Sales Ledger (PDF)
          </button>
        </div>
      </div>

      {/* 4 KPI Cards (Screenshot #5) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-[10px] font-bold uppercase text-slate-400">Invoices Count</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{kpis.invoicesCount ?? 0}</div>
          <div className="text-[11px] text-slate-500 mt-1">Total matched sales</div>
        </div>
        <div className="bg-white rounded-2xl border border-indigo-200 p-5">
          <div className="text-[10px] font-bold uppercase text-indigo-500">Total Net Revenue</div>
          <div className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">
            {formatPKR(kpis.totalRevenue, currency)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">For selected period</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-[10px] font-bold uppercase text-slate-400">Items Sold</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{kpis.itemsSold ?? 0} Units</div>
          <div className="text-[11px] text-slate-500 mt-1">Camera &amp; gear units</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-5">
          <div className="text-[10px] font-bold uppercase text-emerald-600">Avg. Ticket Size</div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
            {formatPKR(kpis.avgTicket, currency)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Per invoice average</div>
        </div>
      </div>

      {/* Filter & Settings Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 text-xs">
          <div className="text-slate-600">
            <strong className="text-slate-900">Sale History Settings:</strong> Automatically exclude returned items when viewing sales &amp; invoices
          </div>
          <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={hideReturned}
              onChange={(e) => setHideReturned(e.target.checked)}
              className="w-4 h-4 accent-indigo-600"
            />
            Hide Returned Items
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px]">Configured</span>
          </label>
        </div>

        <div className="relative">
          <ScanBarcode className="w-4 h-4 text-indigo-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Scan barcode with gun OR type serial no., invoice # (e.g. INV-000167), product title, customer..."
            className="w-full pl-10 pr-24 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-bold">
            {data?.total ?? 0} found
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {['All Time', 'Today', 'Yesterday', 'Last 7 Days', 'This Month'].map((p) => (
            <button
              key={p}
              onClick={() => {
                setPreset(p);
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                preset === p ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Invoices Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between text-xs">
          <div className="font-bold text-slate-900">
            Invoices Record <span className="ml-1.5 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{data?.total ?? 0} Total</span>
          </div>
          <div className="font-bold text-indigo-700">
            Filtered Total Value: {formatPKR(kpis.totalRevenue, currency)}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-bold border-b border-slate-100">
              <tr>
                <th className="px-4 py-3 text-left">Invoice &amp; Bill #</th>
                <th className="px-4 py-3 text-left">Date &amp; Time</th>
                <th className="px-4 py-3 text-left">Customer</th>
                <th className="px-4 py-3 text-left">Items / Serial No.</th>
                <th className="px-4 py-3 text-center">Payment</th>
                <th className="px-4 py-3 text-left">Cashier</th>
                <th className="px-4 py-3 text-right">Grand Total</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">Loading invoices...</td>
                </tr>
              ) : (
                items.map((sale: any) => {
                  const isExp = Boolean(expandedRows[sale.id]);
                  const netUnits = (sale.items || []).reduce(
                    (a: number, i: any) => a + Math.max(0, Number(i.quantity || 0) - Number(i.returnedQuantity || 0)),
                    0
                  );
                  const allReturned = sale.returnStatus === 'Returned' || (sale.grandTotal <= 0 && sale.returnedAmount > 0);

                  return (
                    <React.Fragment key={sale.id}>
                      <tr className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-bold text-indigo-700">{sale.invoiceNumber}</div>
                          <div className="text-[10px] text-slate-400">Bill: {sale.billNumber}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          <div>{sale.date}</div>
                          <div className="text-[10px] text-slate-400">
                            {new Date(sale.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{sale.customerName}</div>
                          {sale.customerPhone && <div className="text-[10px] text-slate-500">{sale.customerPhone}</div>}
                        </td>
                        <td className="px-4 py-3">
                          {allReturned ? (
                            <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold text-[10px]">
                              0 Units (All Returned)
                            </span>
                          ) : (
                            <div className="space-y-1">
                              <button
                                onClick={() => setExpandedRows((e) => ({ ...e, [sale.id]: !e[sale.id] }))}
                                className="inline-flex items-center gap-1 font-semibold text-slate-800 hover:text-indigo-600 cursor-pointer"
                              >
                                {netUnits} Units ({sale.items.length} items)
                                {isExp ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              </button>
                              <div className="flex flex-wrap gap-1">
                                {sale.items
                                  .filter((i: any) => i.barcode)
                                  .slice(0, 3)
                                  .map((i: any, idx: number) => (
                                    <span
                                      key={idx}
                                      className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px]"
                                    >
                                      SN: {i.barcode}
                                    </span>
                                  ))}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              sale.paymentMethod === 'Online'
                                ? 'bg-amber-50 text-amber-700'
                                : sale.paymentMethod === 'Credit'
                                  ? 'bg-rose-50 text-rose-700'
                                  : sale.paymentMethod === 'Split'
                                    ? 'bg-indigo-50 text-indigo-700'
                                    : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {sale.paymentMethod}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600 font-medium">{sale.cashierName}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          <div className={`font-extrabold ${allReturned ? 'line-through text-rose-500' : 'text-slate-900'}`}>
                            {formatPKR(sale.grandTotal, currency)}
                          </div>
                          {sale.discountTotal > 0 && (
                            <div className="text-[10px] font-bold text-emerald-600">
                              Saved {formatPKR(sale.discountTotal, currency)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => setPrintJob({ kind: 'a5-invoice', data: sale })}
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" /> View
                            </button>
                            <button
                              onClick={() => setPrintJob({ kind: 'thermal-receipt', data: sale })}
                              className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Printer className="w-3 h-3" /> Print Bill
                            </button>
                            <button
                              disabled={allReturned}
                              onClick={() => {
                                setReturnModalSale(sale);
                                const init: Record<number, number> = {};
                                sale.items.forEach((it: any, idx: number) => {
                                  init[idx] = Math.max(0, Number(it.quantity) - Number(it.returnedQuantity || 0));
                                });
                                setReturnQtyMap(init);
                              }}
                              className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-rose-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" /> {allReturned ? 'Returned' : 'Return'}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExp && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={8} className="px-6 py-3">
                            <div className="text-[11px] font-bold text-slate-500 uppercase mb-1.5">Line Items</div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              {sale.items.map((it: any, idx: number) => (
                                <div key={idx} className="p-2.5 rounded-xl bg-white border border-slate-200 flex justify-between text-xs">
                                  <div>
                                    <div className="font-bold text-slate-800">{it.productName}</div>
                                    {it.barcode && <div className="font-mono text-[10px] text-slate-500">SN: {it.barcode}</div>}
                                  </div>
                                  <div className="text-right tabular-nums">
                                    <div className="font-bold">{it.quantity} × {formatPKR(it.sellingPrice, currency)}</div>
                                    <div className="text-[11px] text-indigo-700 font-bold">{formatPKR(it.finalPrice, currency)}</div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sale Return Modal */}
      {returnModalSale && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Process Customer Return</h3>
                <p className="text-xs text-slate-500">
                  {returnModalSale.invoiceNumber} · {returnModalSale.customerName}
                </p>
              </div>
              <button onClick={() => setReturnModalSale(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {returnModalSale.items.map((it: any, idx: number) => {
                const maxQty = Math.max(0, Number(it.quantity) - Number(it.returnedQuantity || 0));
                return (
                  <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{it.productName}</div>
                      <div className="text-slate-500">Max returnable: {maxQty} @ {formatPKR(it.sellingPrice, currency)}</div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={maxQty}
                      value={returnQtyMap[idx] ?? 0}
                      onChange={(e) => setReturnQtyMap({ ...returnQtyMap, [idx]: Math.min(maxQty, Math.max(0, Number(e.target.value))) })}
                      className="w-16 text-center py-1.5 bg-white border border-slate-200 rounded-lg font-bold"
                    />
                  </div>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold text-slate-600">Refund Method</label>
                <select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)} className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl bg-white">
                  <option value="Cash">Cash Drawer</option>
                  <option value="Online">Online / Bank</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-600">Reason</label>
                <input value={returnReason} onChange={(e) => setReturnReason(e.target.value)} className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setReturnModalSale(null)} className="px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer">
                Cancel
              </button>
              <button
                onClick={() => {
                  const retItems = returnModalSale.items
                    .map((it: any, idx: number) => ({ ...it, quantity: Number(returnQtyMap[idx] || 0) }))
                    .filter((x: any) => x.quantity > 0);
                  submitReturn.mutate({
                    saleId: returnModalSale.id,
                    payload: { items: retItems, refundMethod, reason: returnReason },
                  });
                }}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                Confirm Return &amp; Restock
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
