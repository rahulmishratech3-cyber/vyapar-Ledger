import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink, FileStack, MessageCircle, X } from 'lucide-react';
import { formatINR, round2, type BusinessProfile, type Customer, type Invoice } from '../types/ledger';

interface WhatsAppShareModalProps {
  invoice: Invoice;
  profile: BusinessProfile;
  customer?: Customer;
  initialTemplate?: TemplateKey;
  onClose: () => void;
  onDownloadSinglePdf: (invoice: Invoice) => Promise<void>;
  onDownloadQuadPdf: (invoice: Invoice) => Promise<void>;
}

type TemplateKey = 'standard' | 'reminder' | 'dispatch' | 'receipt';

const TEMPLATE_LABELS: Array<{ key: TemplateKey; label: string }> = [
  { key: 'standard', label: 'Tax Invoice' },
  { key: 'reminder', label: 'Payment Reminder' },
  { key: 'dispatch', label: 'Dispatch Notice' },
  { key: 'receipt', label: 'Payment Receipt' },
];

function normalizeWhatsAppPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

function buildTemplateMessage(
  key: TemplateKey,
  invoice: Invoice,
  profile: BusinessProfile,
): string {
  const firm = profile.tradeName || profile.legalName;
  const totalTax = round2(invoice.cgstTotal + invoice.sgstTotal + invoice.igstTotal);
  const balanceDue = round2(Math.max(0, invoice.grandTotal - invoice.amountPaid));
  const bankSummary = [
    profile.bankName ? `Bank: ${profile.bankName}` : '',
    profile.bankAccountNumber ? `A/C: ${profile.bankAccountNumber}` : '',
    profile.bankIfsc ? `IFSC: ${profile.bankIfsc}` : '',
    profile.upiId ? `UPI: ${profile.upiId}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  switch (key) {
    case 'reminder':
      return [
        `Namaste ${invoice.customerName},`,
        '',
        `Friendly reminder for GST Invoice *${invoice.invoiceNumber}* dated ${invoice.invoiceDate} from *${firm}*.`,
        `Invoice Total: *${formatINR(invoice.grandTotal)}*`,
        `Paid So Far: ${formatINR(invoice.amountPaid)}`,
        `Balance Due: *${formatINR(balanceDue)}* (Due Date: ${invoice.dueDate})`,
        bankSummary ? `\nPayment Details:\n${bankSummary}` : '',
        '',
        `Please share the UTR/reference once transferred. Thank you!`,
        `— ${profile.legalName}`,
      ]
        .filter((line) => line !== undefined)
        .join('\n')
        .replace(/\n{3,}/g, '\n\n');

    case 'dispatch':
      return [
        `Dear ${invoice.customerName},`,
        '',
        `Your order has been billed and scheduled for dispatch under GST Invoice *${invoice.invoiceNumber}* (${invoice.invoiceDate}).`,
        `Place of Supply: ${invoice.placeOfSupplyName} (${invoice.placeOfSupplyCode})`,
        invoice.poNumber
          ? `PO Ref: ${invoice.poNumber}${invoice.poDate ? ` (${invoice.poDate})` : ''}`
          : '',
        invoice.ewayBillNumber ? `E-Way Bill No.: *${invoice.ewayBillNumber}*` : '',
        invoice.vehicleNumber ? `Vehicle No.: *${invoice.vehicleNumber}*` : '',
        `Invoice Value (Incl. GST): *${formatINR(invoice.grandTotal)}*`,
        invoice.grandTotal > 50000
          ? `Note: E-Way Bill applies as invoice value exceeds ₹50,000.`
          : '',
        '',
        `We are attaching the tax invoice PDF (Recipient & Transporter copies) shortly.`,
        `Regards,`,
        `${firm}${profile.gstin ? ` | GSTIN: ${profile.gstin}` : ''}`,
      ]
        .filter(Boolean)
        .join('\n');

    case 'receipt':
      return [
        `Dear ${invoice.customerName},`,
        '',
        `Thank you! We confirm receipt of payment against GST Invoice *${invoice.invoiceNumber}* (${invoice.invoiceDate}).`,
        `Invoice Total: ${formatINR(invoice.grandTotal)}`,
        `Amount Received: *${formatINR(invoice.amountPaid)}*`,
        `Balance Due: *${formatINR(balanceDue)}*`,
        '',
        `Warm regards,`,
        `${profile.legalName}`,
      ].join('\n');

    case 'standard':
    default:
      return [
        `Namaste ${invoice.customerName},`,
        '',
        `Please find your GST Tax Invoice summary from *${firm}*${profile.gstin ? ` (GSTIN: ${profile.gstin})` : ''}:`,
        `• Invoice No.: *${invoice.invoiceNumber}*`,
        `• Date: ${invoice.invoiceDate} | Due: ${invoice.dueDate}`,
        invoice.poNumber
          ? `• PO No.: ${invoice.poNumber}${invoice.poDate ? ` (${invoice.poDate})` : ''}`
          : '',
        invoice.ewayBillNumber ? `• E-Way Bill No.: ${invoice.ewayBillNumber}` : '',
        invoice.vehicleNumber ? `• Vehicle No.: ${invoice.vehicleNumber}` : '',
        `• Items Taxable: ${formatINR(invoice.subtotal)}`,
        (invoice.freightCharges || 0) > 0
          ? `• Freight Charges (${invoice.freightGstRate ?? 18}% GST): ${formatINR(invoice.freightCharges)}`
          : '',
        `• Total GST: ${formatINR(totalTax)}`,
        `• Grand Total: *${formatINR(invoice.grandTotal)}*`,
        balanceDue > 0 ? `• Balance Due: *${formatINR(balanceDue)}*` : `• Status: *Paid in Full*`,
        bankSummary && balanceDue > 0 ? `\nPayment Info:\n${bankSummary}` : '',
        '',
        `Kindly find the invoice PDF attached in this chat. Thank you for your business!`,
      ]
        .filter(Boolean)
        .join('\n');
  }
}

export const WhatsAppShareModal: React.FC<WhatsAppShareModalProps> = ({
  invoice,
  profile,
  customer,
  initialTemplate,
  onClose,
  onDownloadSinglePdf,
  onDownloadQuadPdf,
}) => {
  const defaultTemplate: TemplateKey =
    initialTemplate ??
    (invoice.status === 'Paid'
      ? 'receipt'
      : invoice.status === 'Overdue' || invoice.status === 'Partial'
        ? 'reminder'
        : 'standard');

  const [template, setTemplate] = useState<TemplateKey>(defaultTemplate);
  const [phoneInput, setPhoneInput] = useState(customer?.phone ?? '');
  const [message, setMessage] = useState(() =>
    buildTemplateMessage(defaultTemplate, invoice, profile),
  );
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState<'single' | 'quad' | null>(null);

  const normalizedPhone = useMemo(() => normalizeWhatsAppPhone(phoneInput), [phoneInput]);

  const whatsappWebUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (normalizedPhone) {
      params.set('phone', normalizedPhone);
    }
    params.set('text', message);
    return `https://web.whatsapp.com/send?${params.toString()}`;
  }, [normalizedPhone, message]);

  const selectTemplate = (key: TemplateKey) => {
    setTemplate(key);
    setMessage(buildTemplateMessage(key, invoice, profile));
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(message);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = async (mode: 'single' | 'quad') => {
    setDownloading(mode);
    try {
      if (mode === 'single') {
        await onDownloadSinglePdf(invoice);
      } else {
        await onDownloadQuadPdf(invoice);
      }
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <MessageCircle className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Share via WhatsApp Web · {invoice.invoiceNumber}
              </h2>
              <p className="text-xs text-slate-500">
                Choose a prefilled GST message template and download the PDF to attach in chat.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block font-medium text-slate-700">
                Customer WhatsApp Number
              </label>
              <input
                type="text"
                placeholder="+91 Mobile number"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                {normalizedPhone
                  ? `Will open chat with +${normalizedPhone}`
                  : 'Leave blank to pick recipient inside WhatsApp Web'}
              </p>
            </div>

            <div>
              <label className="block font-medium text-slate-700">Message Template</label>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                {TEMPLATE_LABELS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => selectTemplate(item.key)}
                    className={`rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap ${
                      template === item.key
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-medium text-slate-700">Prefilled Message Preview</label>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> Copy Message
                  </>
                )}
              </button>
            </div>
            <textarea
              rows={8}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="text-[11px] text-slate-600">
              Download the invoice PDF first so you can attach it inside the WhatsApp Web chat.
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={downloading !== null}
                onClick={() => handleDownload('single')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 text-blue-700" />
                {downloading === 'single' ? 'Generating...' : 'A4 Invoice PDF'}
              </button>
              <button
                type="button"
                disabled={downloading !== null}
                onClick={() => handleDownload('quad')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
              >
                <FileStack className="h-3.5 w-3.5 text-blue-700" />
                {downloading === 'quad' ? 'Generating...' : '4-Copy A4 PDF'}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
            <a
              href={whatsappWebUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-5 py-2 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Open in WhatsApp Web
              <ExternalLink className="h-3 w-3 opacity-80" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
