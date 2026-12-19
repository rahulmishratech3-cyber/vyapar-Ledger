import React, { useMemo, useState } from 'react';
import { Calendar, Download, FileText, X } from 'lucide-react';
import {
  formatINR,
  type BusinessProfile,
  type Customer,
  type Invoice,
  type PaymentRecord,
  type PurchaseBill,
} from '../types/ledger';
import {
  buildCustomerStatement,
  buildSupplierStatement,
  downloadAccountStatementPdf,
  extractUniqueSuppliers,
  type StatementPartyType,
} from '../utils/accountStatementPdf';

interface AccountStatementModalProps {
  initialPartyType: StatementPartyType;
  initialPartyId?: string;
  profile: BusinessProfile;
  customers: Customer[];
  invoices: Invoice[];
  payments: PaymentRecord[];
  purchases: PurchaseBill[];
  onClose: () => void;
  onNotify?: (message: string) => void;
}

function getCurrentMonthRange(): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const lastDay = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, '0');
  return {
    from: `${y}-${mm}-01`,
    to: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function getCurrentFyRange(): { from: string; to: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const fyStart = month >= 4 ? year : year - 1;
  return {
    from: `${fyStart}-04-01`,
    to: `${fyStart + 1}-03-31`,
  };
}

function formatBal(amount: number, side: 'Dr' | 'Cr' | ''): string {
  if (!amount && !side) return formatINR(0);
  return `${formatINR(amount)}${side ? ` ${side}` : ''}`;
}

export const AccountStatementModal: React.FC<AccountStatementModalProps> = ({
  initialPartyType,
  initialPartyId = '',
  profile,
  customers,
  invoices,
  payments,
  purchases,
  onClose,
  onNotify,
}) => {
  const suppliers = useMemo(() => extractUniqueSuppliers(purchases), [purchases]);

  const [partyType, setPartyType] = useState<StatementPartyType>(initialPartyType);
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (initialPartyId) return initialPartyId;
    if (initialPartyType === 'customer') return customers[0]?.id ?? '';
    return suppliers[0]?.key ?? '';
  });
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [exporting, setExporting] = useState(false);

  const handleSwitchType = (next: StatementPartyType) => {
    setPartyType(next);
    if (next === 'customer') {
      setSelectedId(customers[0]?.id ?? '');
    } else {
      setSelectedId(suppliers[0]?.key ?? '');
    }
  };

  const statement = useMemo(() => {
    if (partyType === 'customer') {
      const customer = customers.find((c) => c.id === selectedId);
      if (!customer) return null;
      return buildCustomerStatement({
        customer,
        invoices,
        payments,
        fromDate,
        toDate,
      });
    }
    if (!selectedId) return null;
    return buildSupplierStatement({
      supplierKey: selectedId,
      purchases,
      fromDate,
      toDate,
    });
  }, [partyType, selectedId, customers, invoices, payments, purchases, fromDate, toDate]);

  const handleExportPdf = async () => {
    if (!statement) return;
    setExporting(true);
    try {
      const fileName = await downloadAccountStatementPdf(statement, profile);
      onNotify?.(`Exported ${fileName}`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="statement-modal-title"
    >
      <div className="my-auto flex w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <h2 id="statement-modal-title" className="text-sm font-semibold text-slate-900">
                Ledger Account Statement (PDF)
              </h2>
              <p className="text-[11px] text-slate-500">
                Preview debit, credit, and running balance before exporting a formatted A4 PDF.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!statement || exporting}
              onClick={() => void handleExportPdf()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? 'Generating PDF...' : 'Export Statement PDF'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close statement modal"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-3 text-xs">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block font-medium text-slate-600 mb-1">Account Type</label>
              <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => handleSwitchType('customer')}
                  className={`rounded-md px-3 py-1 font-medium transition-colors ${
                    partyType === 'customer'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Customer
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchType('supplier')}
                  className={`rounded-md px-3 py-1 font-medium transition-colors ${
                    partyType === 'supplier'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Supplier
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="statement-party-select" className="block font-medium text-slate-600 mb-1">
                {partyType === 'customer' ? 'Select Customer' : 'Select Supplier'}
              </label>
              <select
                id="statement-party-select"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="min-w-[220px] max-w-[300px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                {partyType === 'customer' ? (
                  customers.length === 0 ? (
                    <option value="">No customers found</option>
                  ) : (
                    customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.companyName || c.name}
                        {c.gstin ? ` (${c.gstin})` : ''}
                      </option>
                    ))
                  )
                ) : suppliers.length === 0 ? (
                  <option value="">No suppliers found</option>
                ) : (
                  suppliers.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.supplierName}
                      {s.supplierGstin ? ` (${s.supplierGstin})` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="block font-medium text-slate-600 mb-1">From</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">To</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              />
            </div>
            <div className="flex items-center gap-1 pb-0.5">
              <button
                type="button"
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                }}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                All
              </button>
              <button
                type="button"
                onClick={() => {
                  const r = getCurrentMonthRange();
                  setFromDate(r.from);
                  setToDate(r.to);
                }}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                Month
              </button>
              <button
                type="button"
                onClick={() => {
                  const r = getCurrentFyRange();
                  setFromDate(r.from);
                  setToDate(r.to);
                }}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                FY
              </button>
            </div>
          </div>
        </div>

        {/* Statement Preview Body */}
        <div className="max-h-[68vh] overflow-y-auto p-5 space-y-4">
          {!statement ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-xs text-slate-500">
              <Calendar className="h-7 w-7 text-slate-300 mb-2" />
              Select a {partyType} to view their account statement.
            </div>
          ) : (
            <>
              {/* Account Header + KPIs */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {statement.partyType === 'customer'
                      ? 'Customer Ledger (Accounts Receivable)'
                      : 'Supplier Ledger (Accounts Payable)'}
                  </div>
                  <div className="mt-0.5 text-base font-semibold text-slate-900">
                    {statement.partyName}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                    GSTIN: {statement.partyGstin || 'Unregistered'}
                    {statement.partyStateName
                      ? ` · ${statement.partyStateName}${statement.partyStateCode ? ` (${statement.partyStateCode})` : ''}`
                      : ''}
                  </div>
                </div>
                <div className="text-right text-[11px] text-slate-500">
                  <div>
                    Period:{' '}
                    <span className="font-mono text-slate-800">
                      {fromDate || toDate
                        ? `${fromDate || 'Beginning'} to ${toDate || 'Today'}`
                        : 'All Recorded Dates'}
                    </span>
                  </div>
                  {statement.draftCountExcluded > 0 && (
                    <div className="mt-0.5 text-amber-700">
                      {statement.draftCountExcluded} draft{' '}
                      {statement.draftCountExcluded === 1 ? 'record' : 'records'} excluded
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                  <div className="text-[10.5px] font-medium text-slate-500">Opening Balance</div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {formatBal(statement.openingBalance, statement.openingBalanceSide)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
                  <div className="text-[10.5px] font-medium text-slate-500">Total Debit</div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {formatINR(statement.totalDebit)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
                  <div className="text-[10.5px] font-medium text-slate-500">Total Credit</div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {formatINR(statement.totalCredit)}
                  </div>
                </div>
                <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2.5">
                  <div className="text-[10.5px] font-medium text-blue-800">Closing Balance</div>
                  <div className="mt-1 font-mono text-sm font-bold tabular-nums text-blue-900">
                    {formatBal(statement.closingBalance, statement.closingBalanceSide)}
                  </div>
                </div>
              </div>

              {/* Ledger Table */}
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">Date</th>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">Voucher / Ref</th>
                      <th className="px-3 py-2 font-semibold">Particulars</th>
                      <th className="px-3 py-2 font-semibold text-right whitespace-nowrap">Debit</th>
                      <th className="px-3 py-2 font-semibold text-right whitespace-nowrap">Credit</th>
                      <th className="px-3 py-2 font-semibold text-right whitespace-nowrap">
                        Running Balance
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    <tr className="bg-slate-100/80 font-semibold text-slate-800">
                      <td className="px-3 py-2 font-mono tabular-nums">{fromDate || '—'}</td>
                      <td className="px-3 py-2 font-mono">Opening</td>
                      <td className="px-3 py-2">Opening Balance brought forward</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {statement.openingBalanceSide === 'Dr'
                          ? formatINR(statement.openingBalance)
                          : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {statement.openingBalanceSide === 'Cr'
                          ? formatINR(statement.openingBalance)
                          : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatBal(statement.openingBalance, statement.openingBalanceSide)}
                      </td>
                    </tr>

                    {statement.entries.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                          No transactions recorded in the selected date range.
                        </td>
                      </tr>
                    ) : (
                      statement.entries.map((entry, idx) => (
                        <tr
                          key={`${entry.date}-${entry.ref}-${idx}`}
                          className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}
                        >
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {entry.date}
                          </td>
                          <td className="px-3 py-2 font-mono font-medium text-slate-900 whitespace-nowrap">
                            {entry.ref}
                          </td>
                          <td className="px-3 py-2 text-slate-700">{entry.particulars}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            {entry.debit > 0 ? formatINR(entry.debit) : '—'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            {entry.credit > 0 ? formatINR(entry.credit) : '—'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                            {formatBal(entry.runningBalance, entry.balanceSide)}
                          </td>
                        </tr>
                      ))
                    )}

                    <tr className="bg-slate-100/90 font-bold text-slate-900">
                      <td className="px-3 py-2 font-mono tabular-nums">
                        {toDate || new Date().toISOString().slice(0, 10)}
                      </td>
                      <td className="px-3 py-2 font-mono">Closing</td>
                      <td className="px-3 py-2">Period Totals &amp; Closing Balance</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatINR(statement.totalDebit)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatINR(statement.totalCredit)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-blue-800 whitespace-nowrap">
                        {formatBal(statement.closingBalance, statement.closingBalanceSide)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <p className="text-[11px] text-slate-500">
                {statement.partyType === 'customer'
                  ? 'Dr = Receivable from Customer · Cr = Advance / Excess Payment received.'
                  : 'Cr = Payable to Supplier · Dr = Advance / Excess Payment made.'}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
