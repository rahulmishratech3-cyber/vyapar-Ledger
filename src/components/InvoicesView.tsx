import React, { useMemo, useState } from 'react';
import {
  Bell,
  CreditCard,
  Download,
  Eye,
  FileSpreadsheet,
  FileStack,
  FileText,
  Landmark,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Truck,
  X,
} from 'lucide-react';
import { StatusText } from './StatusText';
import {
  formatINR,
  round2,
  type Customer,
  type Invoice,
  type PaymentMode,
  type PaymentRecord,
} from '../types/ledger';

interface InvoicesViewProps {
  invoices: Invoice[];
  payments: PaymentRecord[];
  customers: Customer[];
  onNewInvoice: () => void;
  onEditInvoice: (invoice: Invoice) => void;
  onPreviewInvoice: (invoice: Invoice) => void;
  onOpenEwayBill: (invoice: Invoice) => void;
  onOpenWhatsApp: (invoice: Invoice) => void;
  onSendReminder?: (invoice: Invoice) => void;
  onDownloadSinglePdf: (invoice: Invoice) => Promise<void>;
  onDownloadQuadPdf: (invoice: Invoice) => Promise<void>;
  onOpenBankBranding?: () => void;
  onOpenImport?: (target: 'invoices' | 'payments') => void;
  onRecordPayment: (input: {
    invoiceId: string;
    paymentDate: string;
    amount: number;
    mode: PaymentMode;
    referenceNumber: string;
    notes: string;
  }) => Promise<void>;
}

const STATUS_TABS = ['All', 'Draft', 'Sent', 'Partial', 'Paid', 'Overdue'] as const;

export const InvoicesView: React.FC<InvoicesViewProps> = ({
  invoices,
  payments,
  onNewInvoice,
  onEditInvoice,
  onPreviewInvoice,
  onOpenEwayBill,
  onOpenWhatsApp,
  onSendReminder,
  onDownloadSinglePdf,
  onDownloadQuadPdf,
  onOpenBankBranding,
  onOpenImport,
  onRecordPayment,
}) => {
  const [tab, setTab] = useState<'invoices' | 'payments'>('invoices');
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_TABS)[number]>('All');
  const [search, setSearch] = useState('');
  const [payingInvoice, setPayingInvoice] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payMode, setPayMode] = useState<PaymentMode>('UPI');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'All' && inv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.customerGstin.toLowerCase().includes(q) ||
        (inv.poNumber || '').toLowerCase().includes(q) ||
        (inv.ewayBillNumber || '').toLowerCase().includes(q) ||
        (inv.vehicleNumber || '').toLowerCase().includes(q)
      );
    });
  }, [invoices, statusFilter, search]);

  const summary = useMemo(() => {
    const billed = round2(invoices.reduce((s, i) => s + i.grandTotal, 0));
    const collected = round2(invoices.reduce((s, i) => s + i.amountPaid, 0));
    const overdue = round2(
      invoices
        .filter((i) => i.status === 'Overdue')
        .reduce((s, i) => s + Math.max(0, i.grandTotal - i.amountPaid), 0),
    );
    return { billed, collected, outstanding: round2(billed - collected), overdue };
  }, [invoices]);

  const openPaymentModal = (inv: Invoice) => {
    const remaining = round2(Math.max(0, inv.grandTotal - inv.amountPaid));
    setPayingInvoice(inv);
    setPayAmount(String(remaining));
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayMode('UPI');
    setPayRef('');
    setPayNotes(`Payment for ${inv.invoiceNumber}`);
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingInvoice) return;
    setSubmittingPay(true);
    try {
      await onRecordPayment({
        invoiceId: payingInvoice.id,
        paymentDate: payDate,
        amount: Number(payAmount),
        mode: payMode,
        referenceNumber: payRef,
        notes: payNotes,
      });
      setPayingInvoice(null);
    } finally {
      setSubmittingPay(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Total Billed (Incl. GST)</div>
          <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900">
            {formatINR(summary.billed)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Payments Collected</div>
          <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-emerald-700">
            {formatINR(summary.collected)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Total Receivables</div>
          <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900">
            {formatINR(summary.outstanding)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Overdue Receivables</div>
          <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-red-700">
            {formatINR(summary.overdue)}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setTab('invoices')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'invoices'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                GST Invoices ({invoices.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('payments')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'payments'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Payments Received ({payments.length})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {tab === 'invoices' && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search invoice # or customer..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-60 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                />
              </div>
            )}
            {onOpenImport && (
              <button
                type="button"
                onClick={() => onOpenImport(tab === 'payments' ? 'payments' : 'invoices')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                Import Excel
              </button>
            )}
            {onOpenBankBranding && (
              <button
                type="button"
                onClick={onOpenBankBranding}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Landmark className="h-3.5 w-3.5 text-slate-600" />
                Bank &amp; Logo
              </button>
            )}
            <button
              type="button"
              onClick={onNewInvoice}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              New GST Invoice
            </button>
          </div>
        </div>

        {tab === 'invoices' ? (
          <>
            <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50/70 px-5 py-2">
              {STATUS_TABS.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            {filteredInvoices.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-center">
                <FileText className="h-8 w-8 text-slate-300" />
                <div className="mt-2 text-sm font-medium text-slate-900">No invoices match</div>
                <p className="mt-1 text-xs text-slate-500">
                  Create a new GST tax invoice or clear your active filter.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-5 py-2.5 font-semibold">Invoice #</th>
                      <th className="px-4 py-2.5 font-semibold">Customer &amp; GSTIN</th>
                      <th className="px-4 py-2.5 font-semibold">Date / Due</th>
                      <th className="px-4 py-2.5 font-semibold">Supply</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Tax (GST)</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Total</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Balance</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-5 py-2.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredInvoices.map((inv) => {
                      const balance = round2(Math.max(0, inv.grandTotal - inv.amountPaid));
                      const totalTax = round2(inv.cgstTotal + inv.sgstTotal + inv.igstTotal);
                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/80">
                          <td className="px-5 py-3 font-mono font-semibold text-slate-900">
                            <div>{inv.invoiceNumber}</div>
                            {(inv.poNumber || inv.vehicleNumber) && (
                              <div className="mt-0.5 text-[10px] font-normal text-slate-500">
                                {[inv.poNumber ? `PO ${inv.poNumber}` : '', inv.vehicleNumber]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900">{inv.customerName}</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {inv.customerGstin || 'Unregistered'}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-600 tabular-nums">
                            <div>{inv.invoiceDate}</div>
                            <div className="text-slate-400">Due {inv.dueDate}</div>
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            <div>{inv.placeOfSupplyName}</div>
                            <div className="text-[11px] text-slate-400">
                              {inv.taxMode === 'INTRA_STATE' ? 'CGST+SGST' : 'IGST'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                            {formatINR(totalTax)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatINR(inv.grandTotal)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                            {formatINR(balance)}
                          </td>
                          <td className="px-4 py-3">
                            <StatusText status={inv.status} />
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onPreviewInvoice(inv)}
                                title="View & Print GST Invoice"
                                className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onDownloadSinglePdf(inv)}
                                title="Download A4 Invoice PDF"
                                className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onDownloadQuadPdf(inv)}
                                title="Download 4-Copy A4 PDF (Original, Duplicate, Triplicate, Extra)"
                                className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                              >
                                <FileStack className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenWhatsApp(inv)}
                                title="Share via WhatsApp Web"
                                className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onEditInvoice(inv)}
                                title="Edit Invoice"
                                className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              {inv.grandTotal > 50000 && (
                                <button
                                  type="button"
                                  onClick={() => onOpenEwayBill(inv)}
                                  title="Generate E-Way Bill (Required > ₹50,000)"
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                                >
                                  <Truck className="h-3 w-3 text-blue-700" />
                                  E-Way Bill
                                </button>
                              )}
                              {balance > 0 && onSendReminder && inv.status !== 'Draft' && (
                                <button
                                  type="button"
                                  onClick={() => onSendReminder(inv)}
                                  title="Send Payment Reminder"
                                  className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100 whitespace-nowrap"
                                >
                                  <Bell className="h-3 w-3" />
                                  Remind
                                </button>
                              )}
                              {balance > 0 && (
                                <button
                                  type="button"
                                  onClick={() => openPaymentModal(inv)}
                                  title="Record Payment"
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                                >
                                  <CreditCard className="h-3 w-3" />
                                  Pay
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : payments.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <CreditCard className="h-8 w-8 text-slate-300" />
            <div className="mt-2 text-sm font-medium text-slate-900">No payments recorded yet</div>
            <p className="mt-1 text-xs text-slate-500">
              Record customer collections from the GST Invoices tab to track receipts.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-5 py-2.5 font-semibold">Date</th>
                  <th className="px-4 py-2.5 font-semibold">Invoice #</th>
                  <th className="px-4 py-2.5 font-semibold">Customer</th>
                  <th className="px-4 py-2.5 font-semibold">Mode</th>
                  <th className="px-4 py-2.5 font-semibold">UTR / Reference</th>
                  <th className="px-5 py-2.5 font-semibold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3 font-mono tabular-nums text-slate-600">
                      {p.paymentDate}
                    </td>
                    <td className="px-4 py-3 font-mono font-medium text-slate-900">
                      {p.invoiceNumber}
                    </td>
                    <td className="px-4 py-3 text-slate-800">{p.customerName}</td>
                    <td className="px-4 py-3 text-slate-600">{p.mode}</td>
                    <td className="px-4 py-3 font-mono text-slate-500">
                      {p.referenceNumber || '—'}
                    </td>
                    <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-emerald-700">
                      {formatINR(p.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {payingInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Record Payment · {payingInvoice.invoiceNumber}
              </h3>
              <button
                type="button"
                onClick={() => setPayingInvoice(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={submitPayment} className="space-y-4 p-5 text-xs">
              <div className="rounded-lg bg-slate-50 p-3 text-slate-700">
                Customer: <strong>{payingInvoice.customerName}</strong> · Balance Due:{' '}
                <strong className="font-mono tabular-nums">
                  {formatINR(round2(payingInvoice.grandTotal - payingInvoice.amountPaid))}
                </strong>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700">Amount (₹)</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    max={round2(payingInvoice.grandTotal - payingInvoice.amountPaid)}
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    required
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Payment Date</label>
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    required
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700">Payment Mode</label>
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value as PaymentMode)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="UPI">UPI</option>
                    <option value="NEFT">NEFT</option>
                    <option value="RTGS">RTGS</option>
                    <option value="Card">Card</option>
                    <option value="Cash">Cash</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700">UTR / Ref #</label>
                  <input
                    type="text"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700">Notes</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingInvoice(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPay}
                  className="rounded-lg bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800"
                >
                  {submittingPay ? 'Recording...' : 'Save Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
