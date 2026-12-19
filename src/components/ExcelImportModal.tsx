import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Layers,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { applyBackupTablesLocal } from '../local/sqliteDb';
import {
  buildExcelImportPreview,
  downloadExcelTemplate,
  ENTITY_META_MAP,
  IMPORT_ENTITIES,
  parseExcelOrCsvFile,
  type ExistingLedgerContext,
  type ImportEntityKey,
  type ParsedWorkbook,
} from '../utils/excelImport';
import type { SyncEntityTable } from '../types/ledger';

interface ExcelImportModalProps {
  initialEntity?: ImportEntityKey;
  existing: ExistingLedgerContext;
  onClose: () => void;
  onImported: (message: string) => void;
}

const TABLE_LABELS: Record<SyncEntityTable, string> = {
  business_profiles: 'Business Profile',
  customers: 'Customers',
  items: 'Inventory Items',
  sales_orders: 'Sales Orders',
  sales_order_items: 'Order Line Items',
  invoices: 'GST Invoices',
  invoice_items: 'Invoice Line Items',
  payments: 'Customer Payments',
  stock_movements: 'Stock Movements',
  purchases: 'Purchase Bills',
  purchase_items: 'Purchase Line Items',
  dispatches: 'Dispatch Records',
};

const ENTITY_OPTIONS: Array<{ key: ImportEntityKey; label: string }> = [
  { key: 'all', label: 'All Sheets (Workbook)' },
  ...IMPORT_ENTITIES.map((e) => ({ key: e.key, label: e.label })),
];

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  initialEntity = 'all',
  existing,
  onClose,
  onImported,
}) => {
  const [targetEntity, setTargetEntity] = useState<ImportEntityKey>(initialEntity);
  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);

  const [autoCreateCustomers, setAutoCreateCustomers] = useState(true);
  const [updateInvoicePaid, setUpdateInvoicePaid] = useState(true);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [confirmReplace, setConfirmReplace] = useState(false);

  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [doneSummary, setDoneSummary] = useState<{
    importedCount: number;
    counts: Partial<Record<SyncEntityTable, number>>;
    mode: 'merge' | 'replace';
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !importing) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [importing, onClose]);

  const preview = useMemo(() => {
    if (!workbook) return null;
    return buildExcelImportPreview(workbook, targetEntity, existing, {
      autoCreateCustomers,
      updateInvoicePaid,
    });
  }, [workbook, targetEntity, existing, autoCreateCustomers, updateInvoicePaid]);

  const activeMeta = targetEntity === 'all' ? null : ENTITY_META_MAP[targetEntity];

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setParseError(null);
    setImportError(null);
    setDoneSummary(null);
    setConfirmReplace(false);
    setParsing(true);
    try {
      const parsed = await parseExcelOrCsvFile(file);
      setWorkbook(parsed);
      // If user uploads a multi-sheet .xlsx while a single sheet was pre-selected, keep choice unless it has multiple sheets matching entities
      if (parsed.sheets.length > 1 && targetEntity !== 'all') {
        setTargetEntity('all');
      }
    } catch (err) {
      setWorkbook(null);
      setParseError(err instanceof Error ? err.message : 'Unable to read the uploaded file.');
    } finally {
      setParsing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    void handleFile(file);
  };

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true);
    setParseError(null);
    try {
      await downloadExcelTemplate(targetEntity);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Could not generate sample template.');
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleImport = async () => {
    if (!preview || preview.totalRecords === 0 || preview.errors.length > 0) return;
    if (mode === 'replace' && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }

    setImporting(true);
    setImportError(null);
    try {
      const importedCount = await applyBackupTablesLocal(preview.tables, mode, true);
      setDoneSummary({
        importedCount,
        counts: preview.counts,
        mode,
      });
      const label = activeMeta ? activeMeta.label : 'workbook data';
      onImported(
        `Imported ${importedCount.toLocaleString('en-IN')} record(s) from Excel (${label}).`,
      );
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to import records into ledger.');
    } finally {
      setImporting(false);
      setConfirmReplace(false);
    }
  };

  const countEntries = useMemo(() => {
    if (!preview) return [];
    return (Object.entries(preview.counts) as Array<[SyncEntityTable, number]>).filter(
      ([, n]) => n > 0,
    );
  }, [preview]);

  const doneCountEntries = useMemo(() => {
    if (!doneSummary) return [];
    return (Object.entries(doneSummary.counts) as Array<[SyncEntityTable, number]>).filter(
      ([, n]) => n > 0,
    );
  }, [doneSummary]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-import-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
              <FileSpreadsheet className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 id="excel-import-title" className="font-display text-sm font-semibold text-slate-900">
                Import from Excel / CSV
              </h2>
              <p className="text-xs text-slate-500">
                Bulk import customers, inventory, GST invoices, orders, payments, purchases, dispatches &amp; more.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            aria-label="Close Excel import modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {doneSummary ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-6 text-center space-y-4">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Import Complete — {doneSummary.importedCount.toLocaleString('en-IN')} Records Saved
                </h3>
                <p className="mt-1 text-xs text-slate-600">
                  {doneSummary.mode === 'replace'
                    ? 'Previous local ledger records were replaced with this import.'
                    : 'Records have been merged into your local ledger and queued for cloud sync.'}
                </p>
              </div>
              {doneCountEntries.length > 0 && (
                <div className="mx-auto grid max-w-2xl grid-cols-2 gap-2 text-left sm:grid-cols-3">
                  {doneCountEntries.map(([table, count]) => (
                    <div
                      key={table}
                      className="flex items-center justify-between rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs"
                    >
                      <span className="text-slate-600 truncate pr-2">{TABLE_LABELS[table]}</span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900">
                        {count.toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setDoneSummary(null);
                    setWorkbook(null);
                    setImportError(null);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                >
                  Import Another File
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
                >
                  Done — View Ledger
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Step 1: Entity Selector + Template Download */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-900">
                    1. Select Data Type to Import
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleDownloadTemplate()}
                    disabled={downloadingTemplate}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {downloadingTemplate ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" />
                    ) : (
                      <Download className="h-3.5 w-3.5 text-blue-700" />
                    )}
                    {targetEntity === 'all'
                      ? 'Download Full 9-Sheet Template (.xlsx)'
                      : `Download ${activeMeta?.label} Template (.xlsx)`}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                  {ENTITY_OPTIONS.map((opt) => {
                    const active = targetEntity === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          setTargetEntity(opt.key);
                          setImportError(null);
                          setConfirmReplace(false);
                        }}
                        className={`rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors truncate ${
                          active
                            ? 'border-blue-700 bg-blue-50 text-blue-800'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                        title={opt.label}
                      >
                        {opt.key === 'all' ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Layers className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">All Sheets</span>
                          </span>
                        ) : (
                          opt.label
                        )}
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px] text-slate-500">
                  {targetEntity === 'all'
                    ? 'Multi-sheet Excel mode automatically detects sheets named Customers, Inventory, Invoices, Sales Orders, Payments, Purchases, Dispatches, Stock Movements, and Business Profile.'
                    : `${activeMeta?.shortDesc} Required headers: ${activeMeta?.columns
                        .filter((c) => c.required)
                        .map((c) => c.header)
                        .join(', ')}.`}
                </p>
              </div>

              {/* Step 2: File Upload Dropzone */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-900">
                  2. Upload Spreadsheet (.xlsx or .csv)
                </div>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-7 text-center transition-colors ${
                    dragging
                      ? 'border-blue-600 bg-blue-50/70'
                      : workbook
                        ? 'border-emerald-300 bg-emerald-50/30 hover:bg-emerald-50/50'
                        : 'border-slate-300 bg-slate-50/70 hover:border-blue-400 hover:bg-slate-50'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                    className="hidden"
                    onChange={(e) => void handleFile(e.target.files?.[0])}
                  />
                  {parsing ? (
                    <>
                      <Loader2 className="h-7 w-7 animate-spin text-blue-700" />
                      <div className="mt-2 text-xs font-medium text-slate-800">
                        Reading spreadsheet...
                      </div>
                    </>
                  ) : workbook ? (
                    <>
                      <FileSpreadsheet className="h-7 w-7 text-emerald-600" />
                      <div className="mt-2 text-xs font-semibold text-slate-900">
                        {workbook.fileName}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {workbook.sheets.length} sheet{workbook.sheets.length === 1 ? '' : 's'} detected — click or drop another file to replace
                      </div>
                    </>
                  ) : (
                    <>
                      <Upload className="h-7 w-7 text-slate-400" />
                      <div className="mt-2 text-xs font-medium text-slate-800">
                        Click to choose an Excel (.xlsx) or CSV (.csv) file, or drag &amp; drop here
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        Supports Indian DD/MM/YYYY dates, Excel date cells, GSTIN state auto-detection, and multi-row invoice grouping (max 12 MB).
                      </div>
                    </>
                  )}
                </div>

                {parseError && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    <span>{parseError}</span>
                  </div>
                )}
              </div>

              {/* Step 3: Options & Mode */}
              <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-2">
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-slate-900">Import Options</div>
                  <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={autoCreateCustomers}
                      onChange={(e) => setAutoCreateCustomers(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                    />
                    <span>
                      Auto-create missing customers referenced in invoices, orders, or dispatches
                    </span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={updateInvoicePaid}
                      onChange={(e) => setUpdateInvoicePaid(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                    />
                    <span>
                      Update matching invoice paid balance &amp; status from imported payments
                    </span>
                  </label>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-900">Import Mode</div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('merge');
                        setConfirmReplace(false);
                      }}
                      className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                        mode === 'merge'
                          ? 'border-blue-700 bg-white text-slate-900 ring-1 ring-blue-700/20'
                          : 'border-slate-200 bg-white/70 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <div className="font-semibold">Merge Data</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">Keep existing &amp; add/update</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('replace')}
                      className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                        mode === 'replace'
                          ? 'border-red-600 bg-red-50/70 text-red-900 ring-1 ring-red-600/20'
                          : 'border-slate-200 bg-white/70 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <div className="font-semibold">Replace All</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">Clear entire local ledger</div>
                    </button>
                  </div>
                </div>
              </div>

              {mode === 'replace' && (
                <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                  <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <div>
                    <span className="font-semibold">Warning:</span> Replace All permanently clears
                    all existing local ledger tables (customers, items, invoices, orders, payments,
                    purchases, dispatches, stock movements, and profile) before importing this file.
                    {confirmReplace && (
                      <div className="mt-1 font-semibold">
                        Click &ldquo;Confirm Replace &amp; Import&rdquo; below to proceed.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Step 4: Live Preview */}
              {preview && (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        3. Validation &amp; Preview
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {preview.sheetsMatched.length} sheet
                        {preview.sheetsMatched.length === 1 ? '' : 's'} matched ·{' '}
                        <span className="font-mono font-semibold tabular-nums text-slate-800">
                          {preview.totalRecords.toLocaleString('en-IN')}
                        </span>{' '}
                        total records ready
                      </div>
                    </div>
                    {preview.totalRecords > 0 && preview.errors.length === 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setWorkbook(null);
                          setConfirmReplace(false);
                        }}
                        className="text-[11px] font-medium text-slate-500 hover:text-slate-800"
                      >
                        Clear File
                      </button>
                    )}
                  </div>

                  {preview.errors.length > 0 && (
                    <div className="space-y-1 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                      {preview.errors.map((err, i) => (
                        <div key={i} className="flex items-start gap-2">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
                          <span>{err}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {preview.warnings.length > 0 && (
                    <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
                      {preview.warnings.map((w, i) => (
                        <div key={i} className="flex items-start gap-2">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {preview.unmatchedSheets.length > 0 && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] text-slate-600">
                      Ignored unrecognized sheet(s):{' '}
                      <span className="font-medium text-slate-800">
                        {preview.unmatchedSheets.join(', ')}
                      </span>
                    </div>
                  )}

                  {countEntries.length > 0 && (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                      {countEntries.map(([table, count]) => (
                        <div
                          key={table}
                          className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                        >
                          <span className="text-slate-600 truncate pr-2">{TABLE_LABELS[table]}</span>
                          <span className="font-mono font-semibold tabular-nums text-slate-900">
                            {count.toLocaleString('en-IN')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {preview.samplePreview.length > 0 && (
                    <div className="space-y-3 pt-1">
                      {preview.samplePreview.slice(0, 4).map((sec) => (
                        <div
                          key={sec.entity}
                          className="overflow-hidden rounded-lg border border-slate-200"
                        >
                          <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-700">
                            {sec.label} — Sample Preview (first {sec.rows.length} row
                            {sec.rows.length === 1 ? '' : 's'})
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-left text-[11px]">
                              <thead>
                                <tr className="border-b border-slate-200 bg-white text-slate-500">
                                  {sec.headers.map((h) => (
                                    <th key={h} className="whitespace-nowrap px-3 py-1.5 font-medium">
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {sec.rows.map((r, rIdx) => (
                                  <tr key={rIdx} className="hover:bg-slate-50/70">
                                    {r.map((cell, cIdx) => (
                                      <td
                                        key={cIdx}
                                        className={`whitespace-nowrap px-3 py-1.5 text-slate-800 ${
                                          typeof cell === 'number' ? 'font-mono tabular-nums' : ''
                                        }`}
                                      >
                                        {typeof cell === 'number'
                                          ? cell.toLocaleString('en-IN')
                                          : String(cell)}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {importError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{importError}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {!doneSummary && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
            <div className="text-[11px] text-slate-500">
              Imported records save immediately offline and auto-sync when signed in.
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={importing}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  importing ||
                  parsing ||
                  !preview ||
                  preview.totalRecords === 0 ||
                  preview.errors.length > 0
                }
                onClick={() => void handleImport()}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium text-white disabled:opacity-45 ${
                  mode === 'replace' && confirmReplace
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-blue-700 hover:bg-blue-800'
                }`}
              >
                {importing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Importing...
                  </>
                ) : mode === 'replace' && confirmReplace ? (
                  <>
                    <Trash2 className="h-3.5 w-3.5" />
                    Confirm Replace &amp; Import
                  </>
                ) : (
                  <>
                    <Upload className="h-3.5 w-3.5" />
                    Import{' '}
                    {preview && preview.totalRecords > 0
                      ? `${preview.totalRecords.toLocaleString('en-IN')} Records`
                      : 'Records'}
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
