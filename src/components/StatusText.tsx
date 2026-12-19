import React from 'react';

interface StatusTextProps {
  status: string;
}

const COLOR_MAP: Record<string, string> = {
  Paid: 'text-emerald-700 font-semibold',
  Invoiced: 'text-emerald-700 font-semibold',
  Dispatched: 'text-blue-700 font-semibold',
  Confirmed: 'text-blue-700 font-semibold',
  Sent: 'text-blue-700 font-medium',
  Received: 'text-blue-700 font-medium',
  Partial: 'text-amber-700 font-semibold',
  Packed: 'text-amber-700 font-medium',
  Overdue: 'text-red-700 font-semibold',
  Cancelled: 'text-slate-400 line-through',
  Draft: 'text-slate-500 font-medium',
  'Low Stock': 'text-amber-700 font-semibold',
  'Out of Stock': 'text-red-700 font-semibold',
  'In Stock': 'text-emerald-700 font-medium',
};

export const StatusText: React.FC<StatusTextProps> = ({ status }) => {
  const cls = COLOR_MAP[status] ?? 'text-slate-600 font-medium';
  return <span className={`text-xs whitespace-nowrap ${cls}`}>{status}</span>;
};
