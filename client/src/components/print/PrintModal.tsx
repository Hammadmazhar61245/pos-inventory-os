import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, X, Download } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { formatPKR } from '../../lib/api';

function buildWhatsAppUrl(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  const intl = digits.startsWith('0') ? `92${digits.slice(1)}` : digits.startsWith('92') ? digits : `92${digits}`;
  return `https://wa.me/${intl}`;
}

export function PrintModal() {
  const { printJob, setPrintJob, settings } = useAppStore();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    if (!printJob) return;
    const waUrl = buildWhatsAppUrl(settings?.whatsappNumber || '');
    if (!waUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(waUrl, { width: 110, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [printJob, settings?.whatsappNumber]);

  if (!printJob) return null;

  const isThermal = printJob.kind === 'thermal-receipt' || printJob.kind === 'repair-intake';
  const d = printJob.data || {};
  const shopName = settings?.shopName || 'Five Star Electronics Plus';
  const currency = settings?.currency || 'PKR';

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full overflow-hidden my-auto">
        <div className="no-print px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="text-sm font-bold text-slate-800">
            {printJob.kind === 'thermal-receipt' && '80mm Thermal POS Receipt Preview'}
            {printJob.kind === 'a5-invoice' && 'A5 Official Invoice Preview'}
            {printJob.kind === 'a5-quotation' && 'A5 Official Quotation Preview'}
            {printJob.kind === 'repair-intake' && '80mm Repair Intake Slip'}
            {printJob.kind === 'purchase-slip' && 'Purchase Order Intake Slip'}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Now
            </button>
            <button
              onClick={() => setPrintJob(null)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 bg-slate-100 max-h-[80vh] overflow-y-auto flex justify-center">
          <div
            id="print-area"
            className={`bg-white text-slate-900 shadow-sm border border-slate-200 ${
              isThermal ? 'w-[302px] p-4 text-[11px] font-mono' : 'w-[560px] p-7 text-xs'
            }`}
          >
            {/* Header */}
            <div className="text-center border-b border-dashed border-slate-300 pb-3 mb-3">
              <div className={`${isThermal ? 'text-sm' : 'text-lg'} font-extrabold uppercase tracking-tight`}>
                {shopName}
              </div>
              {settings?.shopAddress && <div className="text-[10px] text-slate-600 mt-0.5">{settings.shopAddress}</div>}
              {settings?.contactNumber && <div className="text-[10px] text-slate-600">Tel: {settings.contactNumber}</div>}
              {settings?.website && <div className="text-[10px] text-slate-500">{settings.website}</div>}
              {settings?.receiptHeader && <div className="text-[10px] font-semibold mt-1">{settings.receiptHeader}</div>}
            </div>

            {/* Repair Intake Slip */}
            {printJob.kind === 'repair-intake' && (
              <div className="space-y-2">
                <div className="text-center font-bold uppercase text-xs bg-slate-900 text-white py-1 rounded">
                  REPAIR INTAKE SLIP
                </div>
                <div className="flex justify-between">
                  <span>Ticket #:</span>
                  <span className="font-bold">{d.jobTicketNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span>Date:</span>
                  <span>
                    {d.bookingDate} {d.bookingTime}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Customer:</span>
                  <span className="font-bold">{d.customerName}</span>
                </div>
                {d.customerPhone && (
                  <div className="flex justify-between">
                    <span>Phone:</span>
                    <span>{d.customerPhone}</span>
                  </div>
                )}
                <div className="border-t border-dashed border-slate-300 pt-2">
                  <div className="font-bold">Item: {d.itemName}</div>
                  {d.serialNumber && <div>Serial: {d.serialNumber}</div>}
                  <div className="text-rose-700">Fault: {d.itemFault}</div>
                  {d.accessoriesReceived && <div>Accessories: {d.accessoriesReceived}</div>}
                </div>
                <div className="border-t border-dashed border-slate-300 pt-2 space-y-1">
                  <div className="flex justify-between">
                    <span>Estimated Cost:</span>
                    <span className="font-bold">{formatPKR(d.estimatedCost, currency)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Advance Paid:</span>
                    <span>{formatPKR(d.advancePaid, currency)}</span>
                  </div>
                  {d.expectedDeliveryDate && (
                    <div className="flex justify-between">
                      <span>Expected Delivery:</span>
                      <span>{d.expectedDeliveryDate}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Thermal Receipt or A5 Invoice or A5 Quotation or Purchase Slip */}
            {printJob.kind !== 'repair-intake' && (
              <>
                <div className="flex justify-between items-start mb-3 gap-2">
                  <div className="space-y-0.5">
                    <div className="font-bold uppercase text-indigo-700">
                      {printJob.kind === 'a5-quotation'
                        ? 'OFFICIAL QUOTATION (A5)'
                        : printJob.kind === 'purchase-slip'
                          ? 'PURCHASE INTAKE SLIP'
                          : 'SALES INVOICE'}
                    </div>
                    <div>
                      Ref:{' '}
                      <span className="font-bold">
                        {d.invoiceNumber || d.quotationNumber || d.purchaseNumber}
                      </span>
                    </div>
                    {d.billNumber && <div>Bill #: {d.billNumber}</div>}
                    {d.builtyNumber && (
                      <div>
                        Builty: {d.builtyNumber} ({d.builtyCompany || 'Cargo'})
                      </div>
                    )}
                  </div>
                  <div className="text-right space-y-0.5">
                    <div>Date: {d.date}</div>
                    {d.validUntil && <div>Valid Until: {d.validUntil}</div>}
                    <div>
                      Party: <span className="font-bold">{d.customerName || d.supplierName || 'Walk-In Customer'}</span>
                    </div>
                    {d.customerPhone && <div>Ph: {d.customerPhone}</div>}
                    {d.paymentMethod && <div>Pay: {d.paymentMethod}</div>}
                  </div>
                </div>

                {/* Items Table */}
                <table className="w-full border-collapse mb-3">
                  <thead>
                    <tr className="border-y border-slate-300 text-left">
                      <th className="py-1.5 font-bold">Item</th>
                      <th className="py-1.5 text-center font-bold">Qty</th>
                      <th className="py-1.5 text-right font-bold">Rate</th>
                      <th className="py-1.5 text-right font-bold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(d.items || []).map((it: any, idx: number) => (
                      <tr key={idx}>
                        <td className="py-1.5 pr-1">
                          <div className="font-semibold">{it.productName}</div>
                          {(it.barcode || (it.selectedBarcodes && it.selectedBarcodes.length > 0)) && (
                            <div className="text-[9px] text-slate-500">
                              SN: {it.selectedBarcodes?.length ? it.selectedBarcodes.join(', ') : it.barcode}
                            </div>
                          )}
                        </td>
                        <td className="py-1.5 text-center tabular-nums">{it.quantity}</td>
                        <td className="py-1.5 text-right tabular-nums">
                          {Number(it.sellingPrice ?? it.unitPrice ?? it.costPrice ?? 0).toLocaleString()}
                        </td>
                        <td className="py-1.5 text-right font-semibold tabular-nums">
                          {Number(
                            it.finalPrice ?? it.totalPrice ?? it.totalCost ?? Number(it.quantity || 1) * Number(it.sellingPrice ?? it.unitPrice ?? 0)
                          ).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Totals */}
                <div className="border-t border-dashed border-slate-300 pt-2 space-y-1">
                  <div className="flex justify-between">
                    <span>Subtotal:</span>
                    <span className="tabular-nums">{formatPKR(d.subtotal ?? d.totalAmount, currency)}</span>
                  </div>
                  {Number(d.discountTotal || 0) > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Discount / Saved:</span>
                      <span className="tabular-nums">-{formatPKR(d.discountTotal, currency)}</span>
                    </div>
                  )}
                  {Number(d.taxAmount || 0) > 0 && (
                    <div className="flex justify-between">
                      <span>Tax ({d.taxPercent ?? d.taxRate ?? 0}%):</span>
                      <span className="tabular-nums">{formatPKR(d.taxAmount, currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-extrabold border-t border-slate-300 pt-1.5 mt-1">
                    <span>GRAND TOTAL:</span>
                    <span className="tabular-nums">{formatPKR(d.grandTotal ?? d.totalAmount, currency)}</span>
                  </div>
                  {d.paymentMethod === 'Credit' && (
                    <>
                      <div className="flex justify-between">
                        <span>Paid Now:</span>
                        <span>{formatPKR(d.upfrontPaidAmount ?? d.paidAmount, currency)}</span>
                      </div>
                      <div className="flex justify-between text-rose-700 font-bold">
                        <span>Udhar Balance Due:</span>
                        <span>{formatPKR(d.creditAmount, currency)}</span>
                      </div>
                    </>
                  )}
                </div>

                {printJob.kind === 'a5-quotation' && d.termsAndConditions && (
                  <div className="mt-4 pt-2 border-t border-slate-200 text-[10px] text-slate-600 whitespace-pre-line">
                    <div className="font-bold text-slate-800 mb-1">Terms & Conditions:</div>
                    {d.termsAndConditions}
                  </div>
                )}
              </>
            )}

            {/* WhatsApp QR Footer */}
            <div className="mt-4 pt-3 border-t border-dashed border-slate-300 text-center space-y-1.5">
              {qrDataUrl && (
                <div className="flex flex-col items-center">
                  <img src={qrDataUrl} alt="WhatsApp QR" className="w-20 h-20" />
                  <div className="text-[9px] text-slate-500">Scan to chat on WhatsApp ({settings?.whatsappNumber})</div>
                </div>
              )}
              {settings?.receiptFooter1 && <div className="text-[10px] font-semibold text-slate-700">{settings.receiptFooter1}</div>}
              {settings?.receiptFooter2 && <div className="text-[9px] text-slate-500">{settings.receiptFooter2}</div>}
              <div className="text-[9px] text-slate-400">Thank you for your business!</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
