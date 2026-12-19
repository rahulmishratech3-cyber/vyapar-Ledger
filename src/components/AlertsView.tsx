import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Mail,
  MessageCircle,
  Package,
  Plus,
} from 'lucide-react';
import {
  formatINR,
  round2,
  type BusinessProfile,
  type Customer,
  type InventoryItem,
  type Invoice,
} from '../types/ledger';
import {
  buildPaymentReminderMessage,
  computeLowStockAlerts,
  computePaymentReminders,
} from '../utils/alerts';
import { downloadExcelCsv } from '../utils/gstExports';

interface AlertsViewProps {
  items: InventoryItem[];
  invoices: Invoice[];
  customers: Customer[];
  profile: BusinessProfile;
  initialTab?: 'payments' | 'stock';
  onOpenWhatsAppReminder: (invoice: Invoice) => void;
  onQuickRestock: (itemId: string, qty: number, note: string) => Promise<void>;
  onOpenNewPurchase: () => void;
  onOpenInvoices: () => void;
  onNotify: (message: string) => void;
}

export const AlertsView: React.FC<AlertsViewProps> = ({
  items,
  invoices,
  customers,
  profile,
  initialTab = 'payments',
  onOpenWhatsAppReminder,
  onQuickRestock,
  onOpenNewPurchase,
  onOpenInvoices,
  onNotify,
}) => {
  const [tab, setTab] = useState<'payments' | 'stock'>(initialTab);
  const [reminderFilter, setReminderFilter] = useState<'all' | 'overdue' | 'due-soon' | 'upcoming'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [restockingId, setRestockingId] = useState<string | null>(null);

  const lowStockAlerts = useMemo(() => computeLowStockAlerts(items), [items]);
  const reminders = useMemo(
    () => computePaymentReminders(invoices, customers),
    [invoices, customers],
  );

  const overdueReminders = useMemo(
    () => reminders.filter((r) => r.bucket === 'overdue'),
    [reminders],
  );
  const dueSoonReminders = useMemo(
    () => reminders.filter((r) => r.bucket === 'due-soon'),
    [reminders],
  );
  const visibleReminders = useMemo(
    () =>
      reminderFilter === 'all' ? reminders : reminders.filter((r) => r.bucket === reminderFilter),
    [reminders, reminderFilter],
  );

  const totalPendingAmount = useMemo(
    () => round2(reminders.reduce((s, r) => s + r.balanceDue, 0)),
    [reminders],
  );
  const totalOverdueAmount = useMemo(
    () => round2(overdueReminders.reduce((s, r) => s + r.balanceDue, 0)),
    [overdueReminders],
  );
  const outOfStockCount = useMemo(
    () => lowStockAlerts.filter((a) => a.severity === 'out').length,
    [lowStockAlerts],
  );
  const totalRestockEstimate = useMemo(
    () => round2(lowStockAlerts.reduce((s, a) => s + a.estimatedRestockCost, 0)),
    [lowStockAlerts],
  );

  const handleCopyReminder = async (reminder: (typeof reminders)[number]) => {
    const text = buildPaymentReminderMessage(reminder, profile);
    await navigator.clipboard.writeText(text);
    setCopiedId(reminder.invoice.id);
    onNotify(`Copied payment reminder for ${reminder.invoice.invoiceNumber}.`);
    setTimeout(() => setCopiedId((curr) => (curr === reminder.invoice.id ? null : curr)), 1800);
  };

  const handleExportReminders = () => {
    downloadExcelCsv('payment-reminders.csv', [
      ['Invoice #', 'Invoice Date', 'Due Date', 'Status', 'Customer', 'Phone', 'Email', 'Invoice Total', 'Paid', 'Balance Due'],
      ...visibleReminders.map((r) => [
        r.invoice.invoiceNumber,
        r.invoice.invoiceDate,
        r.invoice.dueDate,
        r.dueLabel,
        r.invoice.customerName,
        r.customer?.phone || '',
        r.customer?.email || '',
        r.invoice.grandTotal,
        r.invoice.amountPaid,
        r.balanceDue,
      ]),
    ]);
    onNotify('Exported payment-reminders.csv');
  };

  const handleExportLowStock = () => {
    downloadExcelCsv('low-stock-reorder-list.csv', [
      ['SKU', 'Item Name', 'Category', 'Severity', 'Current Stock', 'Unit', 'Reorder Level', 'Suggested Order Qty', 'Purchase Rate', 'Estimated Cost'],
      ...lowStockAlerts.map((a) => [
        a.item.sku,
        a.item.name,
        a.item.category,
        a.severity === 'out' ? 'Out of Stock' : 'Low Stock',
        a.item.stockQty,
        a.item.unit,
        a.item.reorderLevel,
        a.suggestedReorderQty,
        a.item.purchasePrice,
        a.estimatedRestockCost,
      ]),
    ]);
    onNotify('Exported low-stock-reorder-list.csv');
  };

  const handleRestock = async (alert: (typeof lowStockAlerts)[number]) => {
    setRestockingId(alert.item.id);
    try {
      await onQuickRestock(
        alert.item.id,
        alert.suggestedReorderQty,
        `Auto-suggested reorder restock (+${alert.suggestedReorderQty} ${alert.item.unit})`,
      );
    } finally {
      setRestockingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Overdue Payments</div>
          <div
            className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
              overdueReminders.length > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {formatINR(totalOverdueAmount)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {overdueReminders.length} overdue invoice{overdueReminders.length === 1 ? '' : 's'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Due Within 7 Days</div>
          <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-amber-700">
            {dueSoonReminders.length}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Total unpaid: {formatINR(totalPendingAmount)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Low / Out of Stock SKUs</div>
          <div
            className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
              lowStockAlerts.length > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {lowStockAlerts.length}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {outOfStockCount} out of stock
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Est. Reorder Cost</div>
          <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900">
            {formatINR(totalRestockEstimate)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            To bring SKUs to 2× reorder level
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setTab('payments')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'payments'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Payment Reminders ({reminders.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('stock')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'stock'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Low Stock Alerts ({lowStockAlerts.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tab === 'payments' ? (
              <>
                <button
                  type="button"
                  onClick={handleExportReminders}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5 text-blue-700" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={onOpenInvoices}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                >
                  Record Payments
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleExportLowStock}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5 text-blue-700" />
                  Export Reorder CSV
                </button>
                <button
                  type="button"
                  onClick={onOpenNewPurchase}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Purchase Bill
                </button>
              </>
            )}
          </div>
        </div>

        {tab === 'payments' ? (
          <>
            <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50/70 px-5 py-2">
              {[
                { id: 'all', label: `All (${reminders.length})` },
                { id: 'overdue', label: `Overdue (${overdueReminders.length})` },
                { id: 'due-soon', label: `Due Soon (${dueSoonReminders.length})` },
                {
                  id: 'upcoming',
                  label: `Upcoming (${reminders.length - overdueReminders.length - dueSoonReminders.length})`,
                },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setReminderFilter(f.id as typeof reminderFilter)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    reminderFilter === f.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {visibleReminders.length === 0 ? (
              <div className="py-14 text-center">
                <div className="text-sm font-medium text-slate-900">No payment reminders here</div>
                <p className="mt-1 text-xs text-slate-500">
                  All matching invoices are paid or no unpaid invoices fall in this window.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-5 py-2.5 font-semibold">Invoice #</th>
                      <th className="px-4 py-2.5 font-semibold">Customer &amp; Contact</th>
                      <th className="px-4 py-2.5 font-semibold">Due Date</th>
                      <th className="px-4 py-2.5 font-semibold">Reminder Status</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Balance Due</th>
                      <th className="px-5 py-2.5 font-semibold text-right">Send Reminder</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {visibleReminders.map((r) => {
                      const mailSubject = encodeURIComponent(
                        `Payment Reminder: GST Invoice ${r.invoice.invoiceNumber} (${r.dueLabel})`,
                      );
                      const mailBody = encodeURIComponent(buildPaymentReminderMessage(r, profile));
                      return (
                        <tr key={r.invoice.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 font-mono font-semibold text-slate-900">
                            {r.invoice.invoiceNumber}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900">
                              {r.invoice.customerName}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {[r.customer?.phone, r.customer?.email].filter(Boolean).join(' · ') ||
                                'No contact saved'}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-slate-600">
                            {r.invoice.dueDate}
                          </td>
                          <td
                            className={`px-4 py-3 font-medium ${
                              r.bucket === 'overdue'
                                ? 'text-red-700'
                                : r.bucket === 'due-soon'
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {r.dueLabel}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatINR(r.balanceDue)}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenWhatsAppReminder(r.invoice)}
                                className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
                              >
                                <MessageCircle className="h-3 w-3" />
                                WhatsApp
                              </button>
                              {r.customer?.email && (
                                <a
                                  href={`mailto:${r.customer.email}?subject=${mailSubject}&body=${mailBody}`}
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                                >
                                  <Mail className="h-3 w-3" />
                                  Email
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleCopyReminder(r)}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                              >
                                {copiedId === r.invoice.id ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-700" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    Copy
                                  </>
                                )}
                              </button>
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
        ) : lowStockAlerts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <Package className="h-8 w-8 text-emerald-300" />
            <div className="mt-2 text-sm font-medium text-slate-900">All SKUs are well stocked</div>
            <p className="mt-1 text-xs text-slate-500">
              No physical inventory items are currently at or below their reorder level.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-5 py-2.5 font-semibold">SKU</th>
                  <th className="px-4 py-2.5 font-semibold">Item Name</th>
                  <th className="px-4 py-2.5 font-semibold">Alert</th>
                  <th className="px-4 py-2.5 font-semibold text-right">On Hand</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Reorder Level</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Suggested Order</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Est. Cost</th>
                  <th className="px-5 py-2.5 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {lowStockAlerts.map((a) => (
                  <tr key={a.item.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono font-medium text-slate-700">{a.item.sku}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{a.item.name}</div>
                      <div className="text-[11px] text-slate-500">{a.item.category}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          a.severity === 'out' ? 'text-red-700' : 'text-amber-700'
                        }`}
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {a.severity === 'out' ? 'Out of Stock' : 'Low Stock'}
                      </span>
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                        a.severity === 'out' ? 'text-red-700' : 'text-amber-700'
                      }`}
                    >
                      {a.item.stockQty} {a.item.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                      {a.item.reorderLevel} {a.item.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                      +{a.suggestedReorderQty} {a.item.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {formatINR(a.estimatedRestockCost)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        disabled={restockingId === a.item.id}
                        onClick={() => void handleRestock(a)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50 whitespace-nowrap"
                      >
                        {restockingId === a.item.id
                          ? 'Restocking...'
                          : `Restock +${a.suggestedReorderQty}`}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
