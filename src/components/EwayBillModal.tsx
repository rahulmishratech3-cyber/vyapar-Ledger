import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, Truck, X } from 'lucide-react';
import {
  formatINR,
  round2,
  type BusinessProfile,
  type Customer,
  type Invoice,
} from '../types/ledger';

interface EwayBillModalProps {
  invoice: Invoice;
  profile: BusinessProfile;
  customer?: Customer;
  onClose: () => void;
  onNotify?: (message: string) => void;
}

interface EwayBillDraft {
  subSupplyType: 'Supply' | 'Export' | 'Job Work' | 'SKD/CKD/Lots' | 'Others';
  fromPincode: string;
  toPincode: string;
  transMode: '1' | '2' | '3' | '4';
  transDistance: string;
  transporterName: string;
  transporterId: string;
  transDocNo: string;
  transDocDate: string;
  vehicleNo: string;
  vehicleType: 'R' | 'O';
}

function extractPincode(address?: string): string {
  if (!address) return '';
  const match = address.match(/\b[1-9][0-9]{5}\b/);
  return match ? match[0] : '';
}

function formatDateDDMMYYYY(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export const EwayBillModal: React.FC<EwayBillModalProps> = ({
  invoice,
  profile,
  customer,
  onClose,
  onNotify,
}) => {
  const storageKey = `vyaparledger_ewb_${invoice.id}`;

  const [draft, setDraft] = useState<EwayBillDraft>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        return JSON.parse(raw) as EwayBillDraft;
      }
    } catch {
      // Ignore storage read errors
    }
    return {
      subSupplyType: 'Supply',
      fromPincode: extractPincode(profile.address),
      toPincode: extractPincode(customer?.billingAddress),
      transMode: '1',
      transDistance: '',
      transporterName: '',
      transporterId: '',
      transDocNo: '',
      transDocDate: invoice.invoiceDate,
      vehicleNo: invoice.vehicleNumber || '',
      vehicleType: 'R',
    };
  });

  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isMandatory = invoice.grandTotal > 50000;

  const mainHsn = useMemo(() => {
    const sorted = [...(invoice.items ?? [])].sort(
      (a, b) => b.taxableValue - a.taxableValue,
    );
    return sorted[0]?.hsnSac || '';
  }, [invoice]);

  const validityDays = useMemo(() => {
    const km = Math.max(1, Number(draft.transDistance) || 1);
    const step = draft.vehicleType === 'O' ? 20 : 200;
    return Math.max(1, Math.ceil(km / step));
  }, [draft.transDistance, draft.vehicleType]);

  const updateField = <K extends keyof EwayBillDraft>(key: K, value: EwayBillDraft[K]) => {
    setDraft((prev) => {
      const next = { ...prev, [key]: value };
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  };

  const validateBeforeExport = (): boolean => {
    setError(null);
    if (!/^[1-9][0-9]{5}$/.test(draft.fromPincode.trim())) {
      setError('Enter a valid 6-digit Dispatch Pincode.');
      return false;
    }
    if (!/^[1-9][0-9]{5}$/.test(draft.toPincode.trim())) {
      setError('Enter a valid 6-digit Delivery Pincode.');
      return false;
    }
    const km = Number(draft.transDistance);
    if (!Number.isFinite(km) || km <= 0) {
      setError('Enter approximate transport distance in km (> 0).');
      return false;
    }
    if (draft.transMode === '1' && !draft.vehicleNo.trim() && !draft.transDocNo.trim()) {
      setError('For Road transport, provide either Vehicle Number or LR / Transporter Doc No.');
      return false;
    }
    return true;
  };

  const buildNicJsonPayload = () => {
    const subTypeCodeMap: Record<EwayBillDraft['subSupplyType'], number> = {
      Supply: 1,
      Export: 3,
      'Job Work': 4,
      'SKD/CKD/Lots': 5,
      Others: 8,
    };

    return {
      version: '1.0.0423',
      billLists: [
        {
          userGstin: profile.gstin || 'URP',
          supplyType: 'O',
          subSupplyType: subTypeCodeMap[draft.subSupplyType],
          docType: 'INV',
          docNo: invoice.invoiceNumber,
          docDate: formatDateDDMMYYYY(invoice.invoiceDate),
          transType: 1,
          fromGstin: profile.gstin || 'URP',
          fromTrdName: profile.legalName,
          fromAddr1: profile.address,
          fromPlace: profile.stateName,
          fromPincode: Number(draft.fromPincode),
          fromStateCode: Number(profile.stateCode),
          actualFromStateCode: Number(profile.stateCode),
          toGstin: invoice.customerGstin || 'URP',
          toTrdName: invoice.customerName,
          toAddr1: customer?.billingAddress || invoice.placeOfSupplyName,
          toPlace: invoice.placeOfSupplyName,
          toPincode: Number(draft.toPincode),
          toStateCode: Number(invoice.placeOfSupplyCode),
          actualToStateCode: Number(invoice.placeOfSupplyCode),
          totalValue: round2(invoice.subtotal),
          cgstValue: round2(invoice.cgstTotal),
          sgstValue: round2(invoice.sgstTotal),
          igstValue: round2(invoice.igstTotal),
          cessValue: 0,
          totInvValue: round2(invoice.grandTotal),
          mainHsnCode: Number(mainHsn) || 0,
          transMode: Number(draft.transMode),
          transDistance: Math.round(Number(draft.transDistance) || 0),
          transporterName: draft.transporterName.trim(),
          transporterId: draft.transporterId.trim().toUpperCase(),
          transDocNo: draft.transDocNo.trim(),
          transDocDate: draft.transDocDate ? formatDateDDMMYYYY(draft.transDocDate) : '',
          vehicleNo: draft.vehicleNo.trim().toUpperCase().replace(/\s+/g, ''),
          vehicleType: draft.vehicleType,
          itemList: (invoice.items ?? []).map((item, index) => ({
            itemNo: index + 1,
            productName: item.itemName,
            productDesc: item.sku,
            hsnCode: Number(item.hsnSac) || Number(mainHsn) || 0,
            quantity: item.qty,
            qtyUnit: item.unit,
            taxableAmount: round2(item.taxableValue),
            sgstRate: invoice.taxMode === 'INTRA_STATE' ? round2(item.gstRate / 2) : 0,
            cgstRate: invoice.taxMode === 'INTRA_STATE' ? round2(item.gstRate / 2) : 0,
            igstRate: invoice.taxMode === 'INTER_STATE' ? item.gstRate : 0,
            cessRate: 0,
          })),
        },
      ],
    };
  };

  const handleDownloadJson = () => {
    if (!validateBeforeExport()) return;
    const payload = buildNicJsonPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ewaybill-${invoice.invoiceNumber}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.(`Downloaded NIC E-Way Bill JSON for ${invoice.invoiceNumber}.`);
  };

  const handleCopySummary = async () => {
    if (!validateBeforeExport()) return;
    const modeLabel: Record<EwayBillDraft['transMode'], string> = {
      '1': 'Road',
      '2': 'Rail',
      '3': 'Air',
      '4': 'Ship',
    };
    const lines = [
      `E-WAY BILL PORTAL SUMMARY — ${invoice.invoiceNumber}`,
      `Supply Type: Outward (${draft.subSupplyType}) | Doc Type: Tax Invoice`,
      `Doc No: ${invoice.invoiceNumber} | Doc Date: ${formatDateDDMMYYYY(invoice.invoiceDate)}`,
      `From: ${profile.legalName} (GSTIN: ${profile.gstin || 'URP'}, PIN: ${draft.fromPincode}, State: ${profile.stateCode})`,
      `To: ${invoice.customerName} (GSTIN: ${invoice.customerGstin || 'URP'}, PIN: ${draft.toPincode}, State: ${invoice.placeOfSupplyCode})`,
      `Taxable: ${formatINR(invoice.subtotal)} | CGST: ${formatINR(invoice.cgstTotal)} | SGST: ${formatINR(invoice.sgstTotal)} | IGST: ${formatINR(invoice.igstTotal)} | Total: ${formatINR(invoice.grandTotal)}`,
      `Main HSN: ${mainHsn}`,
      `Transport Mode: ${modeLabel[draft.transMode]} | Distance: ${draft.transDistance} km | Est. Validity: ${validityDays} day(s)`,
      `Transporter: ${draft.transporterName || '-'} (${draft.transporterId || '-'})`,
      `Vehicle No: ${draft.vehicleNo.toUpperCase() || '-'} (${draft.vehicleType === 'O' ? 'ODC' : 'Regular'}) | LR/Doc: ${draft.transDocNo || '-'}`,
    ];
    await navigator.clipboard.writeText(lines.join('\n'));
    setCopied(true);
    onNotify?.('Copied E-Way Bill Part-A & Part-B summary to clipboard.');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Truck className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                E-Way Bill Generator · {invoice.invoiceNumber}
              </h2>
              <p className="text-xs text-slate-500">
                Prepare NIC E-Way Bill JSON &amp; Part-A / Part-B details per CGST Rule 138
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

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-xs">
          <div
            className={`rounded-lg border px-4 py-3 flex flex-wrap items-center justify-between gap-2 ${
              isMandatory
                ? 'border-blue-200 bg-blue-50/70 text-slate-800'
                : 'border-amber-200 bg-amber-50/70 text-amber-900'
            }`}
          >
            <div>
              <span className="font-semibold">
                {isMandatory
                  ? 'Mandatory E-Way Bill Consignment (Exceeds ₹50,000)'
                  : 'Consignment ≤ ₹50,000 (Optional unless specified)'}
              </span>
              <span className="ml-2 text-slate-600">
                Invoice Total:{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {formatINR(invoice.grandTotal)}
                </strong>
              </span>
            </div>
            <span className="font-mono text-[11px] font-medium text-slate-700">
              Est. Rule 138 Validity: {validityDays} day{validityDays === 1 ? '' : 's'}
            </span>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 font-medium text-red-700">
              {error}
            </div>
          )}

          {/* Part A: Auto-filled Consignment Details */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-900">
                Part A — Consignment &amp; Invoice Details
              </h3>
              <span className="font-mono text-[11px] text-slate-500">
                Main HSN: {mainHsn} · {invoice.taxMode === 'INTRA_STATE' ? 'Intra-State' : 'Inter-State'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-slate-200 bg-white p-3 space-y-1">
                <div className="text-[11px] font-semibold text-slate-500">From (Consignor)</div>
                <div className="font-medium text-slate-900">{profile.legalName}</div>
                <div className="font-mono text-slate-600">
                  GSTIN: {profile.gstin || 'URP'} · State: {profile.stateCode}
                </div>
                <div className="pt-1.5">
                  <label className="block text-[11px] font-medium text-slate-600">
                    Dispatch Pincode *
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={draft.fromPincode}
                    onChange={(e) => updateField('fromPincode', e.target.value)}
                    className="mt-1 w-32 rounded border border-slate-300 px-2.5 py-1 font-mono text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="rounded-md border border-slate-200 bg-white p-3 space-y-1">
                <div className="text-[11px] font-semibold text-slate-500">To (Consignee)</div>
                <div className="font-medium text-slate-900">{invoice.customerName}</div>
                <div className="font-mono text-slate-600">
                  GSTIN: {invoice.customerGstin || 'URP'} · State: {invoice.placeOfSupplyCode}
                </div>
                <div className="pt-1.5">
                  <label className="block text-[11px] font-medium text-slate-600">
                    Delivery Pincode *
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={draft.toPincode}
                    onChange={(e) => updateField('toPincode', e.target.value)}
                    className="mt-1 w-32 rounded border border-slate-300 px-2.5 py-1 font-mono text-xs text-slate-900"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 pt-1 font-mono tabular-nums">
              <div>
                <div className="text-[11px] font-sans text-slate-500">Taxable Value</div>
                <div className="font-semibold text-slate-900">{formatINR(invoice.subtotal)}</div>
              </div>
              <div>
                <div className="text-[11px] font-sans text-slate-500">CGST + SGST</div>
                <div className="font-semibold text-slate-900">
                  {formatINR(invoice.cgstTotal + invoice.sgstTotal)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-sans text-slate-500">IGST</div>
                <div className="font-semibold text-slate-900">{formatINR(invoice.igstTotal)}</div>
              </div>
              <div>
                <div className="text-[11px] font-sans text-slate-500">Total Consignment</div>
                <div className="font-bold text-slate-900">{formatINR(invoice.grandTotal)}</div>
              </div>
            </div>
          </div>

          {/* Part B: Transporter & Vehicle */}
          <div className="space-y-4">
            <h3 className="text-xs font-semibold text-slate-900">
              Part B — Transport &amp; Vehicle Details
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block font-medium text-slate-700">Sub-Supply Type</label>
                <select
                  value={draft.subSupplyType}
                  onChange={(e) =>
                    updateField('subSupplyType', e.target.value as EwayBillDraft['subSupplyType'])
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  <option value="Supply">Supply (Sale)</option>
                  <option value="Export">Export</option>
                  <option value="Job Work">Job Work</option>
                  <option value="SKD/CKD/Lots">SKD / CKD / Lots</option>
                  <option value="Others">Others</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700">Transport Mode</label>
                <select
                  value={draft.transMode}
                  onChange={(e) =>
                    updateField('transMode', e.target.value as EwayBillDraft['transMode'])
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  <option value="1">1 — Road</option>
                  <option value="2">2 — Rail</option>
                  <option value="3">3 — Air</option>
                  <option value="4">4 — Ship</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700">Approx. Distance (km) *</label>
                <input
                  type="number"
                  min="1"
                  max="4000"
                  value={draft.transDistance}
                  onChange={(e) => updateField('transDistance', e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block font-medium text-slate-700">Transporter Name</label>
                <input
                  type="text"
                  placeholder="Transporter / logistics company name"
                  value={draft.transporterName}
                  onChange={(e) => updateField('transporterName', e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700">
                  Transporter ID (GSTIN / TRANSIN)
                </label>
                <input
                  type="text"
                  maxLength={15}
                  placeholder="15-character ID"
                  value={draft.transporterId}
                  onChange={(e) => updateField('transporterId', e.target.value.toUpperCase())}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div>
                <label className="block font-medium text-slate-700">Vehicle Number</label>
                <input
                  type="text"
                  placeholder="MH12AB1234"
                  value={draft.vehicleNo}
                  onChange={(e) => updateField('vehicleNo', e.target.value.toUpperCase())}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700">Vehicle Type</label>
                <select
                  value={draft.vehicleType}
                  onChange={(e) =>
                    updateField('vehicleType', e.target.value as EwayBillDraft['vehicleType'])
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  <option value="R">Regular (200 km/day)</option>
                  <option value="O">ODC (20 km/day)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700">LR / Transport Doc #</label>
                <input
                  type="text"
                  placeholder="LR-88291"
                  value={draft.transDocNo}
                  onChange={(e) => updateField('transDocNo', e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700">Transport Doc Date</label>
                <input
                  type="date"
                  value={draft.transDocDate}
                  onChange={(e) => updateField('transDocDate', e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-6 py-4">
          <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
            <FileCode2 className="h-3.5 w-3.5 text-slate-400" />
            <span>NIC E-Way Bill Bulk JSON Schema v1.0.0423</span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Copied Summary
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Portal Summary
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
            >
              <Download className="h-3.5 w-3.5" />
              Download E-Way Bill JSON
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
