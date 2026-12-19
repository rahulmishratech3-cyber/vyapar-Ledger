import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  formatINR,
  round2,
  type Customer,
  type InventoryItem,
  type Invoice,
} from '../types/ledger';

interface ReportsViewProps {
  invoices: Invoice[];
  items: InventoryItem[];
  customers: Customer[];
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (val: string | number) => {
    const s = String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join(
    '\n',
  );
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const ReportsView: React.FC<ReportsViewProps> = ({ invoices, items, customers }) => {
  const [reportTab, setReportTab] = useState<'gstr1' | 'hsn' | 'inventory' | 'aging'>('gstr1');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (fromDate && inv.invoiceDate < fromDate) return false;
      if (toDate && inv.invoiceDate > toDate) return false;
      return true;
    });
  }, [invoices, fromDate, toDate]);

  const hsnRows = useMemo(() => {
    const map = new Map<
      string,
      {
        hsn: string;
        description: string;
        qty: number;
        taxable: number;
        cgst: number;
        sgst: number;
        igst: number;
        totalTax: number;
      }
    >();
    for (const inv of filteredInvoices) {
      for (const line of inv.items ?? []) {
        const key = line.hsnSac || 'UNSPEC';
        const curr = map.get(key) ?? {
          hsn: key,
          description: line.itemName,
          qty: 0,
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalTax: 0,
        };
        curr.qty = round2(curr.qty + line.qty);
        curr.taxable = round2(curr.taxable + line.taxableValue);
        curr.cgst = round2(curr.cgst + line.cgstAmount);
        curr.sgst = round2(curr.sgst + line.sgstAmount);
        curr.igst = round2(curr.igst + line.igstAmount);
        curr.totalTax = round2(curr.cgst + curr.sgst + curr.igst);
        map.set(key, curr);
      }
      const freight = round2(inv.freightCharges || 0);
      if (freight > 0) {
        const rate = inv.freightGstRate ?? 18;
        const gst = round2((freight * rate) / 100);
        const fCgst = inv.taxMode === 'INTRA_STATE' ? round2(gst / 2) : 0;
        const fSgst = inv.taxMode === 'INTRA_STATE' ? round2(gst - fCgst) : 0;
        const fIgst = inv.taxMode === 'INTER_STATE' ? gst : 0;
        const curr = map.get('9965') ?? {
          hsn: '9965',
          description: 'Freight & Forwarding Charges',
          qty: 0,
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalTax: 0,
        };
        curr.qty = round2(curr.qty + 1);
        curr.taxable = round2(curr.taxable + freight);
        curr.cgst = round2(curr.cgst + fCgst);
        curr.sgst = round2(curr.sgst + fSgst);
        curr.igst = round2(curr.igst + fIgst);
        curr.totalTax = round2(curr.cgst + curr.sgst + curr.igst);
        map.set('9965', curr);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.taxable - a.taxable);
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

  const handleExport = () => {
    if (reportTab === 'gstr1') {
      downloadCsv(
        'gstr1-sales-register.csv',
        [
          'Invoice Number',
          'Date',
          'Customer',
          'GSTIN',
          'Place of Supply',
          'Supply Type',
          'Taxable Value',
          'Freight Charges',
          'CGST',
          'SGST',
          'IGST',
          'Invoice Total',
        ],
        filteredInvoices.map((i) => [
          i.invoiceNumber,
          i.invoiceDate,
          i.customerName,
          i.customerGstin || 'URD',
          `${i.placeOfSupplyCode}-${i.placeOfSupplyName}`,
          i.taxMode,
          round2(i.subtotal + (i.freightCharges || 0)),
          i.freightCharges || 0,
          i.cgstTotal,
          i.sgstTotal,
          i.igstTotal,
          i.grandTotal,
        ]),
      );
    } else if (reportTab === 'hsn') {
      downloadCsv(
        'hsn-tax-summary.csv',
        ['HSN/SAC', 'Qty', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax'],
        hsnRows.map((r) => [r.hsn, r.qty, r.taxable, r.cgst, r.sgst, r.igst, r.totalTax]),
      );
    } else if (reportTab === 'inventory') {
      downloadCsv(
        'inventory-valuation-report.csv',
        [
          'SKU',
          'Item Name',
          'HSN',
          'Category',
          'Stock Qty',
          'Unit',
          'Purchase Rate',
          'Cost Value',
          'Retail Value',
          'Reorder Level',
        ],
        inventoryRows.map((i) => [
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
      );
    } else {
      downloadCsv(
        'customer-receivables-aging.csv',
        ['Customer', 'GSTIN', 'Invoices', 'Billed', 'Paid', 'Balance Due', 'Overdue'],
        agingRows.map((r) => [
          r.customer.companyName || r.customer.name,
          r.customer.gstin || 'URD',
          r.count,
          r.billed,
          r.paid,
          r.balance,
          r.overdue,
        ]),
      );
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {[
            { id: 'gstr1', label: 'GSTR-1 Sales Register' },
            { id: 'hsn', label: 'HSN Summary' },
            { id: 'inventory', label: 'Inventory Valuation' },
            { id: 'aging', label: 'Receivables Aging' },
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

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          {reportTab !== 'inventory' && (
            <>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="From date"
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800"
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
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
      </div>
    </div>
  );
};
