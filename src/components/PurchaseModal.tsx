import React, { useMemo, useState } from 'react';
import { Check, Layers, Plus, Search, Trash2, X } from 'lucide-react';
import { newUuid } from '../local/sqliteDb';
import {
  computeLineTax,
  formatINR,
  getPurchaseTaxMode,
  getStateName,
  GST_SLABS,
  INDIAN_STATES,
  round2,
  UP_STATE_CODE,
  type BusinessProfile,
  type InventoryItem,
  type LineItemDraft,
  type PurchaseBill,
  type PurchaseStatus,
} from '../types/ledger';

interface PurchaseModalProps {
  profile: BusinessProfile;
  catalog: InventoryItem[];
  nextBillNumber: string;
  initialPurchase?: PurchaseBill | null;
  onClose: () => void;
  onSavePurchase: (
    meta: {
      id?: string;
      billNumber: string;
      supplierName: string;
      supplierGstin: string;
      supplierStateCode: string;
      billDate: string;
      dueDate: string;
      status: PurchaseStatus;
      amountPaid?: number;
      notes: string;
    },
    lines: LineItemDraft[],
  ) => Promise<void>;
}

export const PurchaseModal: React.FC<PurchaseModalProps> = ({
  profile,
  catalog,
  nextBillNumber,
  initialPurchase,
  onClose,
  onSavePurchase,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const plus30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  const [billNumber, setBillNumber] = useState(initialPurchase?.billNumber ?? nextBillNumber);
  const [supplierName, setSupplierName] = useState(initialPurchase?.supplierName ?? '');
  const [supplierGstin, setSupplierGstin] = useState(initialPurchase?.supplierGstin ?? '');
  const [supplierStateCode, setSupplierStateCode] = useState(
    initialPurchase?.supplierStateCode ?? UP_STATE_CODE,
  );
  const [billDate, setBillDate] = useState(initialPurchase?.billDate ?? today);
  const [dueDate, setDueDate] = useState(initialPurchase?.dueDate ?? plus30);
  const [status, setStatus] = useState<PurchaseStatus>(initialPurchase?.status ?? 'Received');
  const [amountPaid, setAmountPaid] = useState(
    initialPurchase?.amountPaid ? String(initialPurchase.amountPaid) : '',
  );
  const [notes, setNotes] = useState(initialPurchase?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickedQtyById, setPickedQtyById] = useState<Record<string, number>>({});

  const defaultItem = catalog[0];
  const [lines, setLines] = useState<LineItemDraft[]>(() => {
    if (initialPurchase?.items && initialPurchase.items.length > 0) {
      return initialPurchase.items.map((l) => ({ ...l }));
    }
    if (!defaultItem) return [];
    return [
      {
        id: newUuid(),
        itemId: defaultItem.id,
        itemName: defaultItem.name,
        sku: defaultItem.sku,
        hsnSac: defaultItem.hsnSac,
        unit: defaultItem.unit,
        qty: 1,
        rate: defaultItem.purchasePrice,
        discountPct: 0,
        gstRate: defaultItem.gstRate,
        taxableValue: defaultItem.purchasePrice,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        lineTotal: defaultItem.purchasePrice,
      },
    ];
  });

  const taxMode = getPurchaseTaxMode(supplierStateCode, supplierGstin);
  const supplierStateName = getStateName(supplierStateCode);

  const handleGstinChange = (raw: string) => {
    const clean = raw.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15);
    setSupplierGstin(clean);
    if (clean.length >= 2) {
      const prefix = clean.slice(0, 2);
      if (INDIAN_STATES.some((s) => s.code === prefix)) {
        setSupplierStateCode(prefix);
      }
    }
  };

  const computedLines = useMemo(
    () =>
      lines.map((l) => {
        const calc = computeLineTax(l.qty, l.rate, l.discountPct, l.gstRate, taxMode);
        return { ...l, ...calc };
      }),
    [lines, taxMode],
  );

  const totals = useMemo(() => {
    const subtotal = round2(computedLines.reduce((s, x) => s + x.taxableValue, 0));
    const cgst = round2(computedLines.reduce((s, x) => s + x.cgstAmount, 0));
    const sgst = round2(computedLines.reduce((s, x) => s + x.sgstAmount, 0));
    const igst = round2(computedLines.reduce((s, x) => s + x.igstAmount, 0));
    const rawGrand = subtotal + cgst + sgst + igst;
    const grandTotal = Math.round(rawGrand);
    const roundOff = round2(grandTotal - rawGrand);
    return { subtotal, cgst, sgst, igst, roundOff, grandTotal };
  }, [computedLines]);

  const totalUnits = useMemo(
    () => round2(computedLines.reduce((s, x) => s + (x.qty || 0), 0)),
    [computedLines],
  );

  const oldQtyByItemId = useMemo(() => {
    const map = new Map<string, number>();
    if (initialPurchase && initialPurchase.status !== 'Draft') {
      for (const item of initialPurchase.items ?? []) {
        map.set(item.itemId, round2((map.get(item.itemId) ?? 0) + item.qty));
      }
    }
    return map;
  }, [initialPurchase]);

  const newQtyByItemId = useMemo(() => {
    const map = new Map<string, number>();
    if (status !== 'Draft') {
      for (const line of computedLines) {
        if (!line.itemId) continue;
        map.set(line.itemId, round2((map.get(line.itemId) ?? 0) + (line.qty || 0)));
      }
    }
    return map;
  }, [computedLines, status]);

  const filteredCatalogForPicker = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return catalog.filter((item) => {
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.hsnSac.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [catalog, pickerSearch]);

  const selectedPickerCount = Object.keys(pickedQtyById).length;

  const togglePickerItem = (itemId: string) => {
    setPickedQtyById((prev) => {
      if (prev[itemId] !== undefined) {
        const next = { ...prev };
        delete next[itemId];
        return next;
      }
      return { ...prev, [itemId]: 1 };
    });
  };

  const updatePickerQty = (itemId: string, qty: number) => {
    setPickedQtyById((prev) => ({
      ...prev,
      [itemId]: Math.max(0.01, qty || 1),
    }));
  };

  const applyPickedProducts = () => {
    const selectedEntries = Object.entries(pickedQtyById);
    if (selectedEntries.length === 0) {
      setPickerOpen(false);
      return;
    }

    setLines((prev) => {
      const next = [...prev];
      for (const [itemId, qty] of selectedEntries) {
        const catalogItem = catalog.find((i) => i.id === itemId);
        if (!catalogItem) continue;
        const existingIdx = next.findIndex((l) => l.itemId === itemId);
        if (existingIdx >= 0) {
          next[existingIdx] = {
            ...next[existingIdx],
            qty: round2((next[existingIdx].qty || 0) + qty),
          };
        } else {
          next.push({
            id: newUuid(),
            itemId: catalogItem.id,
            itemName: catalogItem.name,
            sku: catalogItem.sku,
            hsnSac: catalogItem.hsnSac,
            unit: catalogItem.unit,
            qty,
            rate: catalogItem.purchasePrice,
            discountPct: 0,
            gstRate: catalogItem.gstRate,
            taxableValue: 0,
            cgstAmount: 0,
            sgstAmount: 0,
            igstAmount: 0,
            lineTotal: 0,
          });
        }
      }
      return next;
    });

    setPickedQtyById({});
    setPickerSearch('');
    setPickerOpen(false);
  };

  const handleSelectCatalogItem = (lineIndex: number, newItemId: string) => {
    const item = catalog.find((i) => i.id === newItemId);
    if (!item) return;
    setLines((prev) =>
      prev.map((line, idx) =>
        idx === lineIndex
          ? {
              ...line,
              itemId: item.id,
              itemName: item.name,
              sku: item.sku,
              hsnSac: item.hsnSac,
              unit: item.unit,
              rate: item.purchasePrice,
              gstRate: item.gstRate,
            }
          : line,
      ),
    );
  };

  const updateLineField = (
    lineIndex: number,
    field: 'qty' | 'rate' | 'discountPct' | 'gstRate' | 'hsnSac',
    value: number | string,
  ) => {
    setLines((prev) =>
      prev.map((line, idx) => (idx === lineIndex ? { ...line, [field]: value } : line)),
    );
  };

  const addLine = () => {
    const usedIds = new Set(lines.map((l) => l.itemId));
    const fallback = catalog.find((c) => !usedIds.has(c.id)) ?? catalog[0];
    setLines((prev) => [
      ...prev,
      {
        id: newUuid(),
        itemId: fallback?.id ?? '',
        itemName: fallback?.name ?? '',
        sku: fallback?.sku ?? '',
        hsnSac: fallback?.hsnSac ?? '',
        unit: fallback?.unit ?? 'PCS',
        qty: 1,
        rate: fallback?.purchasePrice ?? 0,
        discountPct: 0,
        gstRate: fallback?.gstRate ?? 18,
        taxableValue: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        lineTotal: 0,
      },
    ]);
  };

  const removeLine = (index: number) => {
    setLines((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!supplierName.trim()) {
      setError('Enter the supplier or vendor name.');
      return;
    }
    if (!billNumber.trim()) {
      setError('Enter the supplier bill number.');
      return;
    }
    if (computedLines.length === 0) {
      setError('Add at least one purchased item.');
      return;
    }
    if (computedLines.some((l) => !l.itemId || l.qty <= 0)) {
      setError('Every line item must reference an inventory SKU with quantity greater than 0.');
      return;
    }

    const parsedPaid =
      status === 'Paid'
        ? totals.grandTotal
        : status === 'Partial'
          ? Math.max(0, Number(amountPaid) || 0)
          : initialPurchase?.amountPaid ?? 0;

    setSaving(true);
    try {
      await onSavePurchase(
        {
          id: initialPurchase?.id,
          billNumber: billNumber.trim(),
          supplierName: supplierName.trim(),
          supplierGstin: supplierGstin.trim(),
          supplierStateCode,
          billDate,
          dueDate,
          status,
          amountPaid: parsedPaid,
          notes: notes.trim(),
        },
        computedLines,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save purchase bill.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {initialPurchase
                ? `Edit Purchase Bill ${initialPurchase.billNumber}`
                : 'Add Purchase Bill'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Supplier Origin: {supplierStateName} ({supplierStateCode}) ·{' '}
              <span className="font-medium text-slate-700">
                {taxMode === 'INTRA_STATE'
                  ? 'CGST + SGST (Uttar Pradesh)'
                  : 'IGST (Other State)'}
              </span>{' '}
              · Rule: UP (09) = CGST + SGST, Other States = IGST
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Supplier Name</label>
              <input
                type="text"
                placeholder="Supplier or vendor name"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Supplier GSTIN</label>
              <input
                type="text"
                placeholder="Optional 15-char GSTIN"
                value={supplierGstin}
                onChange={(e) => handleGstinChange(e.target.value)}
                maxLength={15}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Supplier State</label>
              <select
                value={supplierStateCode}
                onChange={(e) => setSupplierStateCode(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Bill Number</label>
              <input
                type="text"
                value={billNumber}
                onChange={(e) => setBillNumber(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">Bill Date</label>
                <input
                  type="date"
                  value={billDate}
                  onChange={(e) => setBillDate(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Due Date</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800">
                Purchased Products ({computedLines.length}{' '}
                {computedLines.length === 1 ? 'product' : 'products'} ·{' '}
                <span className="font-mono tabular-nums">{totalUnits}</span> units)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPickerOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    pickerOpen
                      ? 'border-blue-700 bg-blue-50 text-blue-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5 text-blue-700" />
                  Select Multiple Products
                </button>
                <button
                  type="button"
                  onClick={addLine}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5 text-blue-700" />
                  Add Product Row
                </button>
              </div>
            </div>

            {catalog.length === 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                No inventory products found. Add items in Inventory first to record a purchase bill.
              </div>
            )}

            {pickerOpen && (
              <div className="rounded-lg border border-blue-200 bg-slate-50 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[220px]">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Filter inventory products by name, SKU, or HSN..."
                      value={pickerSearch}
                      onChange={(e) => setPickerSearch(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono text-slate-600 tabular-nums">
                      {selectedPickerCount} selected
                    </span>
                    {selectedPickerCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setPickedQtyById({})}
                        className="rounded px-2 py-1 text-slate-600 hover:bg-slate-200/70"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={selectedPickerCount === 0}
                      onClick={applyPickedProducts}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-45 whitespace-nowrap"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Add {selectedPickerCount > 0 ? selectedPickerCount : ''} Selected
                    </button>
                  </div>
                </div>

                <div className="grid max-h-52 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3 pr-1">
                  {filteredCatalogForPicker.map((item) => {
                    const checked = pickedQtyById[item.id] !== undefined;
                    const alreadyInBill = lines.some((l) => l.itemId === item.id);
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                          checked
                            ? 'border-blue-600 bg-blue-50/70'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <label className="flex flex-1 cursor-pointer items-start gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePickerItem(item.id)}
                            className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                          />
                          <div className="min-w-0">
                            <div className="truncate font-medium text-slate-900">{item.name}</div>
                            <div className="truncate font-mono text-[10px] text-slate-500">
                              {item.sku} · ₹{item.purchasePrice} · Stock {item.stockQty}
                              {alreadyInBill ? ' · In bill' : ''}
                            </div>
                          </div>
                        </label>
                        {checked && (
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            aria-label={`Quantity for ${item.name}`}
                            value={pickedQtyById[item.id]}
                            onChange={(e) => updatePickerQty(item.id, Number(e.target.value))}
                            className="w-16 shrink-0 rounded border border-blue-300 bg-white px-1.5 py-1 text-right font-mono text-xs tabular-nums text-slate-900"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3 py-2.5 font-semibold">Item / SKU</th>
                  <th className="px-2.5 py-2.5 font-semibold w-24">HSN/SAC</th>
                  <th className="px-2.5 py-2.5 font-semibold text-right w-20">Qty</th>
                  <th className="px-2.5 py-2.5 font-semibold text-right w-28">Cost Rate (₹)</th>
                  <th className="px-2.5 py-2.5 font-semibold text-right w-20">Disc %</th>
                  <th className="px-2.5 py-2.5 font-semibold text-right w-24">GST %</th>
                  <th className="px-3 py-2.5 font-semibold text-right w-28">Taxable</th>
                  <th className="px-3 py-2.5 font-semibold text-right w-28">
                    {taxMode === 'INTRA_STATE' ? 'CGST+SGST' : 'IGST'}
                  </th>
                  <th className="px-3 py-2.5 font-semibold text-right w-28">Total</th>
                  <th className="px-2 py-2.5 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {computedLines.map((line, idx) => {
                  const catalogItem = catalog.find((i) => i.id === line.itemId);
                  const oldStocked = oldQtyByItemId.get(line.itemId) ?? 0;
                  const newStocked = newQtyByItemId.get(line.itemId) ?? 0;
                  const stockDelta = round2(newStocked - oldStocked);
                  return (
                    <tr key={line.id} className="align-top hover:bg-slate-50/70">
                      <td className="px-3 py-2">
                        <select
                          value={line.itemId}
                          onChange={(e) => handleSelectCatalogItem(idx, e.target.value)}
                          className="w-full min-w-[200px] rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                        >
                          {catalog.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name} ({item.sku})
                            </option>
                          ))}
                        </select>
                        {catalogItem && (
                          <div className="mt-1 text-[11px] text-slate-500">
                            Current stock: {catalogItem.stockQty} {catalogItem.unit}
                            {stockDelta !== 0 && (
                              <span
                                className={`ml-2 font-medium ${
                                  stockDelta > 0 ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                              >
                                → {round2(Math.max(0, catalogItem.stockQty + stockDelta))}{' '}
                                {catalogItem.unit} ({stockDelta > 0 ? `+${stockDelta}` : stockDelta})
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-2">
                        <input
                          type="text"
                          value={line.hsnSac}
                          onChange={(e) => updateLineField(idx, 'hsnSac', e.target.value)}
                          className="w-full rounded border border-slate-300 px-2 py-1.5 font-mono text-xs text-slate-800"
                        />
                      </td>
                      <td className="px-2.5 py-2">
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={line.qty}
                          onChange={(e) => updateLineField(idx, 'qty', Number(e.target.value))}
                          className="w-full rounded border border-slate-300 px-2 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900"
                        />
                      </td>
                      <td className="px-2.5 py-2">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={line.rate}
                          onChange={(e) => updateLineField(idx, 'rate', Number(e.target.value))}
                          className="w-full rounded border border-slate-300 px-2 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900"
                        />
                      </td>
                      <td className="px-2.5 py-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          value={line.discountPct}
                          onChange={(e) =>
                            updateLineField(idx, 'discountPct', Number(e.target.value))
                          }
                          className="w-full rounded border border-slate-300 px-2 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900"
                        />
                      </td>
                      <td className="px-2.5 py-2">
                        <select
                          value={line.gstRate}
                          onChange={(e) => updateLineField(idx, 'gstRate', Number(e.target.value))}
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900"
                        >
                          {GST_SLABS.map((slab) => (
                            <option key={slab} value={slab}>
                              {slab}%
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">
                        {formatINR(line.taxableValue)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">
                        {formatINR(line.cgstAmount + line.sgstAmount + line.igstAmount)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatINR(line.lineTotal)}
                      </td>
                      <td className="px-2 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeLine(idx)}
                          disabled={computedLines.length <= 1}
                          className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 disabled:opacity-30"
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
          </div>

          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="flex-1 min-w-[260px] space-y-3">
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Another Product
              </button>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Bill Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as PurchaseStatus)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="Received">Received (Stock In)</option>
                    <option value="Partial">Partial Payment</option>
                    <option value="Paid">Paid</option>
                    <option value="Draft">Draft (No Stock In)</option>
                  </select>
                </div>

                {status === 'Partial' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Amount Paid (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={totals.grandTotal}
                      step="0.01"
                      value={amountPaid}
                      onChange={(e) => setAmountPaid(e.target.value)}
                      placeholder="0.00"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs tabular-nums text-slate-900"
                    />
                  </div>
                )}

                <div className={status === 'Partial' ? '' : 'sm:col-span-2'}>
                  <label className="block text-xs font-medium text-slate-700">Notes / Reference</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Supplier challan, batch, or credit terms..."
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="w-full max-w-xs rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="flex justify-between py-1 text-slate-600">
                <span>Taxable Value</span>
                <span className="font-mono tabular-nums">{formatINR(totals.subtotal)}</span>
              </div>
              {taxMode === 'INTRA_STATE' ? (
                <>
                  <div className="flex justify-between py-1 text-slate-600">
                    <span>CGST Input (ITC)</span>
                    <span className="font-mono tabular-nums">{formatINR(totals.cgst)}</span>
                  </div>
                  <div className="flex justify-between py-1 text-slate-600">
                    <span>SGST Input (ITC)</span>
                    <span className="font-mono tabular-nums">{formatINR(totals.sgst)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between py-1 text-slate-600">
                  <span>IGST Input (ITC)</span>
                  <span className="font-mono tabular-nums">{formatINR(totals.igst)}</span>
                </div>
              )}
              <div className="flex justify-between py-1 text-slate-500">
                <span>Round Off</span>
                <span className="font-mono tabular-nums">
                  {totals.roundOff >= 0 ? '+' : ''}
                  {totals.roundOff.toFixed(2)}
                </span>
              </div>
              <div className="mt-2 flex justify-between border-t border-slate-200 pt-2.5 text-sm font-semibold text-slate-900">
                <span>Grand Total</span>
                <span className="font-mono tabular-nums">{formatINR(totals.grandTotal)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-5 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : initialPurchase ? 'Update Purchase Bill' : 'Save Purchase Bill'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
