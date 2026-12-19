import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  CloudDownload,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  KeyRound,
  Landmark,
  LogIn,
  LogOut,
  Mail,
  QrCode,
  RefreshCw,
  Stamp,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { BankQrCode } from './BankQrCode';
import { DatabaseBackupModal } from './DatabaseBackupModal';
import {
  DEFAULT_LOGIN_EMAIL,
  formatFirebaseAuthError,
  hasPasswordProvider,
  sendPasswordReset,
  setOrUpdateAccountPassword,
} from '../lib/firebase';
import {
  getProfilePaymentQr,
  getProfileSignature,
  saveProfilePaymentQr,
  saveProfileSignature,
} from '../utils/gstRule46Meta';
import {
  getStateName,
  INDIAN_STATES,
  type BusinessProfile,
  type SyncWorkspaceInfo,
} from '../types/ledger';

interface SettingsSyncViewProps {
  profile: BusinessProfile;
  user: User | null;
  workspaces: SyncWorkspaceInfo[];
  activeWorkspaceId: string | null;
  pendingSyncCount: number;
  lastSyncedAt: string | null;
  syncing: boolean;
  onSaveProfile: (
    p: Omit<BusinessProfile, 'updatedAt' | 'deletedAt' | 'version'>,
  ) => Promise<void>;
  onSignIn: () => Promise<void>;
  onOpenEmailLogin?: (mode?: 'signin' | 'setup') => void;
  onSignOut: () => Promise<void>;
  onSyncNow: (workspaceId?: string) => Promise<void>;
  onSelectWorkspace: (workspaceId: string) => Promise<void>;
  onJoinWorkspace: (inviteCode: string) => Promise<void>;
  onDownloadBackup: () => void;
  onBackupRestored: (message: string, opts?: { skipAutoSync?: boolean }) => void;
  onResetLocalData: () => Promise<void>;
  onOpenExcelImport?: (target?: 'all') => void;
}

async function compressLogoFile(file: File): Promise<string> {
  if (file.type === 'image/svg+xml') {
    const text = await file.text();
    return `data:image/svg+xml;utf8,${encodeURIComponent(text)}`;
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read logo image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 280;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png', 0.9));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

async function compressQrFile(file: File): Promise<string> {
  if (file.type === 'image/svg+xml') {
    const text = await file.text();
    return `data:image/svg+xml;utf8,${encodeURIComponent(text)}`;
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read QR code image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid QR code image file.'));
      img.onload = () => {
        const maxDim = 600;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || maxDim) * scale));
        const h = Math.max(1, Math.round((img.height || maxDim) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const SettingsSyncView: React.FC<SettingsSyncViewProps> = ({
  profile,
  user,
  workspaces,
  activeWorkspaceId,
  pendingSyncCount,
  lastSyncedAt,
  syncing,
  onSaveProfile,
  onSignIn,
  onOpenEmailLogin,
  onSignOut,
  onSyncNow,
  onSelectWorkspace,
  onJoinWorkspace,
  onDownloadBackup,
  onBackupRestored,
  onResetLocalData,
  onOpenExcelImport,
}) => {
  const [legalName, setLegalName] = useState(profile.legalName);
  const [tradeName, setTradeName] = useState(profile.tradeName);
  const [gstin, setGstin] = useState(profile.gstin);
  const [stateCode, setStateCode] = useState(profile.stateCode);
  const [address, setAddress] = useState(profile.address);
  const [phone, setPhone] = useState(profile.phone);
  const [email, setEmail] = useState(profile.email);
  const [invoicePrefix, setInvoicePrefix] = useState(profile.invoicePrefix);
  const [orderPrefix, setOrderPrefix] = useState(profile.orderPrefix);
  const [termsNotes, setTermsNotes] = useState(profile.termsNotes);

  const [bankAccountHolder, setBankAccountHolder] = useState(profile.bankAccountHolder);
  const [bankName, setBankName] = useState(profile.bankName);
  const [bankAccountNumber, setBankAccountNumber] = useState(profile.bankAccountNumber);
  const [bankIfsc, setBankIfsc] = useState(profile.bankIfsc);
  const [bankBranch, setBankBranch] = useState(profile.bankBranch);
  const [upiId, setUpiId] = useState(profile.upiId);
  const [paymentQrDataUrl, setPaymentQrDataUrl] = useState(() => getProfilePaymentQr(profile));

  const [logoDataUrl, setLogoDataUrl] = useState(profile.logoDataUrl);
  const [watermarkText, setWatermarkText] = useState(profile.watermarkText);
  const [signatureDataUrl, setSignatureDataUrl] = useState(() => getProfileSignature(profile));

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingBank, setSavingBank] = useState(false);
  const [savingBranding, setSavingBranding] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [sigError, setSigError] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrDirty, setQrDirty] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sigInputRef = useRef<HTMLInputElement | null>(null);
  const qrInputRef = useRef<HTMLInputElement | null>(null);

  const [showPasswordPanel, setShowPasswordPanel] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [inviteInput, setInviteInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resettingData, setResettingData] = useState(false);
  const [backupModalTab, setBackupModalTab] = useState<'file' | 'external' | 'export' | null>(null);

  useEffect(() => {
    setLegalName(profile.legalName);
    setTradeName(profile.tradeName);
    setGstin(profile.gstin);
    setStateCode(profile.stateCode);
    setAddress(profile.address);
    setPhone(profile.phone);
    setEmail(profile.email);
    setInvoicePrefix(profile.invoicePrefix);
    setOrderPrefix(profile.orderPrefix);
    setTermsNotes(profile.termsNotes);
    setBankAccountHolder(profile.bankAccountHolder);
    setBankName(profile.bankName);
    setBankAccountNumber(profile.bankAccountNumber);
    setBankIfsc(profile.bankIfsc);
    setBankBranch(profile.bankBranch);
    setUpiId(profile.upiId);
    setPaymentQrDataUrl(getProfilePaymentQr(profile));
    setQrDirty(false);
    setLogoDataUrl(profile.logoDataUrl);
    setWatermarkText(profile.watermarkText);
    setSignatureDataUrl(getProfileSignature(profile));
  }, [profile]);

  const activeWs =
    workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0] ?? null;

  const buildCurrentPayload = (
    overrides: Partial<Omit<BusinessProfile, 'updatedAt' | 'deletedAt' | 'version'>> = {},
  ): Omit<BusinessProfile, 'updatedAt' | 'deletedAt' | 'version'> => ({
    id: profile.id,
    legalName: legalName.trim(),
    tradeName: tradeName.trim(),
    gstin: gstin.trim().toUpperCase(),
    stateCode,
    stateName: getStateName(stateCode),
    address: address.trim(),
    phone: phone.trim(),
    email: email.trim(),
    invoicePrefix: invoicePrefix.trim() || 'INV',
    orderPrefix: orderPrefix.trim() || 'SO',
    termsNotes: termsNotes.trim(),
    bankAccountHolder: bankAccountHolder.trim(),
    bankName: bankName.trim(),
    bankAccountNumber: bankAccountNumber.trim(),
    bankIfsc: bankIfsc.trim().toUpperCase(),
    bankBranch: bankBranch.trim(),
    upiId: upiId.trim(),
    logoDataUrl,
    watermarkText: watermarkText.trim(),
    ...overrides,
  });

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await onSaveProfile(buildCurrentPayload());
    } finally {
      setSavingProfile(false);
    }
  };

  const handleBankSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBank(true);
    try {
      saveProfilePaymentQr(profile.id, paymentQrDataUrl);
      setQrDirty(false);
      await onSaveProfile(buildCurrentPayload());
    } finally {
      setSavingBank(false);
    }
  };

  const handleBrandingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBranding(true);
    try {
      saveProfileSignature(profile.id, signatureDataUrl);
      await onSaveProfile(buildCurrentPayload());
    } finally {
      setSavingBranding(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError(null);
    if (file.size > 3 * 1024 * 1024) {
      setLogoError('Please choose an image smaller than 3 MB.');
      return;
    }
    try {
      const dataUrl = await compressLogoFile(file);
      setLogoDataUrl(dataUrl);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Unable to process logo image.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSignatureUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSigError(null);
    if (file.size > 3 * 1024 * 1024) {
      setSigError('Please choose a signature/stamp image smaller than 3 MB.');
      return;
    }
    try {
      const dataUrl = await compressLogoFile(file);
      setSignatureDataUrl(dataUrl);
    } catch (err) {
      setSigError(err instanceof Error ? err.message : 'Unable to process signature image.');
    } finally {
      e.target.value = '';
    }
  };

  const handlePaymentQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQrError(null);
    const allowedTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
    if (!allowedTypes.has(file.type)) {
      setQrError('Please upload a PNG, JPG, WebP, or SVG image.');
      e.target.value = '';
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setQrError('Please choose a BHIM UPI QR image smaller than 3 MB.');
      e.target.value = '';
      return;
    }
    try {
      const dataUrl = await compressQrFile(file);
      setPaymentQrDataUrl(dataUrl);
      setQrDirty(true);
    } catch (err) {
      setQrError(err instanceof Error ? err.message : 'Unable to process QR code image.');
    } finally {
      e.target.value = '';
    }
  };

  const handleAccountPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setPasswordMsg(null);
    if (newPassword.length < 8) {
      setPasswordMsg({ type: 'err', text: 'Password must be at least 8 characters long.' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordMsg({ type: 'err', text: 'Passwords do not match.' });
      return;
    }
    setSavingPassword(true);
    try {
      const result = await setOrUpdateAccountPassword(user, newPassword);
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordMsg({
        type: 'ok',
        text:
          result === 'linked'
            ? `Password set for ${user.email}. You can now sign in with Email & Password or Google.`
            : 'Account password updated successfully.',
      });
    } catch (err) {
      setPasswordMsg({ type: 'err', text: formatFirebaseAuthError(err) });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSendResetEmail = async () => {
    if (!user?.email) return;
    setPasswordMsg(null);
    setSavingPassword(true);
    try {
      await sendPasswordReset(user.email);
      setPasswordMsg({
        type: 'ok',
        text: `Password reset email sent to ${user.email}.`,
      });
    } catch (err) {
      setPasswordMsg({ type: 'err', text: formatFirebaseAuthError(err) });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteInput.trim()) return;
    setJoining(true);
    try {
      await onJoinWorkspace(inviteInput.trim());
      setInviteInput('');
    } finally {
      setJoining(false);
    }
  };

  const copyInvite = async () => {
    if (!activeWs?.inviteCode) return;
    await navigator.clipboard.writeText(activeWs.inviteCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const qrPreviewProfile = {
    legalName: legalName || profile.legalName,
    bankAccountHolder,
    bankName,
    bankAccountNumber,
    bankIfsc,
    upiId,
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
      <div className="lg:col-span-3 space-y-6">
        {/* Bank Account Details & Payment QR Section */}
        <div id="bank-details-section" className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <div>
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-blue-700" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Bank Account Details &amp; Payment QR
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Printed on GST Tax Invoices with an auto-generated scannable UPI / Bank QR code.
              </p>
            </div>
          </div>

          <form onSubmit={handleBankSubmit} className="p-6 text-xs space-y-5">
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              <div className="md:col-span-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700">Account Holder Name</label>
                  <input
                    type="text"
                    placeholder="Account holder name"
                    value={bankAccountHolder}
                    onChange={(e) => setBankAccountHolder(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700">Bank Name</label>
                  <input
                    type="text"
                    placeholder="Bank name"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700">Branch</label>
                  <input
                    type="text"
                    placeholder="Branch name"
                    value={bankBranch}
                    onChange={(e) => setBankBranch(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700">Account Number</label>
                  <input
                    type="text"
                    placeholder="Bank account number"
                    value={bankAccountNumber}
                    onChange={(e) => setBankAccountNumber(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700">IFSC Code</label>
                  <input
                    type="text"
                    maxLength={11}
                    placeholder="11-character IFSC code"
                    value={bankIfsc}
                    onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700">
                    UPI ID / VPA (Recommended for Instant Payment QR)
                  </label>
                  <input
                    type="text"
                    placeholder="name@bank"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    If UPI ID is left blank, the QR code automatically encodes Account Number + IFSC via NPCI UPI format.
                  </p>
                </div>
              </div>

              {/* Live Bank / Uploaded BHIM UPI QR Preview & Upload */}
              <div className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-4 text-center space-y-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                  <QrCode className="h-3.5 w-3.5 text-blue-700" />
                  {paymentQrDataUrl ? 'Uploaded BHIM UPI QR' : 'Live Invoice QR Preview'}
                </div>
                {paymentQrDataUrl ? (
                  <>
                    <div className="rounded-lg border border-slate-200 bg-white p-2">
                      <img
                        src={paymentQrDataUrl}
                        alt="Uploaded BHIM UPI QR Code"
                        className="h-32 w-32 object-contain bg-white"
                      />
                    </div>
                    <div className="text-[11px] font-medium text-emerald-700">
                      BHIM UPI · Scan &amp; Pay
                    </div>
                    {qrDirty && (
                      <div className="text-[10.5px] font-medium text-amber-700">
                        Click Save Bank Details to apply
                      </div>
                    )}
                  </>
                ) : upiId.trim() ||
                  (bankAccountNumber.trim() && bankIfsc.trim()) ||
                  bankName.trim() ? (
                  <>
                    <div className="rounded-lg border border-slate-200 bg-white p-2">
                      <BankQrCode profile={qrPreviewProfile} size={112} />
                    </div>
                    <div className="font-medium text-slate-800 truncate max-w-full">
                      {bankName || 'UPI Merchant'}
                    </div>
                    {upiId ? (
                      <div className="font-mono text-[11px] text-slate-600 truncate max-w-full">
                        {upiId}
                      </div>
                    ) : (
                      <div className="font-mono text-[11px] text-slate-600 truncate max-w-full">
                        {bankAccountNumber} · {bankIfsc}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="py-4 text-[11px] text-slate-400">
                    Upload your BHIM UPI QR image or enter Bank A/C + IFSC / UPI ID
                  </div>
                )}

                <input
                  ref={qrInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handlePaymentQrUpload}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => qrInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-800 hover:bg-slate-100"
                  >
                    <Upload className="h-3 w-3 text-blue-700" />
                    {paymentQrDataUrl ? 'Replace QR' : 'Upload BHIM UPI QR'}
                  </button>
                  {paymentQrDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentQrDataUrl('');
                        setQrDirty(true);
                      }}
                      title="Remove uploaded QR and use auto-generated QR"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-600 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove
                    </button>
                  )}
                </div>
                {qrError && <p className="text-[11px] text-red-700">{qrError}</p>}
                <p className="text-[10.5px] leading-snug text-slate-500">
                  PNG/JPG/WebP up to 3 MB. Overrides the auto-generated QR on invoices &amp; PDFs.
                </p>
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-100 pt-3">
              <button
                type="submit"
                disabled={savingBank}
                className="rounded-lg bg-blue-700 px-5 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {savingBank ? 'Saving...' : 'Save Bank Details'}
              </button>
            </div>
          </form>
        </div>

        {/* Firm Logo & Invoice Watermark Section */}
        <div id="firm-branding-section" className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-6 py-4">
            <div className="flex items-center gap-2">
              <Stamp className="h-4 w-4 text-blue-700" />
              <h2 className="text-sm font-semibold text-slate-900">
                Firm Logo &amp; GST Invoice Watermark
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Displayed on GST Tax Invoice headers and diagonal document watermarks (including PDF printouts).
            </p>
          </div>

          <form onSubmit={handleBrandingSubmit} className="p-6 text-xs space-y-5">
            {logoError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700">
                {logoError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div className="space-y-3">
                <label className="block font-medium text-slate-700">Firm Logo</label>
                <div className="flex items-center gap-4">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                    {logoDataUrl ? (
                      <img
                        src={logoDataUrl}
                        alt="Firm Logo"
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      <ImageIcon className="h-6 w-6 text-slate-300" />
                    )}
                  </div>
                  <div className="space-y-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/svg+xml,image/webp"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-50"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Upload Logo
                      </button>
                      {logoDataUrl && (
                        <button
                          type="button"
                          onClick={() => setLogoDataUrl('')}
                          title="Remove Logo"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      PNG, JPG, WebP, or SVG. Saved in your browser and automatically synced to Cloud SQL.
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="block font-medium text-slate-700">
                  Invoice Watermark Text
                </label>
                <input
                  type="text"
                  maxLength={40}
                  placeholder="Leave empty for no watermark"
                  value={watermarkText}
                  onChange={(e) => setWatermarkText(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setWatermarkText((tradeName || legalName || 'TAX INVOICE').toUpperCase())
                    }
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-100"
                  >
                    Firm Name
                  </button>
                  <button
                    type="button"
                    onClick={() => setWatermarkText('ORIGINAL FOR RECIPIENT')}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-100"
                  >
                    Original for Recipient
                  </button>
                  <button
                    type="button"
                    onClick={() => setWatermarkText('TAX INVOICE')}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-100"
                  >
                    Tax Invoice
                  </button>
                  {watermarkText && (
                    <button
                      type="button"
                      onClick={() => setWatermarkText('')}
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-50"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Compact Watermark + Logo Preview Strip */}
            <div className="relative flex h-20 items-center justify-between overflow-hidden rounded-lg border border-slate-200 bg-slate-50/70 px-5">
              {watermarkText.trim() && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center select-none">
                  <span className="-rotate-12 text-lg font-extrabold tracking-widest uppercase text-slate-900/[0.08]">
                    {watermarkText}
                  </span>
                </div>
              )}
              <div className="relative z-10 flex items-center gap-3">
                {logoDataUrl && (
                  <img
                    src={logoDataUrl}
                    alt="Preview Logo"
                    className="h-10 w-10 rounded border border-slate-200 bg-white object-contain p-0.5"
                  />
                )}
                <div>
                  <div className="font-semibold text-slate-900">
                    {legalName || profile.legalName || 'Your Business Name'}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">
                    GSTIN: {gstin || 'Unregistered'}
                  </div>
                </div>
              </div>
              <div className="relative z-10 text-right text-[11px] text-slate-500">
                Invoice Header &amp; Watermark Preview
              </div>
            </div>

            {/* Signature / Stamp Image Upload (GST Rule 46) */}
            <div className="space-y-2.5 border-t border-slate-100 pt-4">
              <label className="block font-medium text-slate-700">
                Signature / Stamp Image (Authorized Signatory)
              </label>
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex h-20 w-44 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 overflow-hidden px-2">
                  {signatureDataUrl ? (
                    <img
                      src={signatureDataUrl}
                      alt="Authorized Signature / Stamp"
                      className="max-h-16 max-w-40 object-contain"
                    />
                  ) : (
                    <span className="text-[11px] text-slate-400">Blank signing space</span>
                  )}
                </div>
                <div className="space-y-2">
                  <input
                    ref={sigInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleSignatureUpload}
                    className="hidden"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => sigInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-50"
                    >
                      <Upload className="h-3.5 w-3.5 text-blue-700" />
                      {signatureDataUrl ? 'Replace Signature / Stamp' : 'Upload Signature / Stamp'}
                    </button>
                    {signatureDataUrl && (
                      <button
                        type="button"
                        onClick={() => setSignatureDataUrl('')}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-600 hover:bg-slate-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                  {sigError && <p className="text-[11px] text-red-700">{sigError}</p>}
                  <p className="text-[11px] text-slate-500">
                    Shown above the &ldquo;Authorized Signatory&rdquo; line on printed &amp; PDF A4 tax invoices. Leave empty for a blank signing space.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-100 pt-3">
              <button
                type="submit"
                disabled={savingBranding}
                className="rounded-lg bg-blue-700 px-5 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {savingBranding ? 'Saving...' : 'Save Logo, Watermark & Signature'}
              </button>
            </div>
          </form>
        </div>

        {/* Organization & GST Profile Section */}
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Organization &amp; GST Profile
            </h2>
            <p className="text-xs text-slate-500">
              Your business state code determines Intra-State (CGST+SGST) vs Inter-State (IGST) tax mode.
            </p>
          </div>

          <form onSubmit={handleProfileSubmit} className="space-y-4 p-6 text-xs">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block font-medium text-slate-700">Legal Business Name</label>
                <input
                  type="text"
                  required
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700">Trade Name</label>
                <input
                  type="text"
                  value={tradeName}
                  onChange={(e) => setTradeName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block font-medium text-slate-700">Company GSTIN</label>
                <input
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700">Home State (GST Code)</label>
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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                <label className="block font-medium text-slate-700">Billing Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700">Registered Address</label>
              <textarea
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block font-medium text-slate-700">Invoice Prefix</label>
                <input
                  type="text"
                  value={invoicePrefix}
                  onChange={(e) => setInvoicePrefix(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700">Sales Order Prefix</label>
                <input
                  type="text"
                  value={orderPrefix}
                  onChange={(e) => setOrderPrefix(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700">Default Invoice Terms</label>
              <textarea
                rows={3}
                value={termsNotes}
                onChange={(e) => setTermsNotes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="rounded-lg bg-blue-700 px-5 py-2 text-xs font-medium text-white hover:bg-blue-800"
              >
                {savingProfile ? 'Saving...' : 'Save Organization Profile'}
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="lg:col-span-2 space-y-6">
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Multi-User Cloud Synchronization
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Your ledger automatically syncs with your team&apos;s shared PostgreSQL database across browsers and devices.
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Queued Local Changes</span>
              <span className="font-mono font-semibold tabular-nums text-slate-900">
                {pendingSyncCount} pending
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Last Cloud Sync</span>
              <span className="font-mono text-slate-700">
                {lastSyncedAt
                  ? new Date(lastSyncedAt).toLocaleString('en-IN')
                  : 'Not synced yet'}
              </span>
            </div>
          </div>

          {!user ? (
            <div className="space-y-2.5 pt-1">
              <p className="text-xs text-slate-600">
                Sign in with <span className="font-mono text-slate-800">{DEFAULT_LOGIN_EMAIL}</span> (email &amp; password) or Google to sync your ledger across devices.
              </p>
              {onOpenEmailLogin && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => onOpenEmailLogin('signin')}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-3.5 py-2.5 text-xs font-medium text-white hover:bg-blue-800"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Email Login
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenEmailLogin('setup')}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-blue-700" />
                    Set Password
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={onSignIn}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign in with Google for Cloud Sync
              </button>
            </div>
          ) : (
            <div className="space-y-4 pt-1 text-xs">
              <div className="rounded-lg border border-slate-200 px-3.5 py-2.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-900">
                      {user.displayName || user.email}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">{user.email}</div>
                  </div>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 shrink-0"
                  >
                    <LogOut className="h-3 w-3" />
                    Sign out
                  </button>
                </div>

                {user.email && (
                  <div className="border-t border-slate-100 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPasswordPanel((v) => !v);
                        setPasswordMsg(null);
                      }}
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-700 hover:underline"
                    >
                      <KeyRound className="h-3 w-3" />
                      {hasPasswordProvider(user)
                        ? 'Change account password'
                        : 'Set a password for email login'}
                    </button>

                    {showPasswordPanel && (
                      <form onSubmit={handleAccountPasswordSubmit} className="mt-2.5 space-y-2">
                        {passwordMsg && (
                          <div
                            className={`rounded-md border px-2.5 py-1.5 text-[11px] ${
                              passwordMsg.type === 'ok'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-red-200 bg-red-50 text-red-700'
                            }`}
                          >
                            {passwordMsg.text}
                          </div>
                        )}
                        <input
                          type="password"
                          autoComplete="new-password"
                          placeholder="New password (min 8 characters)"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                        />
                        <input
                          type="password"
                          autoComplete="new-password"
                          placeholder="Confirm new password"
                          value={confirmNewPassword}
                          onChange={(e) => setConfirmNewPassword(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="submit"
                            disabled={savingPassword}
                            className="rounded-lg bg-blue-700 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                          >
                            {savingPassword
                              ? 'Saving...'
                              : hasPasswordProvider(user)
                                ? 'Update Password'
                                : 'Set Password'}
                          </button>
                          <button
                            type="button"
                            disabled={savingPassword}
                            onClick={() => void handleSendResetEmail()}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            Send Reset Email
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </div>

              {workspaces.length > 0 && (
                <div className="space-y-2">
                  <label className="block font-medium text-slate-700">Active Team Workspace</label>
                  <select
                    value={activeWs?.id ?? ''}
                    onChange={(e) => onSelectWorkspace(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    {workspaces.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.memberCount} member{w.memberCount === 1 ? '' : 's'})
                      </option>
                    ))}
                  </select>

                  {activeWs && (
                    <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 border border-slate-200">
                      <div className="flex items-center gap-2">
                        <Users className="h-3.5 w-3.5 text-slate-500" />
                        <span className="text-slate-600">Invite Code:</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {activeWs.inviteCode}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={copyInvite}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                      >
                        {copiedCode ? (
                          <>
                            <Check className="h-3 w-3" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> Copy
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={syncing}
                onClick={() => onSyncNow(activeWs?.id)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Syncing with Cloud SQL...' : 'Sync Now with PostgreSQL'}
              </button>

              <form onSubmit={handleJoinSubmit} className="border-t border-slate-200 pt-4 space-y-2">
                <label className="block font-medium text-slate-700">
                  Join Another Team Workspace
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Enter team invite code"
                    value={inviteInput}
                    onChange={(e) => setInviteInput(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={joining || !inviteInput.trim()}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {joining ? 'Joining...' : 'Join'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Database className="h-4 w-4 text-slate-600" />
            Backup &amp; Restore (PostgreSQL / Supabase)
          </div>
          <p className="text-xs text-slate-500">
            Push workspace records to PostgreSQL/Supabase, restore from a database or JSON backup,
            or export portable backups.
          </p>
          <div className="space-y-2">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={onDownloadBackup}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Backup Now (.db)
              </button>
              <button
                type="button"
                onClick={() => setBackupModalTab('file')}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5 text-blue-700" />
                Restore (.db / .json)
              </button>
            </div>
            <button
              type="button"
              onClick={() => setBackupModalTab('external')}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
            >
              <CloudDownload className="h-3.5 w-3.5" />
              Push / Restore PostgreSQL &amp; Supabase
            </button>
            {onOpenExcelImport && (
              <button
                type="button"
                onClick={() => onOpenExcelImport('all')}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-900 hover:bg-emerald-100"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                Import from Excel / CSV (All Data &amp; Templates)
              </button>
            )}
            <button
              type="button"
              onClick={() => setBackupModalTab('export')}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-600" />
              Export Backup / Cloud Snapshot
            </button>
          </div>

          <div className="border-t border-slate-100 pt-3">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50/70 px-4 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear All Local Data
              </button>
            ) : (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-2.5">
                <p className="text-[11px] font-medium text-red-800">
                  This deletes all local invoices, customers, inventory, orders, purchases, dispatches, and business profile from this device.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={resettingData}
                    onClick={async () => {
                      setResettingData(true);
                      try {
                        await onResetLocalData();
                        setConfirmReset(false);
                      } finally {
                        setResettingData(false);
                      }
                    }}
                    className="flex-1 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-50"
                  >
                    {resettingData ? 'Clearing...' : 'Confirm Clear All'}
                  </button>
                  <button
                    type="button"
                    disabled={resettingData}
                    onClick={() => setConfirmReset(false)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {backupModalTab && (
        <DatabaseBackupModal
          initialTab={backupModalTab}
          user={user}
          activeWorkspaceId={activeWs?.id ?? activeWorkspaceId}
          onClose={() => setBackupModalTab(null)}
          onSignIn={onSignIn}
          onDownloadSqliteBackup={onDownloadBackup}
          onRestored={onBackupRestored}
        />
      )}
    </div>
  );
};
