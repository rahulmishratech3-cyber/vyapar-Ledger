import React, { useMemo, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import {
  formatINR,
  round2,
  type BusinessProfile,
  type Customer,
  type InventoryItem,
  type Invoice,
  type PaymentRecord,
  type PurchaseBill,
} from '../types/ledger';
import {
  buildCustomerStatement,
  buildSupplierStatement,
  extractUniqueSuppliers,
  type StatementPartyType,
} from '../utils/accountStatementPdf';
import {
  buildGstr3bSummary,
  buildHsnSummary,
  downloadExcelCsv,
  exportGstr1SummaryCsv,
  exportGstr3bSummaryCsv,
} from '../utils/gstExports';

interface ReportsViewProps {
  invoices: Invoice[];
  purchases: PurchaseBill[];
  items: InventoryItem[];
  customers: Customer[];
  payments?: PaymentRecord[];
  profile: BusinessProfile;
  onOpenStatement?: (partyType: StatementPartyType, partyId?: string) => void;
  onNotify?: (message: string) => void;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  invoices,
  purchases,
  items,
  customers,
  payments = [],
  profile,
  onOpenStatement,
  onNotify,
}) => {
  const [reportTab, setReportTab] = useState<
    'gstr1' | 'gstr3b' | 'hsn' | 'inventory' | 'aging' | 'statements'
  >('gstr1');
  const [monthFilter, setMonthFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const handleMonthChange = (value: string) => {
    setMonthFilter(value);
    if (!value) {
      setFromDate('');
      setToDate('');
      return;
    }
    const [yearStr, monthStr] = value.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    if (Number.isFinite(year) && Number.isFinite(month) && month >= 1 && month <= 12) {
      const lastDay = new Date(year, month, 0).getDate();
      setFromDate(`${value}-01`);
      setToDate(`${value}-${String(lastDay).padStart(2, '0')}`);
    }
  };

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (fromDate && inv.invoiceDate < fromDate) return false;
      if (toDate && inv.invoiceDate > toDate) return false;
      return true;
    });
  }, [invoices, fromDate, toDate]);

  const filteredPurchases = useMemo(() => {
    return purchases.filter((pb) => {
      if (fromDate && pb.billDate < fromDate) return false;
      if (toDate && pb.billDate > toDate) return false;
      return true;
    });
  }, [purchases, fromDate, toDate]);

  const hsnRows = useMemo(() => buildHsnSummary(filteredInvoices), [filteredInvoices]);

  const gstr3b = useMemo(
    () => buildGstr3bSummary(filteredInvoices, filteredPurchases),
    [filteredInvoices, filteredPurchases],
  );

  const gstr1Totals = useMemo(() => {
    const b2bCount = filteredInvoices.filter((i) => (i.customerGstin || '').trim().length >= 15).length;
    const taxable = round2(
      filteredInvoices.reduce((s, i) => s + i.subtotal + (i.freightCharges || 0), 0),
    );
    const cgst = round2(filteredInvoices.reduce((s, i) => s + i.cgstTotal, 0));
    const sgst = round2(filteredInvoices.reduce((s, i) => s + i.sgstTotal, 0));
    const igst = round2(filteredInvoices.reduce((s, i) => s + i.igstTotal, 0));
    const total = round2(filteredInvoices.reduce((s, i) => s + i.grandTotal, 0));
    return { b2bCount, taxable, cgst, sgst, igst, total };
  }, [filteredInvoices]);

  const inventoryRows = useMemo(() => {
    return items
      .filter((i) => i.category !== 'Services')
      .map((i) => ({
        ...i,
        costValue: round2(i.stockQty * i.purchasePrice),
        retailValue: round2(i.stockQty * i.sellingPrice),
        needsReorder: i.stockQty <= i.reorderLevel,
      }));
  }, [items]);

  const agingRows = useMemo(() => {
    return customers.map((c) => {
      const custInvoices = filteredInvoices.filter((i) => i.customerId === c.id);
      const billed = round2(custInvoices.reduce((s, i) => s + i.grandTotal, 0));
      const paid = round2(custInvoices.reduce((s, i) => s + i.amountPaid, 0));
      const overdue = round2(
        custInvoices
          .filter((i) => i.status === 'Overdue')
          .reduce((s, i) => s + Math.max(0, i.grandTotal - i.amountPaid), 0),
      );
      return {
        customer: c,
        count: custInvoices.length,
        billed,
        paid,
        balance: round2(Math.max(0, billed - paid)),
        overdue,
      };
    });
  }, [customers, filteredInvoices]);

  const customerStatements = useMemo(() => {
    return customers.map((c) =>
      buildCustomerStatement({
        customer: c,
        invoices,
        payments,
        fromDate,
        toDate,
      }),
    );
  }, [customers, invoices, payments, fromDate, toDate]);

  const supplierStatements = useMemo(() => {
    return extractUniqueSuppliers(purchases).map((s) =>
      buildSupplierStatement({
        supplierKey: s.key,
        purchases,
        fromDate,
        toDate,
      }),
    );
  }, [purchases, fromDate, toDate]);

  const handleExportGstr1 = () => {
    const fileName = exportGstr1SummaryCsv({
      invoices: filteredInvoices,
      profile,
      fromDate,
      toDate,
    });
    onNotify?.(`Exported ${fileName}`);
  };

  const handleExportGstr3b = () => {
    const fileName = exportGstr3bSummaryCsv({
      invoices: filteredInvoices,
      purchases: filteredPurchases,
      profile,
      fromDate,
      toDate,
    });
    onNotify?.(`Exported ${fileName}`);
  };

  const handleExport = () => {
    if (reportTab === 'gstr1') {
      handleExportGstr1();
    } else if (reportTab === 'gstr3b') {
      handleExportGstr3b();
    } else if (reportTab === 'hsn') {
      downloadExcelCsv('hsn-tax-summary.csv', [
        ['HSN/SAC', 'Description', 'UQC', 'Qty', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax', 'Total Value'],
        ...hsnRows.map((r) => [
          r.hsn,
          r.description,
          r.unit,
          r.qty,
          r.taxable,
          r.cgst,
          r.sgst,
          r.igst,
          r.totalTax,
          r.totalValue,
        ]),
      ]);
      onNotify?.('Exported hsn-tax-summary.csv');
    } else if (reportTab === 'inventory') {
      downloadExcelCsv('inventory-valuation-report.csv', [
        ['SKU', 'Item Name', 'HSN', 'Category', 'Stock Qty', 'Unit', 'Purchase Rate', 'Cost Value', 'Retail Value', 'Reorder Level'],
        ...inventoryRows.map((i) => [
          i.sku,
          i.name,
          i.hsnSac,
          i.category,
          i.stockQty,
          i.unit,
          i.purchasePrice,
          i.costValue,
          i.retailValue,
          i.reorderLevel,
        ]),
      ]);
      onNotify?.('Exported inventory-valuation-report.csv');
    } else if (reportTab === 'statements') {
      downloadExcelCsv('ledger-account-statements-summary.csv', [
        ['Type', 'Party Name', 'GSTIN', 'Transactions', 'Opening Balance', 'Total Debit', 'Total Credit', 'Closing Balance'],
        ...customerStatements.map((s) => [
          'Customer',
          s.partyName,
          s.partyGstin || 'URD',
          s.entries.length,
          `${s.openingBalance}${s.openingBalanceSide ? ` ${s.openingBalanceSide}` : ''}`,
          s.totalDebit,
          s.totalCredit,
          `${s.closingBalance}${s.closingBalanceSide ? ` ${s.closingBalanceSide}` : ''}`,
        ]),
        ...supplierStatements.map((s) => [
          'Supplier',
          s.partyName,
          s.partyGstin || 'URD',
          s.entries.length,
          `${s.openingBalance}${s.openingBalanceSide ? ` ${s.openingBalanceSide}` : ''}`,
          s.totalDebit,
          s.totalCredit,
          `${s.closingBalance}${s.closingBalanceSide ? ` ${s.closingBalanceSide}` : ''}`,
        ]),
      ]);
      onNotify?.('Exported ledger-account-statements-summary.csv');
    } else {
      downloadExcelCsv('customer-receivables-aging.csv', [
        ['Customer', 'GSTIN', 'Invoices', 'Billed', 'Paid', 'Balance Due', 'Overdue'],
        ...agingRows.map((r) => [
          r.customer.companyName || r.customer.name,
          r.customer.gstin || 'URD',
          r.count,
          r.billed,
          r.paid,
          r.balance,
          r.overdue,
        ]),
      ]);
      onNotify?.('Exported customer-receivables-aging.csv');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">GST Return Summary Exports</h2>
          <p className="text-xs text-slate-500">
            Excel-ready UTF-8 CSV reports with B2B, B2C, HSN, Input Tax Credit, and Net Tax Payable
            summaries.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportGstr1}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5 text-blue-700" />
            GSTR-1 Summary CSV
          </button>
          <button
            type="button"
            onClick={handleExportGstr3b}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            GSTR-3B Summary CSV
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {[
              { id: 'gstr1', label: 'GSTR-1 Sales' },
              { id: 'gstr3b', label: 'GSTR-3B Summary' },
              { id: 'hsn', label: 'HSN Summary' },
              { id: 'inventory', label: 'Inventory Valuation' },
              { id: 'aging', label: 'Receivables Aging' },
              { id: 'statements', label: 'Ledger Statements (PDF)' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setReportTab(t.id as typeof reportTab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  reportTab === t.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {reportTab !== 'inventory' && (
              <>
                <input
                  type="month"
                  value={monthFilter}
                  onChange={(e) => handleMonthChange(e.target.value)}
                  aria-label="Return month"
                  title="Filter by GST return month"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800"
                />
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setMonthFilter('');
                    setFromDate(e.target.value);
                  }}
                  aria-label="From date"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800"
                />
                <span className="text-slate-400">to</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setMonthFilter('');
                    setToDate(e.target.value);
                  }}
                  aria-label="To date"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800"
                />
              </>
            )}
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-blue-700" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {reportTab === 'gstr1' && (
            <>
              <div className="grid grid-cols-2 gap-4 border-b border-slate-200 bg-slate-50/70 px-5 py-3 text-xs sm:grid-cols-5">
                <div>
                  <div className="text-slate-500">Invoices (B2B / Total)</div>
                  <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                    {gstr1Totals.b2bCount} / {filteredInvoices.length}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Taxable Value</div>
                  <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                    {formatINR(gstr1Totals.taxable)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">CGST + SGST</div>
                  <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                    {formatINR(round2(gstr1Totals.cgst + gstr1Totals.sgst))}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">IGST</div>
                  <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                    {formatINR(gstr1Totals.igst)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Invoice Total</div>
                  <div className="mt-0.5 font-mono font-semibold tabular-nums text-blue-700">
                    {formatINR(gstr1Totals.total)}
                  </div>
                </div>
              </div>
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-5 py-2.5 font-semibold">Invoice #</th>
                    <th className="px-4 py-2.5 font-semibold">Date</th>
                    <th className="px-4 py-2.5 font-semibold">Party &amp; GSTIN</th>
                    <th className="px-4 py-2.5 font-semibold">POS</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Taxable</th>
                    <th className="px-4 py-2.5 font-semibold text-right">CGST</th>
                    <th className="px-4 py-2.5 font-semibold text-right">SGST</th>
                    <th className="px-4 py-2.5 font-semibold text-right">IGST</th>
                    <th className="px-5 py-2.5 font-semibold text-right">Grand Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-5 py-12 text-center text-xs text-slate-400">
                        No GST invoices recorded for the selected period.
                      </td>
                    </tr>
                  ) : (
                    filteredInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-2.5 font-mono font-semibold text-slate-900">
                          {inv.invoiceNumber}
                        </td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-slate-600">
                          {inv.invoiceDate}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900">{inv.customerName}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {inv.customerGstin || 'B2C Unregistered'}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {inv.placeOfSupplyCode}-{inv.placeOfSupplyName}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          <div>{formatINR(round2(inv.subtotal + (inv.freightCharges || 0)))}</div>
                          {(inv.freightCharges || 0) > 0 && (
                            <div className="text-[10px] text-slate-500">
                              Incl. {formatINR(inv.freightCharges)} freight
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {formatINR(inv.cgstTotal)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {formatINR(inv.sgstTotal)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {formatINR(inv.igstTotal)}
                        </td>
                        <td className="px-5 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {formatINR(inv.grandTotal)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </>
          )}

          {reportTab === 'gstr3b' && (
            <div className="divide-y divide-slate-200 text-xs">
              <div className="grid grid-cols-1 gap-4 bg-slate-50/70 px-5 py-4 sm:grid-cols-4">
                <div>
                  <div className="text-slate-500">Output Tax Liability</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-slate-900">
                    {formatINR(round2(gstr3b.outwardIgst + gstr3b.outwardCgst + gstr3b.outwardSgst))}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Eligible ITC ({gstr3b.eligiblePurchaseCount} bills)</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-emerald-700">
                    {formatINR(round2(gstr3b.itcIgst + gstr3b.itcCgst + gstr3b.itcSgst))}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Net Tax Payable</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-amber-700">
                    {formatINR(gstr3b.netPayableTotal)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Excess ITC Carry-Forward</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-blue-700">
                    {formatINR(gstr3b.excessItcTotal)}
                  </div>
                </div>
              </div>

              <div className="p-5">
                <h3 className="text-xs font-semibold text-slate-900">
                  Table 3.1 — Outward Taxable Supplies
                </h3>
                <table className="mt-2.5 w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-4 py-2 font-semibold">Nature of Supplies</th>
                      <th className="px-4 py-2 font-semibold text-right">Taxable Value</th>
                      <th className="px-4 py-2 font-semibold text-right">IGST</th>
                      <th className="px-4 py-2 font-semibold text-right">CGST</th>
                      <th className="px-4 py-2 font-semibold text-right">SGST</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    <tr>
                      <td className="px-4 py-2.5 text-slate-800">
                        (a) Outward taxable supplies (other than zero/nil/exempt)
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatINR(gstr3b.outwardTaxable)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatINR(gstr3b.outwardIgst)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatINR(gstr3b.outwardCgst)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatINR(gstr3b.outwardSgst)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-slate-600">
                        Table 3.2 — Inter-state supplies to unregistered persons
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatINR(gstr3b.interStateUnregTaxable)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatINR(gstr3b.interStateUnregIgst)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-400">
                        —
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-400">
                        —
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="p-5">
                <h3 className="text-xs font-semibold text-slate-900">
                  Table 4 &amp; 6.1 — Eligible ITC &amp; Net Tax Payable
                </h3>
                <table className="mt-2.5 w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-4 py-2 font-semibold">Tax Head</th>
                      <th className="px-4 py-2 font-semibold text-right">Output Tax</th>
                      <th className="px-4 py-2 font-semibold text-right">Eligible ITC</th>
                      <th className="px-4 py-2 font-semibold text-right">Net Payable</th>
                      <th className="px-4 py-2 font-semibold text-right">Excess ITC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {[
                      {
                        label: 'Integrated Tax (IGST)',
                        out: gstr3b.outwardIgst,
                        itc: gstr3b.itcIgst,
                        pay: gstr3b.netPayableIgst,
                        exc: gstr3b.excessItcIgst,
                      },
                      {
                        label: 'Central Tax (CGST)',
                        out: gstr3b.outwardCgst,
                        itc: gstr3b.itcCgst,
                        pay: gstr3b.netPayableCgst,
                        exc: gstr3b.excessItcCgst,
                      },
                      {
                        label: 'State / UT Tax (SGST)',
                        out: gstr3b.outwardSgst,
                        itc: gstr3b.itcSgst,
                        pay: gstr3b.netPayableSgst,
                        exc: gstr3b.excessItcSgst,
                      },
                    ].map((row) => (
                      <tr key={row.label}>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{row.label}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {formatINR(row.out)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                          {formatINR(row.itc)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-amber-700">
                          {formatINR(row.pay)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-blue-700">
                          {formatINR(row.exc)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-3 text-[11px] text-slate-500">
                  Draft purchase bills are excluded from eligible ITC. Always reconcile with
                  GSTR-2B before filing on the GST portal.
                </p>
              </div>
            </div>
          )}

          {reportTab === 'hsn' && (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-5 py-2.5 font-semibold">HSN / SAC</th>
                  <th className="px-4 py-2.5 font-semibold">Sample Description</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Total Qty</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Taxable Value</th>
                  <th className="px-4 py-2.5 font-semibold text-right">CGST</th>
                  <th className="px-4 py-2.5 font-semibold text-right">SGST</th>
                  <th className="px-4 py-2.5 font-semibold text-right">IGST</th>
                  <th className="px-5 py-2.5 font-semibold text-right">Total GST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {hsnRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-5 py-12 text-center text-xs text-slate-400">
                      No HSN/SAC tax summary data available yet.
                    </td>
                  </tr>
                ) : (
                  hsnRows.map((r) => (
                    <tr key={r.hsn} className="hover:bg-slate-50/70">
                      <td className="px-5 py-2.5 font-mono font-semibold text-slate-900">{r.hsn}</td>
                      <td className="px-4 py-2.5 text-slate-700">{r.description}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.qty}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatINR(r.taxable)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatINR(r.cgst)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatINR(r.sgst)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatINR(r.igst)}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatINR(r.totalTax)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {reportTab === 'inventory' && (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-5 py-2.5 font-semibold">SKU</th>
                  <th className="px-4 py-2.5 font-semibold">Item Name</th>
                  <th className="px-4 py-2.5 font-semibold">HSN</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Qty On Hand</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Reorder At</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Cost Value</th>
                  <th className="px-5 py-2.5 font-semibold text-right">Retail Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {inventoryRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-xs text-slate-400">
                      No inventory products added yet.
                    </td>
                  </tr>
                ) : (
                  inventoryRows.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-2.5 font-mono font-medium text-slate-700">{item.sku}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{item.name}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">{item.hsnSac}</td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${
                          item.needsReorder ? 'text-amber-700' : 'text-slate-900'
                        }`}
                      >
                        {item.stockQty} {item.unit}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                        {item.reorderLevel}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatINR(item.costValue)}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatINR(item.retailValue)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {reportTab === 'aging' && (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-5 py-2.5 font-semibold">Customer</th>
                  <th className="px-4 py-2.5 font-semibold">GSTIN</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Invoices</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Total Billed</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Collected</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Balance Due</th>
                  <th className="px-5 py-2.5 font-semibold text-right">Overdue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {agingRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-xs text-slate-400">
                      No customer receivables recorded yet.
                    </td>
                  </tr>
                ) : (
                  agingRows.map((r) => (
                    <tr key={r.customer.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-2.5 font-medium text-slate-900">
                        {r.customer.companyName || r.customer.name}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">
                        {r.customer.gstin || 'Unregistered'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.count}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatINR(r.billed)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                        {formatINR(r.paid)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatINR(r.balance)}
                      </td>
                      <td
                        className={`px-5 py-2.5 text-right font-mono font-semibold tabular-nums ${
                          r.overdue > 0 ? 'text-red-700' : 'text-slate-500'
                        }`}
                      >
                        {formatINR(r.overdue)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {reportTab === 'statements' && (
            <div className="divide-y divide-slate-200 text-xs">
              <div className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900">
                      Customer Account Statements (Receivables)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Invoices appear as Debit and payments received as Credit with running Dr/Cr balance.
                    </p>
                  </div>
                </div>
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-4 py-2 font-semibold">Customer</th>
                      <th className="px-4 py-2 font-semibold">GSTIN</th>
                      <th className="px-4 py-2 font-semibold text-right">Entries</th>
                      <th className="px-4 py-2 font-semibold text-right">Debit</th>
                      <th className="px-4 py-2 font-semibold text-right">Credit</th>
                      <th className="px-4 py-2 font-semibold text-right">Closing Balance</th>
                      <th className="px-4 py-2 font-semibold text-right">Statement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {customerStatements.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                          No customers found.
                        </td>
                      </tr>
                    ) : (
                      customerStatements.map((s) => (
                        <tr key={s.partyId} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 font-medium text-slate-900">{s.partyName}</td>
                          <td className="px-4 py-2.5 font-mono text-slate-600">
                            {s.partyGstin || 'Unregistered'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {s.entries.length}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(s.totalDebit)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                            {formatINR(s.totalCredit)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                            {formatINR(s.closingBalance)}
                            {s.closingBalanceSide ? ` ${s.closingBalanceSide}` : ''}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {onOpenStatement && (
                              <button
                                type="button"
                                onClick={() => onOpenStatement('customer', s.partyId)}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap"
                              >
                                <FileText className="h-3 w-3" />
                                PDF Statement
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900">
                      Supplier Account Statements (Payables)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Purchase bills appear as Credit and payments made as Debit with running Cr/Dr balance.
                    </p>
                  </div>
                </div>
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-4 py-2 font-semibold">Supplier</th>
                      <th className="px-4 py-2 font-semibold">GSTIN</th>
                      <th className="px-4 py-2 font-semibold text-right">Entries</th>
                      <th className="px-4 py-2 font-semibold text-right">Debit</th>
                      <th className="px-4 py-2 font-semibold text-right">Credit</th>
                      <th className="px-4 py-2 font-semibold text-right">Closing Balance</th>
                      <th className="px-4 py-2 font-semibold text-right">Statement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {supplierStatements.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                          No suppliers found.
                        </td>
                      </tr>
                    ) : (
                      supplierStatements.map((s) => (
                        <tr key={s.partyId} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 font-medium text-slate-900">{s.partyName}</td>
                          <td className="px-4 py-2.5 font-mono text-slate-600">
                            {s.partyGstin || 'Unregistered'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {s.entries.length}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                            {formatINR(s.totalDebit)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(s.totalCredit)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                            {formatINR(s.closingBalance)}
                            {s.closingBalanceSide ? ` ${s.closingBalanceSide}` : ''}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {onOpenStatement && (
                              <button
                                type="button"
                                onClick={() => onOpenStatement('supplier', s.partyId)}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap"
                              >
                                <FileText className="h-3 w-3" />
                                PDF Statement
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
