import React, { useMemo, useState } from 'react';
import { ArrowUpDown, FileSpreadsheet, Package, Pencil, Plus, Search, X } from 'lucide-react';
import { StatusText } from './StatusText';
import {
  formatINR,
  GST_SLABS,
  round2,
  type InventoryItem,
  type StockMovement,
  type StockMovementType,
} from '../types/ledger';

interface InventoryViewProps {
  items: InventoryItem[];
  movements: StockMovement[];
  onSaveItem: (item: Omit<InventoryItem, 'updatedAt' | 'deletedAt' | 'version'>) => Promise<void>;
  onAdjustStock: (
    itemId: string,
    deltaQty: number,
    movementType: StockMovementType,
    note: string,
  ) => Promise<void>;
  onOpenImport?: (target: 'items' | 'stock_movements') => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  items,
  movements,
  onSaveItem,
  onAdjustStock,
  onOpenImport,
}) => {
  const [tab, setTab] = useState<'catalog' | 'ledger'>('catalog');
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low'>('all');
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [showItemModal, setShowItemModal] = useState(false);
  const [adjustingItem, setAdjustingItem] = useState<InventoryItem | null>(null);

  const [formSku, setFormSku] = useState('');
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formHsn, setFormHsn] = useState('');
  const [formUnit, setFormUnit] = useState('PCS');
  const [formPurchase, setFormPurchase] = useState('');
  const [formSelling, setFormSelling] = useState('');
  const [formGst, setFormGst] = useState(18);
  const [formStock, setFormStock] = useState('0');
  const [formReorder, setFormReorder] = useState('0');

  const [adjDelta, setAdjDelta] = useState('');
  const [adjType, setAdjType] = useState<StockMovementType>('RESTOCK');
  const [adjNote, setAdjNote] = useState('');

  const summary = useMemo(() => {
    const physicalItems = items.filter((i) => i.category !== 'Services');
    const costValue = round2(
      physicalItems.reduce((s, i) => s + i.stockQty * i.purchasePrice, 0),
    );
    const retailValue = round2(
      physicalItems.reduce((s, i) => s + i.stockQty * i.sellingPrice, 0),
    );
    const lowCount = physicalItems.filter((i) => i.stockQty <= i.reorderLevel).length;
    return {
      skuCount: items.length,
      costValue,
      retailValue,
      lowCount,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (stockFilter === 'low' && (i.category === 'Services' || i.stockQty > i.reorderLevel)) {
        return false;
      }
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        i.hsnSac.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q)
      );
    });
  }, [items, search, stockFilter]);

  const openNewItem = () => {
    setEditingItem(null);
    setFormSku('');
    setFormName('');
    setFormCategory('');
    setFormHsn('');
    setFormUnit('PCS');
    setFormPurchase('');
    setFormSelling('');
    setFormGst(18);
    setFormStock('0');
    setFormReorder('0');
    setShowItemModal(true);
  };

  const openEditItem = (item: InventoryItem) => {
    setEditingItem(item);
    setFormSku(item.sku);
    setFormName(item.name);
    setFormCategory(item.category);
    setFormHsn(item.hsnSac);
    setFormUnit(item.unit);
    setFormPurchase(String(item.purchasePrice));
    setFormSelling(String(item.sellingPrice));
    setFormGst(item.gstRate);
    setFormStock(String(item.stockQty));
    setFormReorder(String(item.reorderLevel));
    setShowItemModal(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveItem({
      id: editingItem?.id ?? '',
      sku: formSku.trim(),
      name: formName.trim(),
      category: formCategory.trim() || 'General',
      hsnSac: formHsn.trim(),
      unit: formUnit.trim() || 'PCS',
      purchasePrice: Number(formPurchase) || 0,
      sellingPrice: Number(formSelling) || 0,
      gstRate: Number(formGst),
      stockQty: Number(formStock) || 0,
      reorderLevel: Number(formReorder) || 0,
    });
    setShowItemModal(false);
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingItem) return;
    const val = Number(adjDelta);
    const signedDelta = adjType === 'RESTOCK' ? Math.abs(val) : val;
    await onAdjustStock(
      adjustingItem.id,
      signedDelta,
      adjType,
      adjNote || `${adjType} adjustment`,
    );
    setAdjustingItem(null);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Catalog SKUs</div>
          <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900">
            {summary.skuCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Stock Valuation (Cost)</div>
          <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900">
            {formatINR(summary.costValue)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Retail Stock Value</div>
          <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-blue-700">
            {formatINR(summary.retailValue)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Items Below Reorder Level</div>
          <div
            className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
              summary.lowCount > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {summary.lowCount}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setTab('catalog')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'catalog'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Item Catalog ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('ledger')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'ledger'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Stock Movements ({movements.length})
              </button>
            </div>

            {tab === 'catalog' && (
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setStockFilter('all')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    stockFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Items
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('low')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    stockFilter === 'low'
                      ? 'bg-white text-amber-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Low Stock ({summary.lowCount})
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {tab === 'catalog' && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search SKU, item, HSN..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-56 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                />
              </div>
            )}
            {onOpenImport && (
              <button
                type="button"
                onClick={() => onOpenImport(tab === 'ledger' ? 'stock_movements' : 'items')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                Import Excel
              </button>
            )}
            <button
              type="button"
              onClick={openNewItem}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Item / SKU
            </button>
          </div>
        </div>

        {tab === 'catalog' ? (
          filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <Package className="h-8 w-8 text-slate-300" />
              <div className="mt-2 text-sm font-medium text-slate-900">No items found</div>
              <p className="mt-1 text-xs text-slate-500">
                Add products with HSN codes and GST slabs to start billing.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-5 py-2.5 font-semibold">SKU</th>
                    <th className="px-4 py-2.5 font-semibold">Item Name &amp; Category</th>
                    <th className="px-4 py-2.5 font-semibold">HSN/SAC</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Purchase</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Selling</th>
                    <th className="px-4 py-2.5 font-semibold text-right">GST</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Stock On Hand</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-5 py-2.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredItems.map((item) => {
                    const statusLabel =
                      item.category === 'Services'
                        ? 'In Stock'
                        : item.stockQty <= 0
                          ? 'Out of Stock'
                          : item.stockQty <= item.reorderLevel
                            ? 'Low Stock'
                            : 'In Stock';
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/80">
                        <td className="px-5 py-3 font-mono font-medium text-slate-700">
                          {item.sku}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{item.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {item.category} · Unit: {item.unit}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600">{item.hsnSac}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                          {formatINR(item.purchasePrice)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {formatINR(item.sellingPrice)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                          {item.gstRate}%
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {item.category === 'Services' ? '—' : `${item.stockQty} ${item.unit}`}
                        </td>
                        <td className="px-4 py-3">
                          <StatusText status={statusLabel} />
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {item.category !== 'Services' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustingItem(item);
                                  setAdjDelta('');
                                  setAdjType('RESTOCK');
                                  setAdjNote('');
                                }}
                                title="Adjust Stock"
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <ArrowUpDown className="h-3 w-3" />
                                Stock
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditItem(item)}
                              title="Edit Item"
                              className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : movements.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <ArrowUpDown className="h-8 w-8 text-slate-300" />
            <div className="mt-2 text-sm font-medium text-slate-900">No stock movements yet</div>
            <p className="mt-1 text-xs text-slate-500">
              Stock changes from invoices, purchases, dispatches, and manual adjustments will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-5 py-2.5 font-semibold">Date</th>
                  <th className="px-4 py-2.5 font-semibold">SKU / Item</th>
                  <th className="px-4 py-2.5 font-semibold">Type</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Qty Delta</th>
                  <th className="px-4 py-2.5 font-semibold">Reference</th>
                  <th className="px-5 py-2.5 font-semibold">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {movements.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3 font-mono tabular-nums text-slate-600">
                      {m.movementDate}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{m.itemName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{m.sku}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                      {m.movementType}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                        m.deltaQty >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {m.deltaQty >= 0 ? `+${m.deltaQty}` : m.deltaQty}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      {m.referenceId || '—'}
                    </td>
                    <td className="px-5 py-3 text-slate-600">{m.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showItemModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingItem ? `Edit Item · ${editingItem.sku}` : 'Add New Catalog Item'}
              </h3>
              <button
                type="button"
                onClick={() => setShowItemModal(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveItem} className="space-y-4 p-5 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-medium text-slate-700">SKU Code</label>
                  <input
                    type="text"
                    required
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700">Item / Service Name</label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-medium text-slate-700">Category</label>
                  <input
                    type="text"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">HSN / SAC Code</label>
                  <input
                    type="text"
                    required
                    value={formHsn}
                    onChange={(e) => setFormHsn(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Unit</label>
                  <select
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="PCS">PCS</option>
                    <option value="BOX">BOX</option>
                    <option value="KG">KG</option>
                    <option value="MTR">MTR</option>
                    <option value="SET">SET</option>
                    <option value="HRS">HRS</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-medium text-slate-700">Purchase Price (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={formPurchase}
                    onChange={(e) => setFormPurchase(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Selling Price (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={formSelling}
                    onChange={(e) => setFormSelling(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">GST Slab (%)</label>
                  <select
                    value={formGst}
                    onChange={(e) => setFormGst(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
                  >
                    {GST_SLABS.map((g) => (
                      <option key={g} value={g}>
                        {g}% GST
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700">Current Stock Qty</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={formStock}
                    onChange={(e) => setFormStock(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Reorder Threshold</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={formReorder}
                    onChange={(e) => setFormReorder(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowItemModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800"
                >
                  Save Item
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {adjustingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Adjust Stock · {adjustingItem.sku}
              </h3>
              <button
                type="button"
                onClick={() => setAdjustingItem(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAdjustSubmit} className="space-y-4 p-5 text-xs">
              <div className="rounded-lg bg-slate-50 p-3 text-slate-700">
                <strong>{adjustingItem.name}</strong> · Current Stock:{' '}
                <span className="font-mono font-semibold">
                  {adjustingItem.stockQty} {adjustingItem.unit}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700">Movement Type</label>
                  <select
                    value={adjType}
                    onChange={(e) => setAdjType(e.target.value as StockMovementType)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="RESTOCK">Purchase Restock (+)</option>
                    <option value="ADJUSTMENT">Audit Adjustment (+/-)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Quantity Change</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={adjDelta}
                    onChange={(e) => setAdjDelta(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700">Reason / PO Reference</label>
                <input
                  type="text"
                  value={adjNote}
                  onChange={(e) => setAdjNote(e.target.value)}
                  placeholder="Reason or reference note"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustingItem(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800"
                >
                  Apply Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
