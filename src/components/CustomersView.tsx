import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Pencil, Plus, Search, Truck, Users, X } from 'lucide-react';
import { newUuid } from '../local/sqliteDb';
import { getCustomerAddressMeta, saveCustomerAddressMeta } from '../utils/gstRule46Meta';
import {
  formatINR,
  getStateName,
  INDIAN_STATES,
  round2,
  type Customer,
  type DispatchRecord,
  type Invoice,
  type SalesOrder,
} from '../types/ledger';

interface CustomersViewProps {
  customers: Customer[];
  invoices: Invoice[];
  orders?: SalesOrder[];
  dispatches?: DispatchRecord[];
  onSaveCustomer: (c: Omit<Customer, 'updatedAt' | 'deletedAt' | 'version'>) => Promise<void>;
  onViewDispatches?: (customerId: string) => void;
  onOpenStatement?: (customerId: string) => void;
  onOpenImport?: () => void;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  customers,
  invoices,
  orders = [],
  dispatches = [],
  onSaveCustomer,
  onViewDispatches,
  onOpenStatement,
  onOpenImport,
}) => {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Customer | null>(null);
  const [showModal, setShowModal] = useState(false);

  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [gstin, setGstin] = useState('');
  const [stateCode, setStateCode] = useState('27');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [creditLimit, setCreditLimit] = useState('0');

  const ledgerByCustomer = useMemo(() => {
    const map = new Map<string, { billed: number; due: number; count: number }>();
    for (const inv of invoices) {
      const curr = map.get(inv.customerId) ?? { billed: 0, due: 0, count: 0 };
      curr.billed = round2(curr.billed + inv.grandTotal);
      curr.due = round2(curr.due + Math.max(0, inv.grandTotal - inv.amountPaid));
      curr.count += 1;
      map.set(inv.customerId, curr);
    }
    return map;
  }, [invoices]);

  const dispatchStatsByCustomer = useMemo(() => {
    const map = new Map<string, { ordered: number; dispatched: number; pending: number }>();
    for (const ord of orders) {
      if (ord.status === 'Cancelled') continue;
      const curr = map.get(ord.customerId) ?? { ordered: 0, dispatched: 0, pending: 0 };
      for (const oi of ord.items ?? []) {
        const lineDispatched = round2(
          dispatches
            .filter(
              (d) =>
                d.orderId === ord.id &&
                (d.orderItemId ? d.orderItemId === oi.id : d.itemId === oi.itemId),
            )
            .reduce((sum, d) => sum + d.dispatchedQty, 0),
        );
        curr.ordered = round2(curr.ordered + oi.qty);
        curr.dispatched = round2(curr.dispatched + lineDispatched);
        curr.pending = round2(curr.pending + Math.max(0, oi.qty - lineDispatched));
      }
      map.set(ord.customerId, curr);
    }
    for (const d of dispatches) {
      if (d.orderId) continue;
      const curr = map.get(d.customerId) ?? { ordered: 0, dispatched: 0, pending: 0 };
      const ordQty = round2(Math.max(d.orderedQty, d.dispatchedQty));
      curr.ordered = round2(curr.ordered + ordQty);
      curr.dispatched = round2(curr.dispatched + d.dispatchedQty);
      curr.pending = round2(curr.pending + Math.max(0, ordQty - d.dispatchedQty));
      map.set(d.customerId, curr);
    }
    return map;
  }, [orders, dispatches]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.companyName.toLowerCase().includes(q) ||
        c.gstin.toLowerCase().includes(q) ||
        c.stateName.toLowerCase().includes(q)
      );
    });
  }, [customers, search]);

  const openNew = () => {
    setEditing(null);
    setName('');
    setCompanyName('');
    setGstin('');
    setStateCode('09');
    setEmail('');
    setPhone('');
    setAddress('');
    setAddressLine('');
    setCity('');
    setDistrict('');
    setPinCode('');
    setCreditLimit('0');
    setShowModal(true);
  };

  const openEdit = (c: Customer) => {
    const addrMeta = getCustomerAddressMeta(c);
    setEditing(c);
    setName(c.name);
    setCompanyName(c.companyName);
    setGstin(c.gstin);
    setStateCode(c.stateCode);
    setEmail(c.email);
    setPhone(c.phone);
    setAddress(c.billingAddress);
    setAddressLine(addrMeta.addressLine);
    setCity(addrMeta.city);
    setDistrict(addrMeta.district);
    setPinCode(addrMeta.pinCode);
    setCreditLimit(String(c.creditLimit));
    setShowModal(true);
  };

  const handleGstinChange = (val: string) => {
    const clean = val.toUpperCase().replace(/\s+/g, '');
    setGstin(clean);
    if (clean.length >= 2) {
      const prefix = clean.slice(0, 2);
      if (INDIAN_STATES.some((s) => s.code === prefix)) {
        setStateCode(prefix);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const customerId = editing?.id || newUuid();
    const cleanAddrLine = addressLine.trim();
    const cleanCity = city.trim();
    const cleanDistrict = district.trim();
    const cleanPin = pinCode.trim();
    const stateName = getStateName(stateCode);

    const composedLegacy =
      address.trim() ||
      [
        cleanAddrLine,
        cleanCity,
        cleanDistrict && cleanDistrict.toLowerCase() !== cleanCity.toLowerCase()
          ? cleanDistrict
          : '',
        stateName,
        cleanPin,
      ]
        .filter(Boolean)
        .join(', ');

    saveCustomerAddressMeta(customerId, {
      addressLine: cleanAddrLine,
      city: cleanCity,
      district: cleanDistrict,
      pinCode: cleanPin,
    });

    await onSaveCustomer({
      id: customerId,
      name: name.trim(),
      companyName: companyName.trim(),
      gstin: gstin.trim(),
      stateCode,
      stateName,
      email: email.trim(),
      phone: phone.trim(),
      billingAddress: composedLegacy,
      creditLimit: Number(creditLimit) || 0,
    });
    setShowModal(false);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Customers &amp; GSTIN Directory</h2>
          <p className="text-xs text-slate-500">
            Manage B2B GSTINs, Place of Supply state codes, and receivable balances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search customer, GSTIN, state..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-60 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />
          </div>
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
            onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Customer
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-14 text-center">
          <Users className="h-8 w-8 text-slate-300" />
          <div className="mt-2 text-sm font-medium text-slate-900">No customers found</div>
          <p className="mt-1 text-xs text-slate-500">Add a customer to begin generating GST invoices.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-5 py-2.5 font-semibold">Company / Contact</th>
                <th className="px-4 py-2.5 font-semibold">GSTIN</th>
                <th className="px-4 py-2.5 font-semibold">Place of Supply</th>
                <th className="px-4 py-2.5 font-semibold">Phone / Email</th>
                <th className="px-4 py-2.5 font-semibold text-right">Billed</th>
                <th className="px-4 py-2.5 font-semibold text-right">Receivable</th>
                <th className="px-4 py-2.5 font-semibold text-right">Dispatched / Pending Qty</th>
                <th className="px-5 py-2.5 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((c) => {
                const stats = ledgerByCustomer.get(c.id) ?? { billed: 0, due: 0, count: 0 };
                const disp = dispatchStatsByCustomer.get(c.id) ?? {
                  ordered: 0,
                  dispatched: 0,
                  pending: 0,
                };
                return (
                  <tr key={c.id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{c.companyName || c.name}</div>
                      <div className="text-[11px] text-slate-500">Contact: {c.name}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700">
                      {c.gstin || 'Unregistered (B2C)'}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {c.stateName} ({c.stateCode})
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <div>{c.phone || '—'}</div>
                      <div className="text-[11px] text-slate-400">{c.email}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {formatINR(stats.billed)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                        stats.due > 0 ? 'text-amber-700' : 'text-slate-600'
                      }`}
                    >
                      {formatINR(stats.due)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {disp.ordered === 0 && disp.dispatched === 0 ? (
                        <span className="text-[11px] text-slate-400">No orders</span>
                      ) : (
                        <div>
                          <div className="text-[11px] text-slate-700">
                            {disp.dispatched} / {disp.ordered} sent
                          </div>
                          <div
                            className={`text-[11px] font-semibold ${
                              disp.pending > 0 ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {disp.pending > 0 ? `${disp.pending} pending` : '0 pending'}
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {onOpenStatement && (
                          <button
                            type="button"
                            onClick={() => onOpenStatement(c.id)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap"
                            title="View & Export Customer Ledger Statement PDF"
                          >
                            <FileText className="h-3 w-3 text-blue-700" />
                            Statement
                          </button>
                        )}
                        {onViewDispatches && (
                          <button
                            type="button"
                            onClick={() => onViewDispatches(c.id)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap"
                            title="View Dispatched & Pending Qty Records"
                          >
                            <Truck className="h-3 w-3" />
                            Records
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          title="Edit Customer"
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
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {editing ? 'Edit Customer' : 'Add New Customer'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4 p-5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700">Company / Trade Name</label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Company or trade name"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Primary Contact Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700">
                    GSTIN (Auto-detects State)
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    value={gstin}
                    onChange={(e) => handleGstinChange(e.target.value)}
                    placeholder="Leave blank for B2C"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Place of Supply State</label>
                  <select
                    value={stateCode}
                    onChange={(e) => setStateCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {INDIAN_STATES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} · {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700">Phone</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                <div className="font-semibold text-slate-800">Recipient Address (GST Rule 46)</div>
                <div>
                  <label className="block font-medium text-slate-700">Address Line (Street / Building / Area)</label>
                  <input
                    type="text"
                    placeholder="House/Plot No., Street, Locality"
                    value={addressLine}
                    onChange={(e) => setAddressLine(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700">City</label>
                    <input
                      type="text"
                      placeholder="City / Town"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700">District</label>
                    <input
                      type="text"
                      placeholder="District"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700">PIN Code</label>
                    <input
                      type="text"
                      maxLength={6}
                      placeholder="6-digit PIN"
                      value={pinCode}
                      onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-500">
                    Full Billing Address (Legacy / Fallback)
                  </label>
                  <textarea
                    rows={1}
                    placeholder="Used only if structured fields above are left blank"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700">Credit Limit (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800"
                >
                  Save Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
