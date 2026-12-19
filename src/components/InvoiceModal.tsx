import React, { useMemo, useRef, useState } from 'react';
import { Plus, Trash2, Upload, X } from 'lucide-react';
import { newUuid } from '../local/sqliteDb';
import { getInvoiceRule46Meta, saveInvoiceRule46Meta } from '../utils/gstRule46Meta';
import {
  computeLineTax,
  formatINR,
  GST_SLABS,
  round2,
  type BusinessProfile,
  type Customer,
  type InventoryItem,
  type Invoice,
  type InvoiceStatus,
  type LineItemDraft,
  type OrderStatus,
  type SalesOrder,
} from '../types/ledger';

interface LineEditorModalProps {
  mode: 'invoice' | 'order';
  profile: BusinessProfile;
  customers: Customer[];
  catalog: InventoryItem[];
  nextNumber: string;
  initialInvoice?: Invoice | null;
  initialOrder?: SalesOrder | null;
  onClose: () => void;
  onSaveInvoice?: (
    meta: {
      id?: string;
      invoiceNumber: string;
      customerId: string;
      invoiceDate: string;
      dueDate: string;
      status: InvoiceStatus;
      freightCharges?: number;
      freightGstRate?: number;
      notes: string;
      poNumber?: string;
      poDate?: string;
      ewayBillNumber?: string;
      vehicleNumber?: string;
    },
    lines: LineItemDraft[],
  ) => Promise<void>;
  onSaveOrder?: (
    meta: {
      id?: string;
      orderNumber: string;
      customerId: string;
      orderDate: string;
      expectedDate: string;
      status: OrderStatus;
      notes: string;
      poNumber?: string;
      poDate?: string;
    },
    lines: LineItemDraft[],
  ) => Promise<void>;
}

export const LineEditorModal: React.FC<LineEditorModalProps> = ({
  mode,
  profile,
  customers,
  catalog,
  nextNumber,
  initialInvoice,
  initialOrder,
  onClose,
  onSaveInvoice,
  onSaveOrder,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const plus15 = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);

  const [docNumber, setDocNumber] = useState(
    mode === 'invoice'
      ? initialInvoice?.invoiceNumber ?? nextNumber
      : initialOrder?.orderNumber ?? nextNumber,
  );
  const [customerId, setCustomerId] = useState(
    initialInvoice?.customerId ?? initialOrder?.customerId ?? customers[0]?.id ?? '',
  );
  const [docDate, setDocDate] = useState(
    initialInvoice?.invoiceDate ?? initialOrder?.orderDate ?? today,
  );
  const [secondaryDate, setSecondaryDate] = useState(
    initialInvoice?.dueDate ?? initialOrder?.expectedDate ?? plus15,
  );
  const [invoiceStatus, setInvoiceStatus] = useState<InvoiceStatus>(
    initialInvoice?.status ?? 'Sent',
  );
  const [orderStatus, setOrderStatus] = useState<OrderStatus>(
    initialOrder?.status ?? 'Confirmed',
  );
  const [notes, setNotes] = useState(
    initialInvoice?.notes ?? initialOrder?.notes ?? profile.termsNotes,
  );
  const [poNumber, setPoNumber] = useState(
    initialInvoice?.poNumber ?? initialOrder?.poNumber ?? '',
  );
  const [poDate, setPoDate] = useState(
    initialInvoice?.poDate ?? initialOrder?.poDate ?? '',
  );
  const [ewayBillNumber, setEwayBillNumber] = useState(
    initialInvoice?.ewayBillNumber ?? '',
  );
  const [vehicleNumber, setVehicleNumber] = useState(
    initialInvoice?.vehicleNumber ?? '',
  );
  const [freightChargesInput, setFreightChargesInput] = useState(
    initialInvoice?.freightCharges ? String(initialInvoice.freightCharges) : '',
  );
  const [freightGstRate, setFreightGstRate] = useState<number>(
    initialInvoice?.freightGstRate ?? 18,
  );
  const initialRule46 = useMemo(
    () => getInvoiceRule46Meta(initialInvoice ?? undefined),
    [initialInvoice],
  );
  const [isReverseCharge, setIsReverseCharge] = useState<boolean>(initialRule46.isReverseCharge);
  const [irn, setIrn] = useState<string>(initialRule46.irn);
  const [ackNo, setAckNo] = useState<string>(initialRule46.ackNo);
  const [ackDate, setAckDate] = useState<string>(initialRule46.ackDate);
  const [einvoiceQrDataUrl, setEinvoiceQrDataUrl] = useState<string>(
    initialRule46.einvoiceQrDataUrl,
  );
  const einvQrInputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const defaultItem = catalog[0];
  const [lines, setLines] = useState<LineItemDraft[]>(() => {
    const existing = initialInvoice?.items ?? initialOrder?.items;
    if (existing && existing.length > 0) {
      return existing.map((l) => ({ ...l }));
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
        rate: defaultItem.sellingPrice,
        discountPct: 0,
        gstRate: defaultItem.gstRate,
        taxableValue: defaultItem.sellingPrice,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        lineTotal: defaultItem.sellingPrice,
      },
    ];
  });

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId),
    [customers, customerId],
  );

  const taxMode =
    selectedCustomer && selectedCustomer.stateCode === profile.stateCode
      ? 'INTRA_STATE'
      : 'INTER_STATE';

  const computedLines = useMemo(
    () =>
      lines.map((l) => {
        const calc = computeLineTax(l.qty, l.rate, l.discountPct, l.gstRate, taxMode);
        return { ...l, ...calc };
      }),
    [lines, taxMode],
  );

  const freightTaxable =
    mode === 'invoice' ? round2(Math.max(0, Number(freightChargesInput) || 0)) : 0;

  const totals = useMemo(() => {
    const subtotal = round2(computedLines.reduce((s, x) => s + x.taxableValue, 0));
    const freightGst = round2((freightTaxable * freightGstRate) / 100);
    const freightCgst = taxMode === 'INTRA_STATE' ? round2(freightGst / 2) : 0;
    const freightSgst = taxMode === 'INTRA_STATE' ? round2(freightGst - freightCgst) : 0;
    const freightIgst = taxMode === 'INTER_STATE' ? freightGst : 0;

    const cgst = round2(computedLines.reduce((s, x) => s + x.cgstAmount, 0) + freightCgst);
    const sgst = round2(computedLines.reduce((s, x) => s + x.sgstAmount, 0) + freightSgst);
    const igst = round2(computedLines.reduce((s, x) => s + x.igstAmount, 0) + freightIgst);
    const rawGrand = subtotal + freightTaxable + cgst + sgst + igst;
    const grandTotal = Math.round(rawGrand);
    const roundOff = round2(grandTotal - rawGrand);
    return {
      subtotal,
      freightTaxable,
      freightGst,
      cgst,
      sgst,
      igst,
      roundOff,
      grandTotal,
    };
  }, [computedLines, freightTaxable, freightGstRate, taxMode]);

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
              rate: item.sellingPrice,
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
      prev.map((line, idx) =>
        idx === lineIndex ? { ...line, [field]: value } : line,
      ),
    );
  };

  const addLine = () => {
    const fallback = catalog[0];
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
        rate: fallback?.sellingPrice ?? 0,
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
    if (!customerId) {
      setError('Please select a customer.');
      return;
    }
    if (computedLines.length === 0) {
      setError('Add at least one line item.');
      return;
    }
    if (computedLines.some((l) => !l.itemId || l.qty <= 0)) {
      setError('Every line item must reference a product with quantity greater than 0.');
      return;
    }

    setSaving(true);
    try {
      if (mode === 'invoice' && onSaveInvoice) {
        const invoiceId = initialInvoice?.id || newUuid();
        saveInvoiceRule46Meta(invoiceId, {
          isReverseCharge,
          irn,
          ackNo,
          ackDate,
          einvoiceQrDataUrl,
        });
        await onSaveInvoice(
          {
            id: invoiceId,
            invoiceNumber: docNumber.trim(),
            customerId,
            invoiceDate: docDate,
            dueDate: secondaryDate,
            status: invoiceStatus,
            freightCharges: freightTaxable,
            freightGstRate,
            notes,
            poNumber: poNumber.trim(),
            poDate,
            ewayBillNumber: ewayBillNumber.trim().toUpperCase(),
            vehicleNumber: vehicleNumber.trim().toUpperCase(),
          },
          computedLines,
        );
      } else if (mode === 'order' && onSaveOrder) {
        await onSaveOrder(
          {
            id: initialOrder?.id,
            orderNumber: docNumber.trim(),
            customerId,
            orderDate: docDate,
            expectedDate: secondaryDate,
            status: orderStatus,
            notes,
            poNumber: poNumber.trim(),
            poDate,
          },
          computedLines,
        );
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save record.');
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
              {mode === 'invoice'
                ? initialInvoice
                  ? `Edit GST Invoice ${initialInvoice.invoiceNumber}`
                  : 'New GST Tax Invoice'
                : initialOrder
                  ? `Edit Sales Order ${initialOrder.orderNumber}`
                  : 'New Sales Order'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Supplier State: {profile.stateName} ({profile.stateCode}) ·{' '}
              {selectedCustomer
                ? `Place of Supply: ${selectedCustomer.stateName} (${selectedCustomer.stateCode}) · ${
                    taxMode === 'INTRA_STATE' ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)'
                  }`
                : 'Select customer to resolve GST mode'}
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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Customer</label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                {customers.length === 0 ? (
                  <option value="">No customers found — add one in Customers first</option>
                ) : (
                  customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName || c.name} ({c.stateCode} · {c.gstin || 'Unregistered'})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                {mode === 'invoice' ? 'Invoice Number' : 'Order Number'}
              </label>
              <input
                type="text"
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                {mode === 'invoice' ? 'Invoice Date' : 'Order Date'}
              </label>
              <input
                type="date"
                value={docDate}
                onChange={(e) => setDocDate(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                {mode === 'invoice' ? 'Due Date' : 'Expected Dispatch'}
              </label>
              <input
                type="date"
                value={secondaryDate}
                onChange={(e) => setSecondaryDate(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div
            className={`grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-2 ${
              mode === 'invoice' ? 'lg:grid-cols-4' : 'lg:grid-cols-2'
            }`}
          >
            <div>
              <label className="block text-xs font-medium text-slate-700">PO Number</label>
              <input
                type="text"
                placeholder="Customer PO number"
                value={poNumber}
                onChange={(e) => setPoNumber(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">PO Date</label>
              <input
                type="date"
                value={poDate}
                onChange={(e) => setPoDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>
            {mode === 'invoice' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    E-Way Bill Number
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    placeholder="12-digit E-Way Bill number"
                    value={ewayBillNumber}
                    onChange={(e) => setEwayBillNumber(e.target.value.toUpperCase())}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Vehicle Number
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    placeholder="Vehicle registration number"
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </>
            )}
          </div>

          {mode === 'invoice' && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={isReverseCharge}
                    onChange={(e) => setIsReverseCharge(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                  />
                  <span>Reverse Charge Applicable (Prints &ldquo;Reverse Charge: {isReverseCharge ? 'Yes' : 'No'}&rdquo;)</span>
                </label>
                <span className="text-[11px] text-slate-500">
                  Optional e-invoice fields below print only when filled
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-700">
                    IRN (Optional E-Invoice)
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    placeholder="64-character Invoice Reference Number"
                    value={irn}
                    onChange={(e) => setIrn(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">
                    Ack. No. (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    placeholder="Acknowledgement number"
                    value={ackNo}
                    onChange={(e) => setAckNo(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">
                    Ack. Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={ackDate}
                    onChange={(e) => setAckDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={einvQrInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file || file.size > 2 * 1024 * 1024) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') {
                        setEinvoiceQrDataUrl(reader.result);
                      }
                    };
                    reader.readAsDataURL(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => einvQrInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Upload className="h-3 w-3 text-blue-700" />
                  {einvoiceQrDataUrl ? 'Replace E-Invoice QR' : 'Upload E-Invoice QR (Optional)'}
                </button>
                {einvoiceQrDataUrl && (
                  <>
                    <img
                      src={einvoiceQrDataUrl}
                      alt="E-Invoice QR"
                      className="h-10 w-10 rounded border border-slate-200 bg-white object-contain p-0.5"
                    />
                    <button
                      type="button"
                      onClick={() => setEinvoiceQrDataUrl('')}
                      className="text-[11px] text-red-700 hover:underline"
                    >
                      Remove QR
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {catalog.length === 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              No inventory items found. Add products in Inventory before adding line items.
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3 py-2.5 font-semibold">Item / SKU</th>
                  <th className="px-2.5 py-2.5 font-semibold w-24">HSN/SAC</th>
                  <th className="px-2.5 py-2.5 font-semibold text-right w-20">Qty</th>
                  <th className="px-2.5 py-2.5 font-semibold text-right w-28">Rate (₹)</th>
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
                  const lowStockWarn =
                    mode === 'invoice' &&
                    catalogItem &&
                    catalogItem.category !== 'Services' &&
                    line.qty > catalogItem.stockQty;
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
                          <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                            <span>Stock: {catalogItem.stockQty} {catalogItem.unit}</span>
                            {lowStockWarn && (
                              <span className="font-medium text-amber-700">
                                Exceeds current stock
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

          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="flex-1 min-w-[260px] space-y-3">
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Line Item
              </button>

              {mode === 'invoice' && (
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <span className="text-xs font-semibold text-slate-800">
                      Freight &amp; Forwarding Charges (SAC 9965)
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-600">
                      Freight GST: {formatINR(totals.freightGst)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600">
                        Freight Amount (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        value={freightChargesInput}
                        onChange={(e) => setFreightChargesInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600">
                        Freight GST %
                      </label>
                      <select
                        value={freightGstRate}
                        onChange={(e) => setFreightGstRate(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
                      >
                        {GST_SLABS.map((slab) => (
                          <option key={slab} value={slab}>
                            {slab}%
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600">
                        Freight Incl. GST
                      </label>
                      <div className="mt-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                        {formatINR(round2(totals.freightTaxable + totals.freightGst))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Status</label>
                  {mode === 'invoice' ? (
                    <select
                      value={invoiceStatus}
                      onChange={(e) => setInvoiceStatus(e.target.value as InvoiceStatus)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                    >
                      <option value="Draft">Draft</option>
                      <option value="Sent">Sent</option>
                      <option value="Partial">Partial</option>
                      <option value="Paid">Paid</option>
                      <option value="Overdue">Overdue</option>
                    </select>
                  ) : (
                    <select
                      value={orderStatus}
                      onChange={(e) => setOrderStatus(e.target.value as OrderStatus)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                    >
                      <option value="Draft">Draft</option>
                      <option value="Confirmed">Confirmed</option>
                      <option value="Packed">Packed</option>
                      <option value="Dispatched">Dispatched</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Notes / Terms</label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-800 focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="w-full max-w-xs rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="flex justify-between py-1 text-slate-600">
                <span>Items Taxable</span>
                <span className="font-mono tabular-nums">{formatINR(totals.subtotal)}</span>
              </div>
              {mode === 'invoice' && totals.freightTaxable > 0 && (
                <div className="flex justify-between py-1 text-slate-600">
                  <span>Freight ({freightGstRate}% GST)</span>
                  <span className="font-mono tabular-nums">{formatINR(totals.freightTaxable)}</span>
                </div>
              )}
              {taxMode === 'INTRA_STATE' ? (
                <>
                  <div className="flex justify-between py-1 text-slate-600">
                    <span>CGST Output</span>
                    <span className="font-mono tabular-nums">{formatINR(totals.cgst)}</span>
                  </div>
                  <div className="flex justify-between py-1 text-slate-600">
                    <span>SGST Output</span>
                    <span className="font-mono tabular-nums">{formatINR(totals.sgst)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between py-1 text-slate-600">
                  <span>IGST Output</span>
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
              {saving
                ? 'Saving...'
                : mode === 'invoice'
                  ? 'Save GST Invoice'
                  : 'Save Sales Order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
