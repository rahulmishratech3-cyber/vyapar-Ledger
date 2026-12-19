import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowUpRight, Bell, Eye, MessageCircle } from 'lucide-react';
import { StatusText } from './StatusText';
import {
  formatINR,
  round2,
  type Customer,
  type InventoryItem,
  type Invoice,
  type PaymentRecord,
  type SalesOrder,
} from '../types/ledger';
import { computeLowStockAlerts, computePaymentReminders } from '../utils/alerts';

interface DashboardViewProps {
  invoices: Invoice[];
  orders: SalesOrder[];
  items: InventoryItem[];
  payments: PaymentRecord[];
  customers?: Customer[];
  onPreviewInvoice: (invoice: Invoice) => void;
  onOpenWhatsAppReminder?: (invoice: Invoice) => void;
  onNavigate: (view: 'invoices' | 'orders' | 'inventory' | 'reports' | 'alerts') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  invoices,
  orders,
  items,
  payments,
  customers = [],
  onPreviewInvoice,
  onOpenWhatsAppReminder,
  onNavigate,
}) => {
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const totalSales = round2(invoices.reduce((s, i) => s + i.grandTotal, 0));
    const totalCollected = round2(invoices.reduce((s, i) => s + i.amountPaid, 0));
    const totalReceivable = round2(Math.max(0, totalSales - totalCollected));
    const cgst = round2(invoices.reduce((s, i) => s + i.cgstTotal, 0));
    const sgst = round2(invoices.reduce((s, i) => s + i.sgstTotal, 0));
    const igst = round2(invoices.reduce((s, i) => s + i.igstTotal, 0));
    const totalGst = round2(cgst + sgst + igst);
    const inventoryCost = round2(
      items
        .filter((i) => i.category !== 'Services')
        .reduce((s, i) => s + i.stockQty * i.purchasePrice, 0),
    );
    const openOrders = orders.filter(
      (o) => o.status !== 'Invoiced' && o.status !== 'Cancelled',
    ).length;

    return {
      totalSales,
      totalCollected,
      totalReceivable,
      cgst,
      sgst,
      igst,
      totalGst,
      inventoryCost,
      openOrders,
    };
  }, [invoices, items, orders]);

  const monthlySeries = useMemo(() => {
    const map = new Map<string, { month: string; label: string; billed: number; collected: number }>();

    for (const inv of invoices) {
      const m = inv.invoiceDate.slice(0, 7);
      const curr = map.get(m) ?? { month: m, label: m, billed: 0, collected: 0 };
      curr.billed = round2(curr.billed + inv.grandTotal);
      map.set(m, curr);
    }
    for (const p of payments) {
      const m = p.paymentDate.slice(0, 7);
      const curr = map.get(m) ?? { month: m, label: m, billed: 0, collected: 0 };
      curr.collected = round2(curr.collected + p.amount);
      map.set(m, curr);
    }

    const sorted = Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
    return sorted.slice(-6).map((row) => {
      const [y, m] = row.month.split('-');
      const dt = new Date(Number(y), Number(m) - 1, 1);
      return {
        ...row,
        label: dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
      };
    });
  }, [invoices, payments]);

  const maxMonthlyValue = useMemo(
    () =>
      Math.max(
        1000,
        ...monthlySeries.map((m) => Math.max(m.billed, m.collected)),
      ),
    [monthlySeries],
  );

  const lowStockAlerts = useMemo(() => computeLowStockAlerts(items), [items]);
  const lowStockItems = useMemo(() => lowStockAlerts.map((a) => a.item), [lowStockAlerts]);
  const paymentReminders = useMemo(
    () =>
      computePaymentReminders(invoices, customers).filter(
        (r) => r.bucket === 'overdue' || r.bucket === 'due-soon',
      ),
    [invoices, customers],
  );

  const topItems = useMemo(() => {
    const tally = new Map<string, { name: string; sku: string; qty: number; revenue: number }>();
    for (const inv of invoices) {
      for (const line of inv.items ?? []) {
        const curr = tally.get(line.itemId) ?? {
          name: line.itemName,
          sku: line.sku,
          qty: 0,
          revenue: 0,
        };
        curr.qty = round2(curr.qty + line.qty);
        curr.revenue = round2(curr.revenue + line.taxableValue);
        tally.set(line.itemId, curr);
      }
    }
    return Array.from(tally.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [invoices]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Gross Sales Revenue</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatINR(metrics.totalSales)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            Across {invoices.length} GST invoices
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Total GST Output Liability</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatINR(metrics.totalGst)}
          </div>
          <div className="mt-1.5 font-mono text-[11px] tabular-nums text-slate-500">
            CGST+SGST {formatINR(metrics.cgst + metrics.sgst)} · IGST {formatINR(metrics.igst)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Receivables Pending</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-amber-700">
            {formatINR(metrics.totalReceivable)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {metrics.openOrders} open sales orders in pipeline
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Inventory Asset Valuation</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatINR(metrics.inventoryCost)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {lowStockItems.length} SKUs at or below reorder level
          </div>
        </div>
      </div>

      {(lowStockAlerts.length > 0 || paymentReminders.length > 0) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {paymentReminders.length > 0 && (
            <div className="rounded-xl border border-red-200 bg-red-50/40 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-red-800">
                  <Bell className="h-3.5 w-3.5" />
                  Payment Reminders ({paymentReminders.length})
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('alerts')}
                  className="text-xs font-medium text-red-800 hover:underline"
                >
                  View all
                </button>
              </div>
              <ul className="mt-2.5 divide-y divide-red-200/70 text-xs">
                {paymentReminders.slice(0, 3).map((r) => (
                  <li key={r.invoice.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900">
                        {r.invoice.customerName} ·{' '}
                        <span className="font-mono">{r.invoice.invoiceNumber}</span>
                      </div>
                      <div className="text-[11px] text-red-700">
                        {r.dueLabel} · Due {r.invoice.dueDate}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-semibold tabular-nums text-slate-900">
                        {formatINR(r.balanceDue)}
                      </span>
                      {onOpenWhatsAppReminder && (
                        <button
                          type="button"
                          onClick={() => onOpenWhatsAppReminder(r.invoice)}
                          className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-white px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50"
                        >
                          <MessageCircle className="h-3 w-3" />
                          Remind
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {lowStockAlerts.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Low Stock Alerts ({lowStockAlerts.length})
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('alerts')}
                  className="text-xs font-medium text-amber-900 hover:underline"
                >
                  Open reorder list
                </button>
              </div>
              <ul className="mt-2.5 divide-y divide-amber-200/70 text-xs">
                {lowStockAlerts.slice(0, 3).map((a) => (
                  <li key={a.item.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900">{a.item.name}</div>
                      <div className="font-mono text-[11px] text-amber-800">
                        {a.item.sku} · Reorder at {a.item.reorderLevel} {a.item.unit}
                      </div>
                    </div>
                    <span
                      className={`font-mono font-semibold tabular-nums shrink-0 ${
                        a.severity === 'out' ? 'text-red-700' : 'text-amber-800'
                      }`}
                    >
                      {a.item.stockQty <= 0 ? 'Out of stock' : `${a.item.stockQty} ${a.item.unit} left`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Monthly Sales vs. Collections
              </h2>
              <p className="text-xs text-slate-500">
                Billed invoice value compared against realized customer payments
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-700 inline-block" />
                Billed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600 inline-block" />
                Collected
              </span>
            </div>
          </div>

          <div className="mt-5">
            {monthlySeries.length === 0 ? (
              <div className="flex h-56 items-center justify-center text-xs text-slate-400">
                No invoice activity recorded yet.
              </div>
            ) : (
              <div className="relative">
                <div className="flex h-56 items-end justify-between gap-4 border-b border-slate-200 px-2 pt-6">
                  {monthlySeries.map((m) => {
                    const billedH = Math.max(4, Math.round((m.billed / maxMonthlyValue) * 165));
                    const collH = Math.max(4, Math.round((m.collected / maxMonthlyValue) * 165));
                    const isHovered = hoveredMonth === m.month;
                    return (
                      <div
                        key={m.month}
                        onMouseEnter={() => setHoveredMonth(m.month)}
                        onMouseLeave={() => setHoveredMonth(null)}
                        className="relative flex flex-1 flex-col items-center gap-2"
                      >
                        {isHovered && (
                          <div className="absolute -top-6 z-10 whitespace-nowrap rounded-md border border-slate-200 bg-slate-900 px-2.5 py-1 text-[11px] font-mono text-white shadow-sm">
                            {m.label}: {formatINR(m.billed)} billed / {formatINR(m.collected)} paid
                          </div>
                        )}
                        <div className="flex items-end gap-1.5">
                          <div
                            style={{ height: `${billedH}px` }}
                            className="w-6 rounded-t-sm bg-blue-700 transition-opacity hover:opacity-90"
                          />
                          <div
                            style={{ height: `${collH}px` }}
                            className="w-6 rounded-t-sm bg-emerald-600 transition-opacity hover:opacity-90"
                          />
                        </div>
                        <span className="font-mono text-[11px] text-slate-500">{m.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">GST Output Tax Breakdown</h2>
            <p className="text-xs text-slate-500">Tax liability split by supply jurisdiction</p>

            <div className="mt-5 space-y-4">
              {[
                { label: 'CGST (Intra-State Central)', value: metrics.cgst, color: 'bg-blue-700' },
                { label: 'SGST (Intra-State State)', value: metrics.sgst, color: 'bg-indigo-500' },
                { label: 'IGST (Inter-State Integrated)', value: metrics.igst, color: 'bg-slate-800' },
              ].map((row) => {
                const pct =
                  metrics.totalGst > 0 ? Math.round((row.value / metrics.totalGst) * 100) : 0;
                return (
                  <div key={row.label}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-700 font-medium">{row.label}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatINR(row.value)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full ${row.color}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="mt-6 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Open GSTR-1 Tax Register
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Recent GST Invoices</h2>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              View all invoices
            </button>
          </div>
          {invoices.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              No GST invoices recorded yet. Click New Invoice to create your first bill.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-5 py-2.5 font-semibold">Invoice #</th>
                    <th className="px-4 py-2.5 font-semibold">Customer</th>
                    <th className="px-4 py-2.5 font-semibold">Date</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Amount</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-5 py-2.5 font-semibold text-right">Preview</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {invoices.slice(0, 5).map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-2.5 font-mono font-semibold text-slate-900">
                        {inv.invoiceNumber}
                      </td>
                      <td className="px-4 py-2.5 text-slate-800">{inv.customerName}</td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500">
                        {inv.invoiceDate}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatINR(inv.grandTotal)}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusText status={inv.status} />
                      </td>
                      <td className="px-5 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onPreviewInvoice(inv)}
                          className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Low Stock &amp; Top SKUs</h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              Manage Stock
            </button>
          </div>
          <div className="divide-y divide-slate-200">
            {lowStockItems.length > 0 && (
              <div className="p-4 bg-amber-50/40">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Reorder Alerts ({lowStockItems.length})
                </div>
                <ul className="mt-2.5 space-y-2 text-xs">
                  {lowStockItems.slice(0, 3).map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-2">
                      <span className="truncate text-slate-800">{item.name}</span>
                      <span className="font-mono font-semibold tabular-nums text-amber-800 shrink-0">
                        {item.stockQty} / {item.reorderLevel} {item.unit}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="p-4">
              <div className="text-xs font-semibold text-slate-700">Top Revenue SKUs</div>
              {topItems.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  No SKU sales recorded yet.
                </div>
              ) : (
                <ul className="mt-2.5 space-y-2 text-xs">
                  {topItems.map((item) => (
                    <li key={item.sku} className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-800">{item.name}</div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {item.sku} · {item.qty} sold
                        </div>
                      </div>
                      <span className="font-mono font-semibold tabular-nums text-slate-900 shrink-0">
                        {formatINR(item.revenue)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
