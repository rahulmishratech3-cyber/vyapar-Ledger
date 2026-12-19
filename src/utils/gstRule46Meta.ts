import { getStateName, type BusinessProfile, type Customer, type Invoice } from '../types/ledger';

const PROFILE_SIG_KEY = 'vyaparledger:rule46:profile_sig:v1';
const PROFILE_QR_KEY = 'vyaparledger:rule46:profile_payment_qr:v1';
const CUSTOMER_ADDR_KEY = 'vyaparledger:rule46:customer_addr:v1';
const INVOICE_META_KEY = 'vyaparledger:rule46:invoice_meta:v1';

export interface CustomerAddressMeta {
  addressLine: string;
  city: string;
  district: string;
  pinCode: string;
}

export interface InvoiceRule46Meta {
  isReverseCharge: boolean;
  irn: string;
  ackNo: string;
  ackDate: string;
  einvoiceQrDataUrl: string;
}

function readMap<T>(storageKey: string): Record<string, T> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, T>)
      : {};
  } catch {
    return {};
  }
}

function writeMap<T>(storageKey: string, map: Record<string, T>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // Ignore quota errors on optional local metadata
  }
}

export function getProfileSignature(profile?: BusinessProfile): string {
  if (!profile) return '';
  if (profile.signatureDataUrl) return profile.signatureDataUrl;
  const map = readMap<string>(PROFILE_SIG_KEY);
  return map[profile.id] ?? '';
}

export function saveProfileSignature(profileId: string, dataUrl: string): void {
  if (!profileId) return;
  const map = readMap<string>(PROFILE_SIG_KEY);
  if (dataUrl) {
    map[profileId] = dataUrl;
  } else {
    delete map[profileId];
  }
  writeMap(PROFILE_SIG_KEY, map);
}

export function getProfilePaymentQr(profile?: BusinessProfile): string {
  if (!profile) return '';
  if (profile.paymentQrDataUrl) return profile.paymentQrDataUrl;
  const map = readMap<string>(PROFILE_QR_KEY);
  return map[profile.id] ?? '';
}

export function saveProfilePaymentQr(profileId: string, dataUrl: string): void {
  if (!profileId) return;
  const map = readMap<string>(PROFILE_QR_KEY);
  if (dataUrl) {
    map[profileId] = dataUrl;
  } else {
    delete map[profileId];
  }
  writeMap(PROFILE_QR_KEY, map);
}

export function getCustomerAddressMeta(customer?: Customer): CustomerAddressMeta {
  const stored = customer?.id ? readMap<Partial<CustomerAddressMeta>>(CUSTOMER_ADDR_KEY)[customer.id] : undefined;
  return {
    addressLine: (customer?.addressLine ?? stored?.addressLine ?? '').trim(),
    city: (customer?.city ?? stored?.city ?? '').trim(),
    district: (customer?.district ?? stored?.district ?? '').trim(),
    pinCode: (customer?.pinCode ?? stored?.pinCode ?? '').trim(),
  };
}

export function saveCustomerAddressMeta(customerId: string, meta: Partial<CustomerAddressMeta>): void {
  if (!customerId) return;
  const map = readMap<CustomerAddressMeta>(CUSTOMER_ADDR_KEY);
  const cleaned: CustomerAddressMeta = {
    addressLine: (meta.addressLine ?? '').trim(),
    city: (meta.city ?? '').trim(),
    district: (meta.district ?? '').trim(),
    pinCode: (meta.pinCode ?? '').trim(),
  };
  if (cleaned.addressLine || cleaned.city || cleaned.district || cleaned.pinCode) {
    map[customerId] = cleaned;
  } else {
    delete map[customerId];
  }
  writeMap(CUSTOMER_ADDR_KEY, map);
}

export function getInvoiceRule46Meta(invoice?: Invoice): InvoiceRule46Meta {
  const stored = invoice?.id ? readMap<Partial<InvoiceRule46Meta>>(INVOICE_META_KEY)[invoice.id] : undefined;
  return {
    isReverseCharge: Boolean(invoice?.isReverseCharge ?? stored?.isReverseCharge ?? false),
    irn: (invoice?.irn ?? stored?.irn ?? '').trim(),
    ackNo: (invoice?.ackNo ?? stored?.ackNo ?? '').trim(),
    ackDate: (invoice?.ackDate ?? stored?.ackDate ?? '').trim(),
    einvoiceQrDataUrl: (invoice?.einvoiceQrDataUrl ?? stored?.einvoiceQrDataUrl ?? '').trim(),
  };
}

export function saveInvoiceRule46Meta(invoiceId: string, meta: Partial<InvoiceRule46Meta>): void {
  if (!invoiceId) return;
  const map = readMap<InvoiceRule46Meta>(INVOICE_META_KEY);
  const cleaned: InvoiceRule46Meta = {
    isReverseCharge: Boolean(meta.isReverseCharge),
    irn: (meta.irn ?? '').trim(),
    ackNo: (meta.ackNo ?? '').trim(),
    ackDate: (meta.ackDate ?? '').trim(),
    einvoiceQrDataUrl: (meta.einvoiceQrDataUrl ?? '').trim(),
  };
  if (
    cleaned.isReverseCharge ||
    cleaned.irn ||
    cleaned.ackNo ||
    cleaned.ackDate ||
    cleaned.einvoiceQrDataUrl
  ) {
    map[invoiceId] = cleaned;
  } else {
    delete map[invoiceId];
  }
  writeMap(INVOICE_META_KEY, map);
}

/**
 * Formats a customer's recipient address across multiple lines per GST Rule 46.
 * Falls back cleanly to the legacy single-line `billingAddress` if structured fields are empty.
 * Always includes State name and code.
 */
export function formatRecipientAddressLines(
  customer: Customer | undefined,
  fallbackStateName: string,
  fallbackStateCode: string,
): string[] {
  const meta = getCustomerAddressMeta(customer);
  const stateCode = customer?.stateCode || fallbackStateCode || '';
  const stateName = customer?.stateName || (stateCode ? getStateName(stateCode) : fallbackStateName);
  const stateWithCode = stateCode ? `${stateName} (${stateCode})` : stateName;

  const hasStructured = Boolean(meta.addressLine || meta.city || meta.district || meta.pinCode);
  const lines: string[] = [];

  if (hasStructured) {
    if (meta.addressLine) {
      for (const rawLine of meta.addressLine.split(/\r?\n/)) {
        const t = rawLine.trim();
        if (t) lines.push(t);
      }
    }
    const cityDist = [
      meta.city,
      meta.district && meta.district.toLowerCase() !== meta.city.toLowerCase()
        ? `Dist. ${meta.district}`
        : '',
    ]
      .filter(Boolean)
      .join(', ');
    if (cityDist) lines.push(cityDist);
    const statePin = [stateWithCode, meta.pinCode ? `PIN: ${meta.pinCode}` : '']
      .filter(Boolean)
      .join(' - ');
    if (statePin) lines.push(statePin);
  } else {
    const legacy = (customer?.billingAddress || '').trim();
    if (legacy) {
      for (const rawLine of legacy.split(/\r?\n/)) {
        const t = rawLine.trim();
        if (t) lines.push(t);
      }
    }
    if (stateWithCode) {
      lines.push(`State: ${stateWithCode}`);
    }
  }

  return lines;
}

/**
 * Calculates calendar day gap from invoiceDate to dueDate (YYYY-MM-DD).
 */
export function getPaymentTermsDays(invoiceDate: string, dueDate: string): number | null {
  if (!invoiceDate || !dueDate) return null;
  const start = Date.parse(`${invoiceDate.slice(0, 10)}T00:00:00Z`);
  const end = Date.parse(`${dueDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.max(0, Math.round((end - start) / 86400000));
}

/**
 * Ensures payment terms wording matches the invoice's actual due date gap
 * and fixes typos like "within in 20 days" -> "within X days".
 */
export function resolvePaymentTermsText(
  rawTerms: string,
  invoiceDate: string,
  dueDate: string,
): string {
  const days = getPaymentTermsDays(invoiceDate, dueDate);
  const trimmed = (rawTerms || '').trim();

  if (days === null) {
    // Still fix any duplicate "within in X days" typo even if dates are missing
    return trimmed.replace(/\bwithin\s+in\s+(\d+)\s+day(s)?\b/gi, (_, n, s) => `within ${n} day${s ?? ''}`);
  }

  const targetPhrase =
    days === 0 ? 'on receipt' : `within ${days} day${days === 1 ? '' : 's'}`;

  if (!trimmed) {
    return days === 0
      ? `Payment is due on receipt (${dueDate}).`
      : `Payment is due ${targetPhrase} from the invoice date (Due: ${dueDate}).`;
  }

  // Fix "within in 20 days", "within 20 days", "in 20 days", or "20 days from invoice"
  const withinPattern = /\bwithin(?:\s+in)?\s+\d+\s+days?\b/gi;
  if (withinPattern.test(trimmed)) {
    return trimmed.replace(withinPattern, targetPhrase);
  }

  return `${trimmed}\nPayment is due ${targetPhrase} (Due: ${dueDate}).`;
}

/**
 * Formats rate numbers cleanly (e.g. 9 -> "9%", 2.5 -> "2.5%").
 */
export function formatGstRatePct(rate: number): string {
  const rounded = Math.round((rate + Number.EPSILON) * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded}%`;
}

/**
 * Returns uniform CGST/SGST/IGST header label when all items share one GST rate,
 * or null when items have mixed rates (so per-row rates remain crystal clear).
 */
export function getUniformItemGstRate(invoice: Invoice): number | null {
  const rates = new Set((invoice.items ?? []).map((it) => it.gstRate));
  if (rates.size !== 1) return null;
  return Array.from(rates)[0];
}
