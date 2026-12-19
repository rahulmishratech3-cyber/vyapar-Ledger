import React, { useMemo, useState } from 'react';
import { CreditCard, FileSpreadsheet, FileText, Pencil, Plus, Receipt, Search, X } from 'lucide-react';
import { StatusText } from './StatusText';
import { normalizeSupplierKey } from '../utils/accountStatementPdf';
import {
  formatINR,
  getPurchaseTaxMode,
  round2,
  splitGstAmount,
  type PurchaseBill,
} from '../types/ledger';

interface PurchasesViewProps {
  purchases: PurchaseBill[];
  onNewPurchase: () => void;
  onEditPurchase: (purchase: PurchaseBill) => void;
  onRecordPayment: (purchaseId: string, amount: number) => Promise<void>;
  onOpenImport?: () => void;
  onOpenSupplierStatement?: (supplierKey?: string) => void;
}

const STATUS_TABS = ['All', 'Received', 'Partial', 'Paid', 'Draft'] as const;

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  purchases,
  onNewPurchase,
  onEditPurchase,
  onRecordPayment,
  onOpenImport,
  onOpenSupplierStatement,
}) => {
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_TABS)[number]>('All');
  const [gstRegionFilter, setGstRegionFilter] = useState<'all' | 'up' | 'other'>('all');
  const [search, setSearch] = useState('');
  const [payingBill, setPayingBill] = useState<PurchaseBill | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

  const filteredPurchases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((bill) => {
      if (statusFilter !== 'All' && bill.status !== statusFilter) return false;
      const effectiveTaxMode = getPurchaseTaxMode(bill.supplierStateCode, bill.supplierGstin);
      if (gstRegionFilter === 'up' && effectiveTaxMode !== 'INTRA_STATE') return false;
      if (gstRegionFilter === 'other' && effectiveTaxMode !== 'INTER_STATE') return false;
      if (!q) return true;
      return (
        bill.billNumber.toLowerCase().includes(q) ||
        bill.supplierName.toLowerCase().includes(q) ||
        bill.supplierGstin.toLowerCase().includes(q) ||
        bill.supplierStateName.toLowerCase().includes(q) ||
        (bill.items ?? []).some(
          (item) =>
            item.itemName.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q),
        )
      );
    });
  }, [purchases, statusFilter, gstRegionFilter, search]);

  const summary = useMemo(() => {
    const activeBills = purchases.filter((b) => b.status !== 'Draft');
    const totalPurchased = round2(activeBills.reduce((s, b) => s + b.grandTotal, 0));
    const totalItc = round2(
      activeBills.reduce((s, b) => s + b.cgstTotal + b.sgstTotal + b.igstTotal, 0),
    );
    const totalPayable = round2(
      activeBills.reduce((s, b) => s + Math.max(0, b.grandTotal - b.amountPaid), 0),
    );
    return {
      totalPurchased,
      totalItc,
      totalPayable,
      billCount: purchases.length,
    };
  }, [purchases]);

  const openPayModal = (bill: PurchaseBill) => {
    const remaining = round2(Math.max(0, bill.grandTotal - bill.amountPaid));
    setPayingBill(bill);
    setPayAmount(String(remaining));
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingBill) return;
    setSubmittingPay(true);
    try {
      await onRecordPayment(payingBill.id, Number(payAmount));
      setPayingBill(null);
    } finally {
      setSubmittingPay(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Total Purchases (Incl. GST)</div>
          <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900">
            {formatINR(summary.totalPurchased)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Input Tax Credit (GST ITC)</div>
          <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-blue-700">
            {formatINR(summary.totalItc)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Payables Pending</div>
          <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-amber-700">
            {formatINR(summary.totalPayable)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Purchase Bills</div>
          <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900">
            {summary.billCount}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-1">
            {STATUS_TABS.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={gstRegionFilter}
              onChange={(e) => setGstRegionFilter(e.target.value as 'all' | 'up' | 'other')}
              aria-label="Filter suppliers by GST region"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-700 focus:outline-none"
            >
              <option value="all">All Suppliers (UP &amp; Other)</option>
              <option value="up">Uttar Pradesh (CGST + SGST)</option>
              <option value="other">Other States (IGST)</option>
            </select>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search bill #, supplier, product..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-56 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>

            {onOpenSupplierStatement && (
              <button
                type="button"
                onClick={() => onOpenSupplierStatement()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <FileText className="h-3.5 w-3.5 text-blue-700" />
                Ledger PDF
              </button>
            )}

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
              onClick={onNewPurchase}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Purchase
            </button>
          </div>
        </div>

        {filteredPurchases.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <Receipt className="h-8 w-8 text-slate-300" />
            <div className="mt-2 text-sm font-medium text-slate-900">No purchase bills match</div>
            <p className="mt-1 text-xs text-slate-500">
              Record a supplier purchase bill to track GST Input Tax Credit and restock inventory.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-5 py-2.5 font-semibold">Bill #</th>
                  <th className="px-4 py-2.5 font-semibold">Supplier &amp; GSTIN</th>
                  <th className="px-4 py-2.5 font-semibold">Products</th>
                  <th className="px-4 py-2.5 font-semibold">Bill / Due Date</th>
                  <th className="px-4 py-2.5 font-semibold">Supply Origin</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Input GST</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Total</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Payable</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-5 py-2.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredPurchases.map((bill) => {
                  const balance = round2(Math.max(0, bill.grandTotal - bill.amountPaid));
                  const inputGst = round2(bill.cgstTotal + bill.sgstTotal + bill.igstTotal);
                  const billItems = bill.items ?? [];
                  const totalUnits = round2(billItems.reduce((s, x) => s + x.qty, 0));
                  const itemPreview =
                    billItems.length > 2
                      ? `${billItems[0].itemName}, ${billItems[1].itemName} +${billItems.length - 2} more`
                      : billItems.map((i) => i.itemName).join(', ');
                  const effectiveTaxMode = getPurchaseTaxMode(
                    bill.supplierStateCode,
                    bill.supplierGstin,
                  );
                  const taxSplit = splitGstAmount(inputGst, effectiveTaxMode);
                  return (
                    <tr key={bill.id} className="hover:bg-slate-50/80">
                      <td className="px-5 py-3 font-mono font-semibold text-slate-900">
                        {bill.billNumber}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{bill.supplierName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {bill.supplierGstin || 'Unregistered Supplier'}
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-[230px]">
                        <div className="font-medium text-slate-800 font-mono text-[11px] tabular-nums">
                          {billItems.length} {billItems.length === 1 ? 'product' : 'products'} ·{' '}
                          {totalUnits} units
                        </div>
                        {itemPreview && (
                          <div className="truncate text-[11px] text-slate-500" title={itemPreview}>
                            {itemPreview}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600 tabular-nums">
                        <div>{bill.billDate}</div>
                        <div className="text-slate-400">Due {bill.dueDate}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div>{bill.supplierStateName}</div>
                        <div
                          className={`text-[11px] font-medium ${
                            effectiveTaxMode === 'INTRA_STATE'
                              ? 'text-emerald-700'
                              : 'text-blue-700'
                          }`}
                        >
                          {effectiveTaxMode === 'INTRA_STATE' ? 'CGST + SGST' : 'IGST'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-blue-700">
                        <div>{formatINR(inputGst)}</div>
                        <div className="text-[10px] text-slate-500 whitespace-nowrap">
                          {effectiveTaxMode === 'INTRA_STATE'
                            ? `C ${formatINR(taxSplit.cgst)} · S ${formatINR(taxSplit.sgst)}`
                            : `IGST ${formatINR(taxSplit.igst)}`}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatINR(bill.grandTotal)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        {formatINR(balance)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText status={bill.status} />
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {onOpenSupplierStatement && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenSupplierStatement(
                                  normalizeSupplierKey(bill.supplierName, bill.supplierGstin),
                                )
                              }
                              title="Supplier Ledger Account Statement (PDF)"
                              className="rounded p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-700"
                            >
                              <FileText className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onEditPurchase(bill)}
                            title="Edit Purchase Bill"
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {bill.status !== 'Draft' && balance > 0 && (
                            <button
                              type="button"
                              onClick={() => openPayModal(bill)}
                              title="Record Supplier Payment"
                              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap"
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
      </div>

      {payingBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Pay Supplier Bill · {payingBill.billNumber}
              </h3>
              <button
                type="button"
                onClick={() => setPayingBill(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handlePaySubmit} className="space-y-4 p-5 text-xs">
              <div className="rounded-lg bg-slate-50 p-3 text-slate-700">
                Supplier: <strong>{payingBill.supplierName}</strong> · Balance Payable:{' '}
                <strong className="font-mono tabular-nums">
                  {formatINR(round2(Math.max(0, payingBill.grandTotal - payingBill.amountPaid)))}
                </strong>
              </div>
              <div>
                <label className="block font-medium text-slate-700">Payment Amount (₹)</label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  max={round2(Math.max(0, payingBill.grandTotal - payingBill.amountPaid))}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingBill(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPay}
                  className="rounded-lg bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {submittingPay ? 'Saving...' : 'Record Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
