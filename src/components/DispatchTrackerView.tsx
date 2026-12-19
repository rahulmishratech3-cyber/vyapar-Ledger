import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  PackageCheck,
  Plus,
  Search,
  Trash2,
  Truck,
} from 'lucide-react';
import {
  round2,
  type Customer,
  type DispatchRecord,
  type SalesOrder,
} from '../types/ledger';

interface DispatchTrackerViewProps {
  customers: Customer[];
  orders: SalesOrder[];
  dispatches: DispatchRecord[];
  initialCustomerFilter?: string;
  onOpenRecordDispatch: (opts?: {
    customerId?: string;
    orderId?: string | null;
    orderItemId?: string | null;
  }) => void;
  onDeleteDispatch: (dispatchId: string) => Promise<void>;
  onOpenImport?: () => void;
}

type TrackerTab = 'customers' | 'pending_items' | 'challans';
type ItemStatusFilter = 'all' | 'pending' | 'partial' | 'fulfilled';

interface LineFulfillmentRow {
  key: string;
  customerId: string;
  customerName: string;
  orderId: string | null;
  orderNumber: string;
  orderDate: string;
  orderStatus: string;
  orderItemId: string | null;
  itemId: string;
  itemName: string;
  sku: string;
  unit: string;
  orderedQty: number;
  dispatchedQty: number;
  pendingQty: number;
  lastDispatchDate: string;
}

function exportCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => {
    const s = String(v);
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const DispatchTrackerView: React.FC<DispatchTrackerViewProps> = ({
  customers,
  orders,
  dispatches,
  initialCustomerFilter = '',
  onOpenRecordDispatch,
  onDeleteDispatch,
  onOpenImport,
}) => {
  const [activeTab, setActiveTab] = useState<TrackerTab>('customers');
  const [customerFilter, setCustomerFilter] = useState<string>(initialCustomerFilter);
  const [itemFilter, setItemFilter] = useState<ItemStatusFilter>('all');
  const [search, setSearch] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    setCustomerFilter(initialCustomerFilter);
  }, [initialCustomerFilter]);

  const fulfillmentRows = useMemo<LineFulfillmentRow[]>(() => {
    const rows: LineFulfillmentRow[] = [];

    for (const ord of orders) {
      if (ord.status === 'Cancelled') continue;
      for (const oi of ord.items ?? []) {
        const matchingDispatches = dispatches.filter(
          (d) =>
            d.orderId === ord.id &&
            (d.orderItemId ? d.orderItemId === oi.id : d.itemId === oi.itemId),
        );
        const dispatchedQty = round2(
          matchingDispatches.reduce((sum, d) => sum + d.dispatchedQty, 0),
        );
        const pendingQty = round2(Math.max(0, oi.qty - dispatchedQty));
        const lastDate = matchingDispatches[0]?.dispatchDate ?? '';
        rows.push({
          key: `order_${oi.id}`,
          customerId: ord.customerId,
          customerName: ord.customerName,
          orderId: ord.id,
          orderNumber: ord.orderNumber,
          orderDate: ord.orderDate,
          orderStatus: ord.status,
          orderItemId: oi.id,
          itemId: oi.itemId,
          itemName: oi.itemName,
          sku: oi.sku,
          unit: oi.unit,
          orderedQty: oi.qty,
          dispatchedQty,
          pendingQty,
          lastDispatchDate: lastDate,
        });
      }
    }

    // Include standalone / direct dispatches without a SalesOrder
    for (const d of dispatches) {
      if (d.orderId) continue;
      const ordered = round2(Math.max(d.orderedQty, d.dispatchedQty));
      const pending = round2(Math.max(0, ordered - d.dispatchedQty));
      rows.push({
        key: `direct_${d.id}`,
        customerId: d.customerId,
        customerName: d.customerName,
        orderId: null,
        orderNumber: d.dispatchNumber,
        orderDate: d.dispatchDate,
        orderStatus: pending > 0 ? 'Partial' : 'Dispatched',
        orderItemId: null,
        itemId: d.itemId,
        itemName: d.itemName,
        sku: d.sku,
        unit: d.unit,
        orderedQty: ordered,
        dispatchedQty: d.dispatchedQty,
        pendingQty: pending,
        lastDispatchDate: d.dispatchDate,
      });
    }

    return rows;
  }, [orders, dispatches]);

  const customerSummaries = useMemo(() => {
    return customers
      .map((cust) => {
        const lines = fulfillmentRows.filter((r) => r.customerId === cust.id);
        const custDispatches = dispatches.filter((d) => d.customerId === cust.id);
        const orderedQty = round2(lines.reduce((s, r) => s + r.orderedQty, 0));
        const dispatchedQty = round2(lines.reduce((s, r) => s + r.dispatchedQty, 0));
        const pendingQty = round2(lines.reduce((s, r) => s + r.pendingQty, 0));
        const pendingLines = lines.filter((r) => r.pendingQty > 0).length;
        const pct = orderedQty > 0 ? Math.min(100, Math.round((dispatchedQty / orderedQty) * 100)) : 100;
        const lastDispatchDate = custDispatches[0]?.dispatchDate ?? '—';

        return {
          customer: cust,
          orderedQty,
          dispatchedQty,
          pendingQty,
          pendingLines,
          lineCount: lines.length,
          pct,
          lastDispatchDate,
        };
      })
      .sort((a, b) => b.pendingQty - a.pendingQty || b.orderedQty - a.orderedQty);
  }, [customers, fulfillmentRows, dispatches]);

  const kpis = useMemo(() => {
    const totalOrdered = round2(fulfillmentRows.reduce((s, r) => s + r.orderedQty, 0));
    const totalDispatched = round2(fulfillmentRows.reduce((s, r) => s + r.dispatchedQty, 0));
    const totalPending = round2(fulfillmentRows.reduce((s, r) => s + r.pendingQty, 0));
    const customersWithPending = customerSummaries.filter((c) => c.pendingQty > 0).length;
    const pendingLineCount = fulfillmentRows.filter((r) => r.pendingQty > 0).length;
    return {
      totalOrdered,
      totalDispatched,
      totalPending,
      customersWithPending,
      pendingLineCount,
    };
  }, [fulfillmentRows, customerSummaries]);

  const filteredCustomerSummaries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customerSummaries.filter((c) => {
      if (customerFilter && c.customer.id !== customerFilter) return false;
      if (!q) return true;
      return (
        (c.customer.companyName || c.customer.name).toLowerCase().includes(q) ||
        c.customer.name.toLowerCase().includes(q) ||
        c.customer.stateName.toLowerCase().includes(q)
      );
    });
  }, [customerSummaries, customerFilter, search]);

  const filteredItemRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return fulfillmentRows.filter((r) => {
      if (customerFilter && r.customerId !== customerFilter) return false;
      if (itemFilter === 'pending' && r.pendingQty <= 0) return false;
      if (itemFilter === 'partial' && !(r.dispatchedQty > 0 && r.pendingQty > 0)) return false;
      if (itemFilter === 'fulfilled' && r.pendingQty > 0) return false;
      if (!q) return true;
      return (
        r.customerName.toLowerCase().includes(q) ||
        r.orderNumber.toLowerCase().includes(q) ||
        r.itemName.toLowerCase().includes(q) ||
        r.sku.toLowerCase().includes(q)
      );
    });
  }, [fulfillmentRows, customerFilter, itemFilter, search]);

  const filteredChallans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dispatches.filter((d) => {
      if (customerFilter && d.customerId !== customerFilter) return false;
      if (!q) return true;
      return (
        d.dispatchNumber.toLowerCase().includes(q) ||
        d.customerName.toLowerCase().includes(q) ||
        d.orderNumber.toLowerCase().includes(q) ||
        d.itemName.toLowerCase().includes(q) ||
        d.sku.toLowerCase().includes(q) ||
        d.transporterName.toLowerCase().includes(q) ||
        d.vehicleNumber.toLowerCase().includes(q)
      );
    });
  }, [dispatches, customerFilter, search]);

  const handleExport = () => {
    if (activeTab === 'customers') {
      exportCsv(
        'customer-dispatch-pending-summary.csv',
        ['Customer', 'State', 'Ordered Qty', 'Dispatched Qty', 'Pending Qty', 'Fulfillment %', 'Last Dispatch'],
        filteredCustomerSummaries.map((c) => [
          c.customer.companyName || c.customer.name,
          c.customer.stateName,
          c.orderedQty,
          c.dispatchedQty,
          c.pendingQty,
          `${c.pct}%`,
          c.lastDispatchDate,
        ]),
      );
    } else if (activeTab === 'pending_items') {
      exportCsv(
        'customer-pending-items-register.csv',
        ['Customer', 'Order / Ref #', 'Date', 'SKU', 'Product', 'Unit', 'Ordered Qty', 'Dispatched Qty', 'Pending Qty'],
        filteredItemRows.map((r) => [
          r.customerName,
          r.orderNumber,
          r.orderDate,
          r.sku,
          r.itemName,
          r.unit,
          r.orderedQty,
          r.dispatchedQty,
          r.pendingQty,
        ]),
      );
    } else {
      exportCsv(
        'customer-dispatch-challans.csv',
        ['Dispatch #', 'Date', 'Customer', 'Order #', 'SKU', 'Product', 'Dispatched Qty', 'Unit', 'Transporter', 'Vehicle #', 'LR #', 'Notes'],
        filteredChallans.map((d) => [
          d.dispatchNumber,
          d.dispatchDate,
          d.customerName,
          d.orderNumber || 'Direct',
          d.sku,
          d.itemName,
          d.dispatchedQty,
          d.unit,
          d.transporterName,
          d.vehicleNumber,
          d.lrNumber,
          d.notes,
        ]),
      );
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteDispatch(id);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Total Ordered Quantity</div>
          <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900">
            {kpis.totalOrdered}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Across {fulfillmentRows.length} order &amp; delivery lines
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Dispatched Quantity</div>
          <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-emerald-700">
            {kpis.totalDispatched}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Logged across {dispatches.length} dispatch entries
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Pending Quantity</div>
          <div
            className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
              kpis.totalPending > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {kpis.totalPending}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {kpis.pendingLineCount} pending product lines
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Customers With Pending Qty</div>
          <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-blue-700">
            {kpis.customersWithPending}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Out of {customers.length} total customers
          </div>
        </div>
      </div>

      {/* Main Register Card */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {[
              { id: 'customers', label: 'Customer Summary' },
              { id: 'pending_items', label: 'Pending & Order Items' },
              { id: 'challans', label: 'Dispatch History (Challans)' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as TrackerTab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={customerFilter}
              onChange={(e) => setCustomerFilter(e.target.value)}
              aria-label="Filter by customer"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-700 focus:outline-none"
            >
              <option value="">All Customers</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName || c.name}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search customer, order, SKU..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-52 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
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
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-blue-700" />
              Export CSV
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenRecordDispatch({
                  customerId: customerFilter || undefined,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Record Dispatch
            </button>
          </div>
        </div>

        {activeTab === 'pending_items' && (
          <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50/70 px-5 py-2">
            {(
              [
                { id: 'all', label: 'All Lines' },
                { id: 'pending', label: 'Pending Only' },
                { id: 'partial', label: 'Partially Dispatched' },
                { id: 'fulfilled', label: 'Fully Dispatched' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setItemFilter(f.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  itemFilter === f.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}

        {/* Tab 1: Customer Summary */}
        {activeTab === 'customers' && (
          <div className="overflow-x-auto">
            {filteredCustomerSummaries.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-center">
                <PackageCheck className="h-8 w-8 text-slate-300" />
                <div className="mt-2 text-sm font-medium text-slate-900">
                  No customer dispatch records match
                </div>
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-5 py-2.5 font-semibold">Customer</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Ordered Qty</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Dispatched Qty</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Pending Qty</th>
                    <th className="px-4 py-2.5 font-semibold">Fulfillment</th>
                    <th className="px-4 py-2.5 font-semibold">Last Dispatch</th>
                    <th className="px-5 py-2.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredCustomerSummaries.map((row) => (
                    <tr key={row.customer.id} className="hover:bg-slate-50/80">
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">
                          {row.customer.companyName || row.customer.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.customer.stateName} · {row.pendingLines} pending{' '}
                          {row.pendingLines === 1 ? 'item' : 'items'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                        {row.orderedQty}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-emerald-700">
                        {row.dispatchedQty}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                          row.pendingQty > 0 ? 'text-amber-700' : 'text-slate-500'
                        }`}
                      >
                        {row.pendingQty}
                      </td>
                      <td className="px-4 py-3 min-w-[140px]">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={`h-full rounded-full ${
                                row.pendingQty === 0 ? 'bg-emerald-600' : 'bg-blue-700'
                              }`}
                              style={{ width: `${row.pct}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px] tabular-nums text-slate-600 w-9 text-right">
                            {row.orderedQty > 0 ? `${row.pct}%` : '—'}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] tabular-nums text-slate-600">
                        {row.lastDispatchDate}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setCustomerFilter(row.customer.id);
                              setActiveTab('pending_items');
                              setItemFilter('all');
                            }}
                            className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            View Items
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenRecordDispatch({ customerId: row.customer.id })
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap"
                          >
                            <Truck className="h-3 w-3" />
                            Dispatch
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Tab 2: Pending & Order Items */}
        {activeTab === 'pending_items' && (
          <div className="overflow-x-auto">
            {filteredItemRows.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-center">
                <CheckCircle2 className="h-8 w-8 text-slate-300" />
                <div className="mt-2 text-sm font-medium text-slate-900">
                  No product lines match this filter
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Create a Sales Order or record a dispatch to track ordered vs pending quantities.
                </p>
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-5 py-2.5 font-semibold">Customer</th>
                    <th className="px-4 py-2.5 font-semibold">Order / Ref #</th>
                    <th className="px-4 py-2.5 font-semibold">Product &amp; SKU</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Ordered</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Dispatched</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Pending</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-5 py-2.5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredItemRows.map((row) => {
                    const statusLabel =
                      row.pendingQty === 0
                        ? 'Dispatched'
                        : row.dispatchedQty > 0
                          ? 'Partial'
                          : 'Pending';
                    const statusColor =
                      row.pendingQty === 0
                        ? 'text-emerald-700'
                        : row.dispatchedQty > 0
                          ? 'text-blue-700'
                          : 'text-amber-700';
                    return (
                      <tr key={row.key} className="hover:bg-slate-50/80">
                        <td className="px-5 py-3 font-medium text-slate-900">
                          {row.customerName}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] tabular-nums">
                          <div className="font-semibold text-slate-800">{row.orderNumber}</div>
                          <div className="text-slate-400">{row.orderDate}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{row.itemName}</div>
                          <div className="font-mono text-[11px] text-slate-500">{row.sku}</div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                          {row.orderedQty} {row.unit}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-emerald-700">
                          {row.dispatchedQty} {row.unit}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                            row.pendingQty > 0 ? 'text-amber-700' : 'text-slate-400'
                          }`}
                        >
                          {row.pendingQty} {row.unit}
                        </td>
                        <td className={`px-4 py-3 font-medium ${statusColor}`}>{statusLabel}</td>
                        <td className="px-5 py-3 text-right">
                          {row.pendingQty > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenRecordDispatch({
                                  customerId: row.customerId,
                                  orderId: row.orderId,
                                  orderItemId: row.orderItemId,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap"
                            >
                              <Truck className="h-3 w-3" />
                              Dispatch Qty
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">Fulfilled</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Tab 3: Dispatch History (Challans) */}
        {activeTab === 'challans' && (
          <div className="overflow-x-auto">
            {filteredChallans.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-center">
                <Truck className="h-8 w-8 text-slate-300" />
                <div className="mt-2 text-sm font-medium text-slate-900">
                  No dispatch challans logged yet
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Click &ldquo;Record Dispatch&rdquo; to log customer deliveries and track pending balances.
                </p>
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-5 py-2.5 font-semibold">Challan #</th>
                    <th className="px-4 py-2.5 font-semibold">Date</th>
                    <th className="px-4 py-2.5 font-semibold">Customer</th>
                    <th className="px-4 py-2.5 font-semibold">Order Ref</th>
                    <th className="px-4 py-2.5 font-semibold">Product</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Dispatched Qty</th>
                    <th className="px-4 py-2.5 font-semibold">Transport / Vehicle</th>
                    <th className="px-5 py-2.5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredChallans.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/80">
                      <td className="px-5 py-3 font-mono font-semibold text-slate-900">
                        {d.dispatchNumber}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] tabular-nums text-slate-600">
                        {d.dispatchDate}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {d.customerName}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                        {d.orderNumber || 'Direct'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{d.itemName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{d.sku}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-emerald-700">
                        {d.dispatchedQty} {d.unit}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div>{d.transporterName || '—'}</div>
                        {(d.vehicleNumber || d.lrNumber) && (
                          <div className="font-mono text-[11px] text-slate-400">
                            {[d.vehicleNumber, d.lrNumber].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          disabled={deletingId === d.id}
                          onClick={() => handleDelete(d.id)}
                          title="Delete Dispatch Entry"
                          className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
