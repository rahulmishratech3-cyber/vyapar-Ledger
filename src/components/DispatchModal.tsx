import React, { useMemo, useState } from 'react';
import { CheckCheck, Plus, Trash2, Truck, X } from 'lucide-react';
import {
  round2,
  type Customer,
  type DispatchRecord,
  type InventoryItem,
  type SalesOrder,
} from '../types/ledger';

export interface DispatchLineInput {
  orderItemId?: string | null;
  itemId: string;
  itemName: string;
  sku: string;
  unit: string;
  orderedQty: number;
  dispatchedQty: number;
}

interface DispatchModalProps {
  customers: Customer[];
  orders: SalesOrder[];
  dispatches: DispatchRecord[];
  catalog: InventoryItem[];
  nextDispatchNumber: string;
  initialCustomerId?: string;
  initialOrderId?: string | null;
  initialOrderItemId?: string | null;
  onClose: () => void;
  onSaveDispatch: (
    meta: {
      dispatchNumber: string;
      customerId: string;
      orderId?: string | null;
      orderNumber?: string;
      dispatchDate: string;
      transporterName: string;
      vehicleNumber: string;
      lrNumber: string;
      notes: string;
      deductStock?: boolean;
    },
    lines: DispatchLineInput[],
  ) => Promise<void>;
}

interface OrderDispatchDraft {
  orderItemId: string;
  itemId: string;
  itemName: string;
  sku: string;
  unit: string;
  orderedQty: number;
  alreadyDispatched: number;
  pendingQty: number;
  dispatchNow: string;
}

interface DirectDispatchDraft {
  key: string;
  itemId: string;
  orderedQty: string;
  dispatchedQty: string;
}

export const DispatchModal: React.FC<DispatchModalProps> = ({
  customers,
  orders,
  dispatches,
  catalog,
  nextDispatchNumber,
  initialCustomerId,
  initialOrderId,
  initialOrderItemId,
  onClose,
  onSaveDispatch,
}) => {
  const today = new Date().toISOString().slice(0, 10);

  const resolvedInitialCustomerId = useMemo(() => {
    if (initialCustomerId) return initialCustomerId;
    if (initialOrderId) {
      const ord = orders.find((o) => o.id === initialOrderId);
      if (ord) return ord.customerId;
    }
    return customers[0]?.id ?? '';
  }, [initialCustomerId, initialOrderId, orders, customers]);

  const [customerId, setCustomerId] = useState(resolvedInitialCustomerId);
  const [orderId, setOrderId] = useState<string>(initialOrderId ?? '');
  const [dispatchNumber, setDispatchNumber] = useState(nextDispatchNumber);
  const [dispatchDate, setDispatchDate] = useState(today);
  const [transporterName, setTransporterName] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [lrNumber, setLrNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [deductStock, setDeductStock] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const customerOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.customerId === customerId && o.status !== 'Cancelled',
      ),
    [orders, customerId],
  );

  const selectedOrder = useMemo(
    () => customerOrders.find((o) => o.id === orderId) ?? null,
    [customerOrders, orderId],
  );

  const buildOrderDrafts = (ord: SalesOrder | null): OrderDispatchDraft[] => {
    if (!ord) return [];
    return (ord.items ?? []).map((oi) => {
      const shipped = round2(
        dispatches
          .filter(
            (d) =>
              d.orderId === ord.id &&
              (d.orderItemId ? d.orderItemId === oi.id : d.itemId === oi.itemId),
          )
          .reduce((sum, d) => sum + d.dispatchedQty, 0),
      );
      const pending = round2(Math.max(0, oi.qty - shipped));
      const defaultDispatch =
        initialOrderItemId && initialOrderItemId === oi.id
          ? pending > 0
            ? String(pending)
            : ''
          : !initialOrderItemId && pending > 0
            ? String(pending)
            : '';
      return {
        orderItemId: oi.id,
        itemId: oi.itemId,
        itemName: oi.itemName,
        sku: oi.sku,
        unit: oi.unit,
        orderedQty: oi.qty,
        alreadyDispatched: shipped,
        pendingQty: pending,
        dispatchNow: defaultDispatch,
      };
    });
  };

  const [orderDrafts, setOrderDrafts] = useState<OrderDispatchDraft[]>(() =>
    buildOrderDrafts(
      orders.find((o) => o.id === (initialOrderId ?? '')) ?? null,
    ),
  );

  const [directLines, setDirectLines] = useState<DirectDispatchDraft[]>(() => {
    const first = catalog[0];
    return first
      ? [
          {
            key: crypto.randomUUID(),
            itemId: first.id,
            orderedQty: '1',
            dispatchedQty: '1',
          },
        ]
      : [];
  });

  const handleCustomerChange = (nextCustId: string) => {
    setCustomerId(nextCustId);
    const matchingOrders = orders.filter(
      (o) => o.customerId === nextCustId && o.status !== 'Cancelled',
    );
    const nextOrd = matchingOrders[0] ?? null;
    setOrderId(nextOrd ? nextOrd.id : '');
    setOrderDrafts(buildOrderDrafts(nextOrd));
  };

  const handleOrderChange = (nextOrderId: string) => {
    setOrderId(nextOrderId);
    const ord = customerOrders.find((o) => o.id === nextOrderId) ?? null;
    setOrderDrafts(buildOrderDrafts(ord));
  };

  const fillAllPending = () => {
    setOrderDrafts((prev) =>
      prev.map((row) => ({
        ...row,
        dispatchNow: row.pendingQty > 0 ? String(row.pendingQty) : '',
      })),
    );
  };

  const clearOrderQuantities = () => {
    setOrderDrafts((prev) => prev.map((row) => ({ ...row, dispatchNow: '' })));
  };

  const addDirectLine = () => {
    const usedIds = new Set(directLines.map((l) => l.itemId));
    const fallback = catalog.find((i) => !usedIds.has(i.id)) ?? catalog[0];
    if (!fallback) return;
    setDirectLines((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        itemId: fallback.id,
        orderedQty: '1',
        dispatchedQty: '1',
      },
    ]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!customerId) {
      setError('Select a customer.');
      return;
    }
    if (!dispatchNumber.trim()) {
      setError('Enter a Dispatch / Challan number.');
      return;
    }

    let linesToSave: DispatchLineInput[] = [];

    if (selectedOrder) {
      linesToSave = orderDrafts
        .map((row) => ({
          orderItemId: row.orderItemId,
          itemId: row.itemId,
          itemName: row.itemName,
          sku: row.sku,
          unit: row.unit,
          orderedQty: row.orderedQty,
          dispatchedQty: round2(Math.max(0, Number(row.dispatchNow) || 0)),
        }))
        .filter((l) => l.dispatchedQty > 0);
    } else {
      linesToSave = directLines
        .map((row) => {
          const item = catalog.find((i) => i.id === row.itemId);
          const dispatchedQty = round2(Math.max(0, Number(row.dispatchedQty) || 0));
          const orderedQty = round2(
            Math.max(dispatchedQty, Number(row.orderedQty) || 0),
          );
          if (!item || dispatchedQty <= 0) return null;
          return {
            orderItemId: null,
            itemId: item.id,
            itemName: item.name,
            sku: item.sku,
            unit: item.unit,
            orderedQty,
            dispatchedQty,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
    }

    if (linesToSave.length === 0) {
      setError('Enter a dispatch quantity greater than 0 for at least one product.');
      return;
    }

    setSaving(true);
    try {
      await onSaveDispatch(
        {
          dispatchNumber: dispatchNumber.trim(),
          customerId,
          orderId: selectedOrder?.id ?? null,
          orderNumber: selectedOrder?.orderNumber ?? '',
          dispatchDate,
          transporterName,
          vehicleNumber,
          lrNumber,
          notes,
          deductStock,
        },
        linesToSave,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save dispatch record.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <Truck className="h-4 w-4 text-blue-700" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Record Customer Dispatch
              </h2>
              <p className="text-xs text-slate-500">
                Log dispatched quantities against a Sales Order or direct delivery challan.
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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-xs">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 font-medium text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="lg:col-span-2">
              <label className="block font-medium text-slate-700">Customer</label>
              <select
                value={customerId}
                onChange={(e) => handleCustomerChange(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                {customers.length === 0 ? (
                  <option value="">No customers found — add one in Customers first</option>
                ) : (
                  customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName || c.name} ({c.stateName})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700">Challan / Dispatch #</label>
              <input
                type="text"
                required
                value={dispatchNumber}
                onChange={(e) => setDispatchNumber(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700">Dispatch Date</label>
              <input
                type="date"
                required
                value={dispatchDate}
                onChange={(e) => setDispatchDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="lg:col-span-2">
              <label className="block font-medium text-slate-700">Sales Order Reference</label>
              <select
                value={orderId}
                onChange={(e) => handleOrderChange(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                <option value="">Direct Dispatch (No Sales Order)</option>
                {customerOrders.map((ord) => (
                  <option key={ord.id} value={ord.id}>
                    {ord.orderNumber} · {ord.orderDate} ({ord.status})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700">Transporter Name</label>
              <input
                type="text"
                placeholder="Transporter name"
                value={transporterName}
                onChange={(e) => setTransporterName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium text-slate-700">Vehicle No.</label>
                <input
                  type="text"
                  placeholder="Vehicle number"
                  value={vehicleNumber}
                  onChange={(e) => setVehicleNumber(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs uppercase text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700">LR / Docket #</label>
                <input
                  type="text"
                  placeholder="Optional"
                  value={lrNumber}
                  onChange={(e) => setLrNumber(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {selectedOrder ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-slate-800">
                  Order Items · {selectedOrder.orderNumber}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={fillAllPending}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Fill All Pending
                  </button>
                  <button
                    type="button"
                    onClick={clearOrderQuantities}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-3.5 py-2.5 font-semibold">Product / SKU</th>
                      <th className="px-3 py-2.5 font-semibold text-right">Ordered</th>
                      <th className="px-3 py-2.5 font-semibold text-right">Dispatched</th>
                      <th className="px-3 py-2.5 font-semibold text-right">Pending</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right w-36">
                        Dispatch Now
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {orderDrafts.map((row, idx) => {
                      const nowVal = Math.max(0, Number(row.dispatchNow) || 0);
                      const afterPending = round2(Math.max(0, row.pendingQty - nowVal));
                      return (
                        <tr key={row.orderItemId} className="hover:bg-slate-50/70">
                          <td className="px-3.5 py-2.5">
                            <div className="font-medium text-slate-900">{row.itemName}</div>
                            <div className="font-mono text-[11px] text-slate-500">{row.sku}</div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {row.orderedQty} {row.unit}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                            {row.alreadyDispatched} {row.unit}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums ${
                              row.pendingQty > 0 ? 'text-amber-700' : 'text-slate-400'
                            }`}
                          >
                            {row.pendingQty} {row.unit}
                          </td>
                          <td className="px-3.5 py-2">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              placeholder="0"
                              value={row.dispatchNow}
                              onChange={(e) => {
                                const val = e.target.value;
                                setOrderDrafts((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, dispatchNow: val } : item,
                                  ),
                                );
                              }}
                              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
                            />
                            {nowVal > 0 && (
                              <div className="mt-0.5 text-right text-[10px] font-mono tabular-nums text-slate-500">
                                Remaining: {afterPending} {row.unit}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="font-semibold text-slate-800">Direct Dispatch Products</div>
                <button
                  type="button"
                  onClick={addDirectLine}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5 text-blue-700" />
                  Add Product
                </button>
              </div>
              {catalog.length === 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                  No inventory products found. Add items in Inventory or create a Sales Order first.
                </div>
              ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-3.5 py-2.5 font-semibold">Product / SKU</th>
                      <th className="px-3 py-2.5 font-semibold text-right w-36">
                        Total Committed Qty
                      </th>
                      <th className="px-3 py-2.5 font-semibold text-right w-36">
                        Dispatch Now Qty
                      </th>
                      <th className="px-3 py-2.5 font-semibold text-right w-28">Pending</th>
                      <th className="px-2 py-2.5 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {directLines.map((row, idx) => {
                      const item = catalog.find((i) => i.id === row.itemId);
                      const disp = Math.max(0, Number(row.dispatchedQty) || 0);
                      const ord = Math.max(disp, Number(row.orderedQty) || 0);
                      const pend = round2(Math.max(0, ord - disp));
                      return (
                        <tr key={row.key} className="hover:bg-slate-50/70">
                          <td className="px-3.5 py-2">
                            <select
                              value={row.itemId}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDirectLines((prev) =>
                                  prev.map((l, i) => (i === idx ? { ...l, itemId: val } : l)),
                                );
                              }}
                              className="w-full min-w-[220px] rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                            >
                              {catalog.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name} ({c.sku})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={row.orderedQty}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDirectLines((prev) =>
                                  prev.map((l, i) => (i === idx ? { ...l, orderedQty: val } : l)),
                                );
                              }}
                              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              value={row.dispatchedQty}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDirectLines((prev) =>
                                  prev.map((l, i) =>
                                    i === idx ? { ...l, dispatchedQty: val } : l,
                                  ),
                                );
                              }}
                              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900"
                            />
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums ${
                              pend > 0 ? 'text-amber-700' : 'text-slate-400'
                            }`}
                          >
                            {pend} {item?.unit ?? ''}
                          </td>
                          <td className="px-2 py-2 text-center">
                            <button
                              type="button"
                              disabled={directLines.length <= 1}
                              onClick={() =>
                                setDirectLines((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600 disabled:opacity-30"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 items-center">
            <div>
              <label className="block font-medium text-slate-700">Dispatch Remarks / Notes</label>
              <input
                type="text"
                placeholder="Dispatch remarks or gate pass notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 cursor-pointer sm:mt-4">
              <input
                type="checkbox"
                checked={deductStock}
                onChange={(e) => setDeductStock(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-700"
              />
              <div>
                <div className="font-medium text-slate-800">
                  Deduct dispatched qty from inventory stock
                </div>
                <div className="text-[11px] text-slate-500">
                  Leave unchecked if stock was already deducted via GST Invoice.
                </div>
              </div>
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-5 py-2 font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Dispatch Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
