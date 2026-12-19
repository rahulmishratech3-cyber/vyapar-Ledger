import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, ClipboardList, FileSpreadsheet, Pencil, Plus, Search, Truck } from 'lucide-react';
import { StatusText } from './StatusText';
import {
  formatINR,
  round2,
  type DispatchRecord,
  type OrderStatus,
  type SalesOrder,
} from '../types/ledger';

interface OrdersViewProps {
  orders: SalesOrder[];
  dispatches?: DispatchRecord[];
  onNewOrder: () => void;
  onEditOrder: (order: SalesOrder) => void;
  onUpdateStatus: (orderId: string, status: OrderStatus) => Promise<void>;
  onConvertToInvoice: (orderId: string) => Promise<void>;
  onRecordDispatch?: (order: SalesOrder) => void;
  onOpenImport?: () => void;
}

const ORDER_TABS: ReadonlyArray<'All' | OrderStatus> = [
  'All',
  'Draft',
  'Confirmed',
  'Packed',
  'Dispatched',
  'Invoiced',
  'Cancelled',
];

export const OrdersView: React.FC<OrdersViewProps> = ({
  orders,
  dispatches = [],
  onNewOrder,
  onEditOrder,
  onUpdateStatus,
  onConvertToInvoice,
  onRecordDispatch,
  onOpenImport,
}) => {
  const [filter, setFilter] = useState<'All' | OrderStatus>('All');
  const [search, setSearch] = useState('');
  const [convertingId, setConvertingId] = useState<string | null>(null);

  const fulfillmentByOrder = useMemo(() => {
    const map = new Map<string, { ordered: number; dispatched: number; pending: number }>();
    for (const ord of orders) {
      let ordered = 0;
      let dispatched = 0;
      let pending = 0;
      for (const oi of ord.items ?? []) {
        const lineDisp = round2(
          dispatches
            .filter(
              (d) =>
                d.orderId === ord.id &&
                (d.orderItemId ? d.orderItemId === oi.id : d.itemId === oi.itemId),
            )
            .reduce((sum, d) => sum + d.dispatchedQty, 0),
        );
        ordered = round2(ordered + oi.qty);
        dispatched = round2(dispatched + lineDisp);
        pending = round2(pending + Math.max(0, oi.qty - lineDisp));
      }
      map.set(ord.id, { ordered, dispatched, pending });
    }
    return map;
  }, [orders, dispatches]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter !== 'All' && o.status !== filter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q)
      );
    });
  }, [orders, filter, search]);

  const handleConvert = async (id: string) => {
    setConvertingId(id);
    try {
      await onConvertToInvoice(id);
    } finally {
      setConvertingId(null);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Sales Orders Pipeline</h2>
          <p className="text-xs text-slate-500">
            Track order fulfillment and convert confirmed orders into GST Tax Invoices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search order # or customer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-60 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />
          </div>
          {onOpenImport && (
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              Import Excel
            </button>
          )}
          <button
            type="button"
            onClick={onNewOrder}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            New Sales Order
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50/70 px-5 py-2">
        {ORDER_TABS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setFilter(t)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              filter === t
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-14 text-center">
          <ClipboardList className="h-8 w-8 text-slate-300" />
          <div className="mt-2 text-sm font-medium text-slate-900">No sales orders found</div>
          <p className="mt-1 text-xs text-slate-500">
            Create a sales order to reserve items and convert to an invoice.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-5 py-2.5 font-semibold">Order #</th>
                <th className="px-4 py-2.5 font-semibold">Customer</th>
                <th className="px-4 py-2.5 font-semibold">Order / Dispatch</th>
                <th className="px-4 py-2.5 font-semibold text-right">Items</th>
                <th className="px-4 py-2.5 font-semibold text-right">Dispatched / Pending</th>
                <th className="px-4 py-2.5 font-semibold text-right">Order Value</th>
                <th className="px-4 py-2.5 font-semibold">Stage</th>
                <th className="px-5 py-2.5 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((ord) => {
                const qtyStats = fulfillmentByOrder.get(ord.id) ?? {
                  ordered: 0,
                  dispatched: 0,
                  pending: 0,
                };
                return (
                  <tr key={ord.id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3 font-mono font-semibold text-slate-900">
                      {ord.orderNumber}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{ord.customerName}</td>
                    <td className="px-4 py-3 font-mono text-[11px] tabular-nums text-slate-600">
                      <div>{ord.orderDate}</div>
                      <div className="text-slate-400">ETA {ord.expectedDate || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {ord.items?.length ?? 0} lines
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {ord.status === 'Cancelled' ? (
                        <span className="text-[11px] text-slate-400">Cancelled</span>
                      ) : (
                        <div>
                          <div className="text-[11px] text-slate-700">
                            {qtyStats.dispatched} / {qtyStats.ordered} shipped
                          </div>
                          <div
                            className={`text-[11px] font-semibold ${
                              qtyStats.pending > 0 ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {qtyStats.pending > 0 ? `${qtyStats.pending} pending` : 'Fulfilled'}
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {formatINR(ord.grandTotal)}
                    </td>
                    <td className="px-4 py-3">
                      {ord.status === 'Invoiced' ? (
                        <StatusText status="Invoiced" />
                      ) : (
                        <select
                          value={ord.status}
                          onChange={(e) => onUpdateStatus(ord.id, e.target.value as OrderStatus)}
                          className="rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800"
                        >
                          <option value="Draft">Draft</option>
                          <option value="Confirmed">Confirmed</option>
                          <option value="Packed">Packed</option>
                          <option value="Dispatched">Dispatched</option>
                          <option value="Cancelled">Cancelled</option>
                        </select>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEditOrder(ord)}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          title="Edit Order"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {onRecordDispatch && ord.status !== 'Cancelled' && qtyStats.pending > 0 && (
                          <button
                            type="button"
                            onClick={() => onRecordDispatch(ord)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 whitespace-nowrap"
                          >
                            <Truck className="h-3 w-3" />
                            Dispatch
                          </button>
                        )}
                        {!ord.convertedInvoiceId && ord.status !== 'Cancelled' && (
                          <button
                            type="button"
                            onClick={() => handleConvert(ord.id)}
                            disabled={convertingId === ord.id}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50 whitespace-nowrap"
                          >
                            <ArrowRightLeft className="h-3 w-3" />
                            {convertingId === ord.id ? 'Converting...' : 'Convert to Invoice'}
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
    </div>
  );
};
