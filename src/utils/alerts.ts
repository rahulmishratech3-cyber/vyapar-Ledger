import {
  formatINR,
  round2,
  type BusinessProfile,
  type Customer,
  type InventoryItem,
  type Invoice,
} from '../types/ledger';

export interface LowStockAlert {
  item: InventoryItem;
  severity: 'out' | 'low';
  deficitQty: number;
  suggestedReorderQty: number;
  estimatedRestockCost: number;
}

export type ReminderBucket = 'overdue' | 'due-soon' | 'upcoming';

export interface PaymentReminder {
  invoice: Invoice;
  customer?: Customer;
  balanceDue: number;
  daysDelta: number; // positive = days overdue, 0 = due today, negative = days remaining
  bucket: ReminderBucket;
  dueLabel: string;
}

export function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function diffDays(fromIso: string, toIso: string): number {
  const from = new Date(`${fromIso.slice(0, 10)}T00:00:00Z`).getTime();
  const to = new Date(`${toIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(from) || Number.isNaN(to)) return 0;
  return Math.round((to - from) / (24 * 60 * 60 * 1000));
}

export function computeLowStockAlerts(items: InventoryItem[]): LowStockAlert[] {
  return items
    .filter((item) => item.category !== 'Services' && item.stockQty <= item.reorderLevel)
    .map((item): LowStockAlert => {
      const severity: 'out' | 'low' = item.stockQty <= 0 ? 'out' : 'low';
      const deficitQty = round2(Math.max(0, item.reorderLevel - item.stockQty));
      const targetLevel = item.reorderLevel > 0 ? item.reorderLevel * 2 : 10;
      const suggestedReorderQty = Math.max(1, Math.ceil(targetLevel - item.stockQty));
      const estimatedRestockCost = round2(suggestedReorderQty * (item.purchasePrice || 0));
      return {
        item,
        severity,
        deficitQty,
        suggestedReorderQty,
        estimatedRestockCost,
      };
    })
    .sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === 'out' ? -1 : 1;
      const aRatio = a.item.reorderLevel > 0 ? a.item.stockQty / a.item.reorderLevel : a.item.stockQty;
      const bRatio = b.item.reorderLevel > 0 ? b.item.stockQty / b.item.reorderLevel : b.item.stockQty;
      return aRatio - bRatio;
    });
}

export function computePaymentReminders(
  invoices: Invoice[],
  customers: Customer[],
  todayIso = getTodayIso(),
): PaymentReminder[] {
  const customerMap = new Map(customers.map((c) => [c.id, c]));

  return invoices
    .filter((inv) => {
      if (inv.status === 'Paid' || inv.status === 'Draft') return false;
      const balance = round2(inv.grandTotal - inv.amountPaid);
      return balance > 0;
    })
    .map((invoice): PaymentReminder => {
      const balanceDue = round2(Math.max(0, invoice.grandTotal - invoice.amountPaid));
      const daysDelta = invoice.dueDate ? diffDays(invoice.dueDate, todayIso) : 0;
      let bucket: ReminderBucket;
      let dueLabel: string;

      if (invoice.status === 'Overdue' || daysDelta > 0) {
        bucket = 'overdue';
        dueLabel = daysDelta > 0 ? `${daysDelta}d overdue` : 'Overdue';
      } else if (daysDelta >= -7) {
        bucket = 'due-soon';
        dueLabel = daysDelta === 0 ? 'Due today' : `Due in ${Math.abs(daysDelta)}d`;
      } else {
        bucket = 'upcoming';
        dueLabel = `Due in ${Math.abs(daysDelta)}d`;
      }

      return {
        invoice,
        customer: customerMap.get(invoice.customerId),
        balanceDue,
        daysDelta,
        bucket,
        dueLabel,
      };
    })
    .sort((a, b) => {
      const order: Record<ReminderBucket, number> = { overdue: 0, 'due-soon': 1, upcoming: 2 };
      if (order[a.bucket] !== order[b.bucket]) return order[a.bucket] - order[b.bucket];
      if (b.daysDelta !== a.daysDelta) return b.daysDelta - a.daysDelta;
      return b.balanceDue - a.balanceDue;
    });
}

export function buildPaymentReminderMessage(
  reminder: PaymentReminder,
  profile: BusinessProfile,
): string {
  const { invoice, balanceDue, dueLabel } = reminder;
  const firm = profile.tradeName || profile.legalName || 'Our Business';
  const bankDetails = [
    profile.bankName ? `Bank: ${profile.bankName}` : '',
    profile.bankAccountNumber ? `A/C: ${profile.bankAccountNumber}` : '',
    profile.bankIfsc ? `IFSC: ${profile.bankIfsc}` : '',
    profile.upiId ? `UPI: ${profile.upiId}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  return [
    `Namaste ${invoice.customerName},`,
    '',
    `Gentle payment reminder (${dueLabel}) for GST Invoice ${invoice.invoiceNumber} dated ${invoice.invoiceDate} from ${firm}.`,
    `Invoice Total: ${formatINR(invoice.grandTotal)}`,
    `Paid So Far: ${formatINR(invoice.amountPaid)}`,
    `Balance Due: ${formatINR(balanceDue)} (Due Date: ${invoice.dueDate})`,
    bankDetails ? `\nPayment Details:\n${bankDetails}` : '',
    '',
    `Kindly share the UTR/reference once transferred. Thank you!`,
    `— ${profile.legalName || firm}`,
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}
