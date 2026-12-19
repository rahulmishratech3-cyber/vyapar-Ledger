import React, { useMemo, useState } from 'react';
import {
  Download,
  FileStack,
  Landmark,
  MessageCircle,
  Printer,
  Stamp,
  Truck,
  X,
} from 'lucide-react';
import { BankQrCode } from './BankQrCode';
import {
  downloadInvoicePdf,
  INVOICE_COPY_LABELS,
  numberToIndianWords,
  type InvoiceCopyLabel,
} from '../utils/invoicePdf';
import { formatINR, round2, type BusinessProfile, type Customer, type Invoice } from '../types/ledger';
import {
  formatGstRatePct,
  formatRecipientAddressLines,
  getInvoiceRule46Meta,
  getProfilePaymentQr,
  getProfileSignature,
  getUniformItemGstRate,
  resolvePaymentTermsText,
} from '../utils/gstRule46Meta';

interface InvoicePreviewModalProps {
  invoice: Invoice;
  profile: BusinessProfile;
  customer?: Customer;
  onClose: () => void;
  onOpenEwayBill?: (invoice: Invoice) => void;
  onOpenBrandingSettings?: () => void;
  onOpenWhatsApp?: (invoice: Invoice) => void;
  onNotify?: (message: string) => void;
}

export const InvoicePreviewModal: React.FC<InvoicePreviewModalProps> = ({
  invoice,
  profile,
  customer,
  onClose,
  onOpenEwayBill,
  onOpenBrandingSettings,
  onOpenWhatsApp,
  onNotify,
}) => {
  const [showWatermark, setShowWatermark] = useState(true);
  const [copySelection, setCopySelection] = useState<InvoiceCopyLabel | 'ALL_4'>(
    'ORIGINAL FOR RECIPIENT',
  );
  const [generatingPdf, setGeneratingPdf] = useState<'single' | 'quad' | null>(null);

  const hsnSummary = useMemo(() => {
    const map = new Map<
      string,
      { hsn: string; rate: number; taxable: number; cgst: number; sgst: number; igst: number }
    >();
    for (const item of invoice.items ?? []) {
      const key = `${item.hsnSac}__${item.gstRate}`;
      const existing = map.get(key) ?? {
        hsn: item.hsnSac,
        rate: item.gstRate,
        taxable: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
      };
      existing.taxable = round2(existing.taxable + item.taxableValue);
      existing.cgst = round2(existing.cgst + item.cgstAmount);
      existing.sgst = round2(existing.sgst + item.sgstAmount);
      existing.igst = round2(existing.igst + item.igstAmount);
      map.set(key, existing);
    }
    const freight = round2(invoice.freightCharges || 0);
    if (freight > 0) {
      const rate = invoice.freightGstRate ?? 18;
      const gst = round2((freight * rate) / 100);
      const cgst = invoice.taxMode === 'INTRA_STATE' ? round2(gst / 2) : 0;
      const sgst = invoice.taxMode === 'INTRA_STATE' ? round2(gst - cgst) : 0;
      const igst = invoice.taxMode === 'INTER_STATE' ? gst : 0;
      map.set(`9965__${rate}`, {
        hsn: '9965 (Freight)',
        rate,
        taxable: freight,
        cgst,
        sgst,
        igst,
      });
    }
    return Array.from(map.values());
  }, [invoice]);

  const balanceDue = round2(Math.max(0, invoice.grandTotal - invoice.amountPaid));
  const qrAmount = balanceDue > 0 ? balanceDue : invoice.grandTotal;
  const uploadedPaymentQr = useMemo(() => getProfilePaymentQr(profile), [profile]);
  const hasBankInfo = Boolean(
    profile.bankName ||
      profile.bankAccountNumber ||
      profile.bankIfsc ||
      profile.upiId ||
      uploadedPaymentQr,
  );
  const watermarkLabel = (profile.watermarkText || '').trim();

  const visibleCopies: InvoiceCopyLabel[] =
    copySelection === 'ALL_4' ? [...INVOICE_COPY_LABELS] : [copySelection];

  const rule46 = useMemo(() => getInvoiceRule46Meta(invoice), [invoice]);
  const signatureDataUrl = useMemo(() => getProfileSignature(profile), [profile]);
  const recipientAddressLines = useMemo(
    () =>
      formatRecipientAddressLines(
        customer,
        invoice.placeOfSupplyName,
        invoice.placeOfSupplyCode,
      ),
    [customer, invoice.placeOfSupplyName, invoice.placeOfSupplyCode],
  );
  const uniformGstRate = useMemo(() => getUniformItemGstRate(invoice), [invoice]);
  const resolvedTermsText = useMemo(
    () =>
      resolvePaymentTermsText(
        invoice.notes || profile.termsNotes || '',
        invoice.invoiceDate,
        invoice.dueDate,
      ),
    [invoice.notes, profile.termsNotes, invoice.invoiceDate, invoice.dueDate],
  );
  const hasEinvoiceDetails = Boolean(
    rule46.irn || rule46.ackNo || rule46.ackDate || rule46.einvoiceQrDataUrl,
  );
  const isIntra = invoice.taxMode === 'INTRA_STATE';

  const handleDownloadPdf = async (mode: 'single' | 'quad') => {
    setGeneratingPdf(mode);
    try {
      const fileName = await downloadInvoicePdf({
        invoice,
        profile,
        customer,
        mode,
        copyLabel: copySelection === 'ALL_4' ? 'ORIGINAL FOR RECIPIENT' : copySelection,
        showWatermark,
      });
      onNotify?.(`Downloaded ${fileName}`);
    } finally {
      setGeneratingPdf(null);
    }
  };

  return (
    <div className="print-modal-backdrop fixed inset-0 z-50 flex items-start justify-center bg-slate-900/50 p-4 overflow-y-auto">
      <div className="my-auto w-full max-w-[210mm] rounded-xl border border-slate-200 bg-white print-invoice-sheet">
        <div className="no-print sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 rounded-t-xl border-b border-slate-200 bg-white px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-sm font-semibold text-slate-900">
              {invoice.invoiceNumber}
            </span>
            <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
              Status: {invoice.status}
            </span>
            <select
              value={copySelection}
              onChange={(e) => setCopySelection(e.target.value as InvoiceCopyLabel | 'ALL_4')}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-700 focus:outline-none"
            >
              {INVOICE_COPY_LABELS.map((label) => (
                <option key={label} value={label}>
                  {label}
                </option>
              ))}
              <option value="ALL_4">ALL 4 COPIES (PREVIEW &amp; PRINT)</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {watermarkLabel && (
              <button
                type="button"
                onClick={() => setShowWatermark((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  showWatermark
                    ? 'border-blue-200 bg-blue-50 text-blue-800'
                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Stamp className="h-3.5 w-3.5" />
                Watermark
              </button>
            )}
            {onOpenBrandingSettings && (
              <button
                type="button"
                onClick={onOpenBrandingSettings}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Landmark className="h-3.5 w-3.5 text-slate-600" />
                Bank &amp; Logo
              </button>
            )}
            {invoice.grandTotal > 50000 && onOpenEwayBill && (
              <button
                type="button"
                onClick={() => onOpenEwayBill(invoice)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <Truck className="h-3.5 w-3.5 text-blue-700" />
                E-Way Bill
              </button>
            )}
            {onOpenWhatsApp && (
              <button
                type="button"
                onClick={() => onOpenWhatsApp(invoice)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                WhatsApp
              </button>
            )}
            <button
              type="button"
              disabled={generatingPdf !== null}
              onClick={() => handleDownloadPdf('single')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-blue-700" />
              {generatingPdf === 'single' ? 'Saving...' : 'A4 PDF'}
            </button>
            <button
              type="button"
              disabled={generatingPdf !== null}
              onClick={() => handleDownloadPdf('quad')}
              title="Download single A4 PDF containing Original, Duplicate, Triplicate, and Extra Copy"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <FileStack className="h-3.5 w-3.5 text-blue-700" />
              {generatingPdf === 'quad' ? 'Building...' : '4-Copy A4 PDF'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print A4
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="divide-y-4 divide-slate-200 print:divide-y-0">
          {visibleCopies.map((copyLabel, copyIdx) => (
            <div
              key={copyLabel}
              className={`a4-invoice-page relative flex min-h-[276mm] flex-col justify-between overflow-hidden p-8 sm:p-10 text-xs text-slate-800 ${
                copyIdx < visibleCopies.length - 1 ? 'a4-page-break' : ''
              }`}
            >
              <div className="space-y-5">
              {/* Diagonal Watermark Layer */}
              {showWatermark && (watermarkLabel || profile.logoDataUrl) && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-0 flex flex-col items-center justify-center select-none overflow-hidden"
                >
                  {profile.logoDataUrl && (
                    <img
                      src={profile.logoDataUrl}
                      alt=""
                      className="h-44 w-44 object-contain opacity-[0.04]"
                    />
                  )}
                  {watermarkLabel && (
                    <div className="-rotate-30 text-center text-4xl sm:text-5xl font-extrabold tracking-[0.22em] uppercase text-slate-900/[0.055] whitespace-nowrap">
                      {watermarkLabel}
                    </div>
                  )}
                </div>
              )}

              {/* Header with Firm Logo & Copy Label */}
              <div className="relative z-10 flex flex-wrap items-start justify-between gap-6 border-b border-slate-300 pb-5">
                <div className="flex items-start gap-4">
                  {profile.logoDataUrl && (
                    <img
                      src={profile.logoDataUrl}
                      alt={`${profile.legalName} Logo`}
                      className="h-16 w-16 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-1"
                    />
                  )}
                  <div>
                    <h1 className="text-xl font-bold text-slate-900">
                      {profile.legalName || profile.tradeName || 'Your Business Name'}
                    </h1>
                    {profile.address && (
                      <p className="mt-1 max-w-md text-slate-600 whitespace-pre-line">
                        {profile.address}
                      </p>
                    )}
                    <p className="mt-1.5 font-mono text-slate-800">
                      GSTIN:{' '}
                      <span className="font-semibold">{profile.gstin || 'Unregistered'}</span> ·
                      State: {profile.stateName} ({profile.stateCode})
                    </p>
                    {(profile.phone || profile.email) && (
                      <p className="mt-0.5 text-slate-600">
                        {[profile.phone, profile.email].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <div className="inline-block rounded border border-slate-800 bg-slate-50 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-slate-900">
                    {copyLabel}
                  </div>
                  <div className="mt-1.5 text-base font-bold tracking-tight text-slate-900">
                    TAX INVOICE
                  </div>
                  <div className="mt-1.5 space-y-1 font-mono tabular-nums">
                    <div>
                      Invoice #: <span className="font-semibold">{invoice.invoiceNumber}</span>
                    </div>
                    <div>Date: {invoice.invoiceDate}</div>
                    <div>Due Date: {invoice.dueDate}</div>
                    <div>
                      Reverse Charge:{' '}
                      <span className="font-semibold">
                        {rule46.isReverseCharge ? 'Yes' : 'No'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {hasEinvoiceDetails && (
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-300 bg-slate-50/80 px-4 py-2.5 text-[11px]">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      E-Invoice Details
                    </div>
                    {rule46.irn && (
                      <div className="break-all font-mono text-[10.5px] text-slate-800">
                        <span className="font-sans font-semibold text-slate-600">IRN:</span>{' '}
                        {rule46.irn}
                      </div>
                    )}
                    {(rule46.ackNo || rule46.ackDate) && (
                      <div className="flex flex-wrap gap-x-5 gap-y-0.5 font-mono text-[10.5px] text-slate-800">
                        {rule46.ackNo && (
                          <span>
                            <span className="font-sans font-semibold text-slate-600">Ack. No.:</span>{' '}
                            {rule46.ackNo}
                          </span>
                        )}
                        {rule46.ackDate && (
                          <span>
                            <span className="font-sans font-semibold text-slate-600">
                              Ack. Date:
                            </span>{' '}
                            {rule46.ackDate}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  {rule46.einvoiceQrDataUrl && (
                    <div className="shrink-0 rounded border border-slate-200 bg-white p-1.5 text-center">
                      <img
                        src={rule46.einvoiceQrDataUrl}
                        alt="E-Invoice QR"
                        className="mx-auto h-16 w-16 object-contain"
                      />
                      <div className="mt-0.5 text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                        E-Invoice QR
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="relative z-10 grid grid-cols-1 gap-4 sm:grid-cols-2 rounded-lg border border-slate-200 p-4 bg-slate-50/60">
                <div>
                  <div className="text-[11px] font-semibold text-slate-500">Billed To</div>
                  <div className="mt-1 text-sm font-semibold text-slate-900">
                    {invoice.customerName}
                  </div>
                  {recipientAddressLines.length > 0 && (
                    <div className="mt-0.5 space-y-0.5 text-slate-600">
                      {recipientAddressLines.map((line, lineIdx) => (
                        <div key={lineIdx}>{line}</div>
                      ))}
                    </div>
                  )}
                  <p className="mt-1 font-mono text-slate-700">
                    GSTIN: {invoice.customerGstin || 'Unregistered (B2C)'}
                  </p>
                </div>
                <div className="sm:text-right">
                  <div className="text-[11px] font-semibold text-slate-500">Place of Supply</div>
                  <div className="mt-1 font-medium text-slate-900">
                    {invoice.placeOfSupplyName} (Code: {invoice.placeOfSupplyCode})
                  </div>
                  <div className="mt-1 text-slate-600">
                    Supply Type:{' '}
                    {invoice.taxMode === 'INTRA_STATE'
                      ? 'Intra-State (CGST + SGST)'
                      : 'Inter-State (IGST)'}
                  </div>
                </div>
              </div>

              <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 rounded-lg border border-slate-300 bg-white/85">
                <div className="px-3.5 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    PO Number
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                    {invoice.poNumber || '—'}
                  </div>
                </div>
                <div className="px-3.5 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    PO Date
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-medium tabular-nums text-slate-900">
                    {invoice.poDate || '—'}
                  </div>
                </div>
                <div className="px-3.5 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    E-Way Bill No.
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                    {invoice.ewayBillNumber || '—'}
                  </div>
                </div>
                <div className="px-3.5 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Vehicle No.
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                    {invoice.vehicleNumber || '—'}
                  </div>
                </div>
              </div>

              <table className="relative z-10 w-full border-collapse border border-slate-300 bg-white/80">
                <thead>
                  <tr className="bg-slate-100/90 text-slate-700">
                    <th className="border border-slate-300 px-2.5 py-2 text-left">#</th>
                    <th className="border border-slate-300 px-2.5 py-2 text-left">
                      Item &amp; Description
                    </th>
                    <th className="border border-slate-300 px-2.5 py-2 text-left">HSN/SAC</th>
                    <th className="border border-slate-300 px-2.5 py-2 text-right">Qty</th>
                    <th className="border border-slate-300 px-2.5 py-2 text-right">Rate</th>
                    <th className="border border-slate-300 px-2.5 py-2 text-right">Taxable</th>
                    {isIntra ? (
                      <>
                        <th className="border border-slate-300 px-2.5 py-2 text-right whitespace-nowrap">
                          {uniformGstRate !== null
                            ? `CGST ${formatGstRatePct(uniformGstRate / 2)}`
                            : 'CGST'}
                        </th>
                        <th className="border border-slate-300 px-2.5 py-2 text-right whitespace-nowrap">
                          {uniformGstRate !== null
                            ? `SGST ${formatGstRatePct(uniformGstRate / 2)}`
                            : 'SGST'}
                        </th>
                      </>
                    ) : (
                      <th className="border border-slate-300 px-2.5 py-2 text-right whitespace-nowrap">
                        {uniformGstRate !== null
                          ? `IGST ${formatGstRatePct(uniformGstRate)}`
                          : 'IGST'}
                      </th>
                    )}
                    <th className="border border-slate-300 px-2.5 py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(invoice.items ?? []).map((item, idx) => (
                    <tr key={item.id}>
                      <td className="border border-slate-300 px-2.5 py-2 font-mono">{idx + 1}</td>
                      <td className="border border-slate-300 px-2.5 py-2">
                        <div className="font-medium text-slate-900">{item.itemName}</div>
                        <div className="text-[11px] text-slate-500">
                          SKU: {item.sku} · GST {item.gstRate}%
                          {item.discountPct > 0 ? ` · Disc ${item.discountPct}%` : ''}
                        </div>
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 font-mono">
                        {item.hsnSac}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums">
                        {item.qty} {item.unit}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums">
                        {item.rate.toFixed(2)}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums">
                        {item.taxableValue.toFixed(2)}
                      </td>
                      {isIntra ? (
                        <>
                          <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums">
                            {uniformGstRate === null && (
                              <div className="text-[10px] text-slate-500">
                                {formatGstRatePct(item.gstRate / 2)}
                              </div>
                            )}
                            <div>{item.cgstAmount.toFixed(2)}</div>
                          </td>
                          <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums">
                            {uniformGstRate === null && (
                              <div className="text-[10px] text-slate-500">
                                {formatGstRatePct(item.gstRate / 2)}
                              </div>
                            )}
                            <div>{item.sgstAmount.toFixed(2)}</div>
                          </td>
                        </>
                      ) : (
                        <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums">
                          {uniformGstRate === null && (
                            <div className="text-[10px] text-slate-500">
                              {formatGstRatePct(item.gstRate)}
                            </div>
                          )}
                          <div>{item.igstAmount.toFixed(2)}</div>
                        </td>
                      )}
                      <td className="border border-slate-300 px-2.5 py-2 text-right font-mono font-semibold tabular-nums">
                        {item.lineTotal.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="relative z-10 grid grid-cols-1 gap-5 sm:grid-cols-[1.45fr_1fr]">
                <div>
                  <div className="font-semibold text-slate-700">HSN / SAC Tax Summary</div>
                  <table className="mt-2 w-full border-collapse border border-slate-300 text-[10.5px] bg-white/80">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600">
                        <th className="border border-slate-300 px-1.5 py-1 text-left">HSN/SAC</th>
                        <th className="border border-slate-300 px-1.5 py-1 text-right">Taxable</th>
                        {isIntra ? (
                          <>
                            <th className="border border-slate-300 px-1.5 py-1 text-right whitespace-nowrap">
                              CGST Rate
                            </th>
                            <th className="border border-slate-300 px-1.5 py-1 text-right whitespace-nowrap">
                              CGST Amt
                            </th>
                            <th className="border border-slate-300 px-1.5 py-1 text-right whitespace-nowrap">
                              SGST Rate
                            </th>
                            <th className="border border-slate-300 px-1.5 py-1 text-right whitespace-nowrap">
                              SGST Amt
                            </th>
                          </>
                        ) : (
                          <>
                            <th className="border border-slate-300 px-1.5 py-1 text-right whitespace-nowrap">
                              IGST Rate
                            </th>
                            <th className="border border-slate-300 px-1.5 py-1 text-right whitespace-nowrap">
                              IGST Amt
                            </th>
                          </>
                        )}
                        <th className="border border-slate-300 px-1.5 py-1 text-right whitespace-nowrap">
                          Total Tax
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {hsnSummary.map((row) => (
                        <tr key={`${row.hsn}-${row.rate}`}>
                          <td className="border border-slate-300 px-1.5 py-1 font-mono">
                            {row.hsn}
                          </td>
                          <td className="border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums">
                            {row.taxable.toFixed(2)}
                          </td>
                          {isIntra ? (
                            <>
                              <td className="border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums">
                                {formatGstRatePct(row.rate / 2)}
                              </td>
                              <td className="border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums">
                                {row.cgst.toFixed(2)}
                              </td>
                              <td className="border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums">
                                {formatGstRatePct(row.rate / 2)}
                              </td>
                              <td className="border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums">
                                {row.sgst.toFixed(2)}
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums">
                                {formatGstRatePct(row.rate)}
                              </td>
                              <td className="border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums">
                                {row.igst.toFixed(2)}
                              </td>
                            </>
                          )}
                          <td className="border border-slate-300 px-1.5 py-1 text-right font-mono font-semibold tabular-nums">
                            {(row.cgst + row.sgst + row.igst).toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="mt-3 text-slate-600">
                    <span className="font-semibold text-slate-800">Amount in Words:</span>{' '}
                    {numberToIndianWords(invoice.grandTotal)}
                  </div>
                </div>

                <div className="space-y-1.5 rounded-lg border border-slate-300 bg-white/85 p-4">
                  <div className="flex justify-between">
                    <span>Items Taxable Value</span>
                    <span className="font-mono tabular-nums">{formatINR(invoice.subtotal)}</span>
                  </div>
                  {(invoice.freightCharges || 0) > 0 && (
                    <div className="flex justify-between">
                      <span>Freight Charges ({invoice.freightGstRate ?? 18}% GST)</span>
                      <span className="font-mono tabular-nums">
                        {formatINR(invoice.freightCharges)}
                      </span>
                    </div>
                  )}
                  {invoice.taxMode === 'INTRA_STATE' ? (
                    <>
                      <div className="flex justify-between">
                        <span>Total CGST</span>
                        <span className="font-mono tabular-nums">
                          {formatINR(invoice.cgstTotal)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Total SGST</span>
                        <span className="font-mono tabular-nums">
                          {formatINR(invoice.sgstTotal)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between">
                      <span>Total IGST</span>
                      <span className="font-mono tabular-nums">{formatINR(invoice.igstTotal)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-500">
                    <span>Round Off</span>
                    <span className="font-mono tabular-nums">{invoice.roundOff.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-300 pt-2 text-sm font-bold text-slate-900">
                    <span>Invoice Total</span>
                    <span className="font-mono tabular-nums">{formatINR(invoice.grandTotal)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span>Amount Paid</span>
                    <span className="font-mono tabular-nums">{formatINR(invoice.amountPaid)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-slate-900">
                    <span>Balance Due</span>
                    <span className="font-mono tabular-nums">{formatINR(balanceDue)}</span>
                  </div>
                </div>
              </div>

              </div>

              <div className="relative z-10 mt-6 space-y-5">
              {/* Bank Details & Scannable Payment QR Section */}
              {hasBankInfo && (
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-5 rounded-lg border border-slate-300 bg-slate-50/70 p-4">
                  <div className="space-y-1 text-[11px] text-slate-700">
                    <div className="text-xs font-semibold text-slate-900">
                      Company&apos;s Bank Details (NEFT / RTGS / IMPS / UPI)
                    </div>
                    <div className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-0.5 pt-0.5">
                      <span className="text-slate-500">Account Name:</span>
                      <span className="font-medium text-slate-900">
                        {profile.bankAccountHolder || profile.legalName}
                      </span>
                      {profile.bankName && (
                        <>
                          <span className="text-slate-500">Bank Name:</span>
                          <span className="font-medium text-slate-900">{profile.bankName}</span>
                        </>
                      )}
                      {profile.bankAccountNumber && (
                        <>
                          <span className="text-slate-500">Account No.:</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {profile.bankAccountNumber}
                          </span>
                        </>
                      )}
                      {(profile.bankIfsc || profile.bankBranch) && (
                        <>
                          <span className="text-slate-500">IFSC / Branch:</span>
                          <span className="font-mono text-slate-800">
                            {profile.bankIfsc}
                            {profile.bankIfsc && profile.bankBranch ? ' · ' : ''}
                            <span className="font-sans">{profile.bankBranch}</span>
                          </span>
                        </>
                      )}
                      {profile.upiId && (
                        <>
                          <span className="text-slate-500">UPI ID:</span>
                          <span className="font-mono font-semibold text-blue-800">
                            {profile.upiId}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {(uploadedPaymentQr ||
                    profile.upiId ||
                    (profile.bankAccountNumber && profile.bankIfsc)) && (
                    <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
                      {uploadedPaymentQr ? (
                        <img
                          src={uploadedPaymentQr}
                          alt="BHIM UPI Payment QR Code"
                          className="h-[88px] w-[88px] object-contain bg-white"
                        />
                      ) : (
                        <BankQrCode
                          profile={profile}
                          amount={qrAmount}
                          invoiceNumber={invoice.invoiceNumber}
                          size={88}
                        />
                      )}
                      <div className="text-[11px] leading-tight">
                        <div className="font-semibold text-slate-900">Payment QR</div>
                        <div className="mt-0.5 text-slate-500">
                          {uploadedPaymentQr ? 'BHIM UPI · Scan & Pay' : 'Scan & Pay (UPI / Bank)'}
                        </div>
                        <div className="mt-1 font-mono font-semibold tabular-nums text-slate-900">
                          {formatINR(qrAmount)}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="relative z-10 flex flex-wrap items-end justify-between gap-6 border-t border-slate-200 pt-5">
                <div className="max-w-md text-[11px] text-slate-600 whitespace-pre-line">
                  <div className="font-semibold text-slate-800 mb-1">Terms &amp; Conditions</div>
                  {resolvedTermsText}
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-slate-500">
                    For {profile.legalName || profile.tradeName || 'Authorized Issuer'}
                  </div>
                  {signatureDataUrl ? (
                    <div className="mt-2 mb-1 flex justify-end">
                      <img
                        src={signatureDataUrl}
                        alt="Authorized Signature"
                        className="max-h-14 max-w-[160px] object-contain"
                      />
                    </div>
                  ) : (
                    <div className="mt-8" />
                  )}
                  <div className="border-t border-slate-400 pt-1 text-xs font-medium text-slate-800">
                    Authorized Signatory
                  </div>
                </div>
              </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
