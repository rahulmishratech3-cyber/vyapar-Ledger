import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import type { BusinessProfile } from '../types/ledger';

interface BankQrCodeProps {
  profile: Pick<
    BusinessProfile,
    'legalName' | 'bankAccountHolder' | 'bankName' | 'bankAccountNumber' | 'bankIfsc' | 'upiId'
  >;
  amount?: number;
  invoiceNumber?: string;
  size?: number;
  className?: string;
}

export function buildBankQrPayload(
  profile: Pick<
    BusinessProfile,
    'legalName' | 'bankAccountHolder' | 'bankName' | 'bankAccountNumber' | 'bankIfsc' | 'upiId'
  >,
  amount?: number,
  invoiceNumber?: string,
): { payload: string; mode: 'upi' | 'bank-ifsc' | 'text' | 'none' } {
  const payee = (profile.bankAccountHolder || profile.legalName || 'Merchant').trim();
  const upi = profile.upiId.trim();
  const acct = profile.bankAccountNumber.trim();
  const ifsc = profile.bankIfsc.trim().toUpperCase();

  const buildUpiUri = (pa: string) => {
    const params = new URLSearchParams();
    params.set('pa', pa);
    params.set('pn', payee);
    params.set('cu', 'INR');
    if (invoiceNumber) {
      params.set('tr', invoiceNumber);
      params.set('tn', `Invoice ${invoiceNumber}`);
    }
    if (typeof amount === 'number' && amount > 0) {
      params.set('am', amount.toFixed(2));
    }
    return `upi://pay?${params.toString()}`;
  };

  if (upi) {
    return { payload: buildUpiUri(upi), mode: 'upi' };
  }
  if (acct && ifsc) {
    return { payload: buildUpiUri(`${acct}@${ifsc}.ifsc.npci`), mode: 'bank-ifsc' };
  }
  if (acct || profile.bankName.trim()) {
    const lines = [
      `Payee: ${payee}`,
      profile.bankName.trim() ? `Bank: ${profile.bankName.trim()}` : '',
      acct ? `A/C No: ${acct}` : '',
      ifsc ? `IFSC: ${ifsc}` : '',
      invoiceNumber ? `Ref: ${invoiceNumber}` : '',
      typeof amount === 'number' && amount > 0 ? `Amount: INR ${amount.toFixed(2)}` : '',
    ].filter(Boolean);
    return { payload: lines.join('\n'), mode: 'text' };
  }
  return { payload: '', mode: 'none' };
}

export const BankQrCode: React.FC<BankQrCodeProps> = ({
  profile,
  amount,
  invoiceNumber,
  size = 112,
  className = '',
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  const { payload, mode } = useMemo(
    () => buildBankQrPayload(profile, amount, invoiceNumber),
    [profile, amount, invoiceNumber],
  );

  useEffect(() => {
    let cancelled = false;
    if (!payload) {
      setDataUrl('');
      return;
    }
    QRCode.toDataURL(payload, {
      width: size * 2,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [payload, size]);

  if (mode === 'none' || !dataUrl) {
    return null;
  }

  return (
    <img
      src={dataUrl}
      alt="Bank Payment QR Code"
      width={size}
      height={size}
      className={`block bg-white ${className}`}
    />
  );
};
