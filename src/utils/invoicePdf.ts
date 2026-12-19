import { GState, jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { buildBankQrPayload } from '../components/BankQrCode';
import { round2, type BusinessProfile, type Customer, type Invoice } from '../types/ledger';
import {
  formatGstRatePct,
  formatRecipientAddressLines,
  getInvoiceRule46Meta,
  getProfilePaymentQr,
  getProfileSignature,
  getUniformItemGstRate,
  resolvePaymentTermsText,
} from './gstRule46Meta';

export const INVOICE_COPY_LABELS = [
  'ORIGINAL FOR RECIPIENT',
  'DUPLICATE FOR TRANSPORTER',
  'TRIPLICATE FOR SUPPLIER',
  'EXTRA COPY',
] as const;

export type InvoiceCopyLabel = (typeof INVOICE_COPY_LABELS)[number];

export function numberToIndianWords(num: number): string {
  const n = Math.round(num);
  if (n === 0) return 'Zero Rupees Only';
  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigit = (v: number): string => {
    if (v === 0) return '';
    if (v < 20) return ones[v];
    return `${tens[Math.floor(v / 10)]}${v % 10 ? ' ' + ones[v % 10] : ''}`;
  };

  const parts: string[] = [];
  const crores = Math.floor(n / 10000000);
  const lakhs = Math.floor((n % 10000000) / 100000);
  const thousands = Math.floor((n % 100000) / 1000);
  const hundreds = Math.floor((n % 1000) / 100);
  const rem = n % 100;

  if (crores) parts.push(`${twoDigit(crores)} Crore`);
  if (lakhs) parts.push(`${twoDigit(lakhs)} Lakh`);
  if (thousands) parts.push(`${twoDigit(thousands)} Thousand`);
  if (hundreds) parts.push(`${ones[hundreds]} Hundred`);
  if (rem) parts.push(twoDigit(rem));

  return `Rupees ${parts.join(' ')} Only`;
}

function formatPdfRs(amount: number): string {
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount || 0);
  return `Rs. ${formatted}`;
}

function formatPdfNum(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount || 0);
}

async function rasterizeImageToPng(
  dataUrl: string,
  maxSize = 200,
  fillWhite = false,
): Promise<string | null> {
  if (!dataUrl) return null;
  if (!fillWhite && dataUrl.startsWith('data:image/png')) return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = maxSize;
        const scale = Math.min(size / (img.width || size), size / (img.height || size));
        const w = Math.max(1, Math.round((img.width || size) * scale));
        const h = Math.max(1, Math.round((img.height || size) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        if (fillWhite) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

async function buildQrPng(
  profile: BusinessProfile,
  amount: number,
  invoiceNumber: string,
): Promise<string | null> {
  const { payload, mode } = buildBankQrPayload(profile, amount, invoiceNumber);
  if (mode === 'none' || !payload) return null;
  try {
    return await QRCode.toDataURL(payload, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    });
  } catch {
    return null;
  }
}

function drawA4FrameAndWatermark(
  doc: jsPDF,
  opts: {
    watermarkText: string;
    logoPng: string | null;
    showWatermark: boolean;
    invoiceNumber: string;
    copyLabel: InvoiceCopyLabel;
  },
): void {
  const pageW = 210;
  const pageH = 297;
  const frameMargin = 10;

  // Crisp A4 outer document border (190mm x 277mm)
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.rect(frameMargin, frameMargin, pageW - frameMargin * 2, pageH - frameMargin * 2, 'S');
  doc.setLineWidth(0.2);

  if (opts.showWatermark) {
    const cleanText = opts.watermarkText.trim();
    if (cleanText || opts.logoPng) {
      doc.saveGraphicsState();
      if (opts.logoPng) {
        try {
          doc.setGState(new GState({ opacity: 0.045 }));
          doc.addImage(opts.logoPng, 'PNG', pageW / 2 - 28, pageH / 2 - 42, 56, 56);
        } catch {
          // Ignore optional logo watermark failure
        }
      }
      if (cleanText) {
        doc.setGState(new GState({ opacity: 0.065 }));
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(34);
        doc.setTextColor(15, 23, 42);
        doc.text(cleanText.toUpperCase(), pageW / 2, pageH / 2 + 12, {
          align: 'center',
          angle: 35,
        });
      }
      doc.restoreGraphicsState();
    }
  }

  // Bottom A4 page caption outside/under inner footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `VyaparLedger A4 Tax Invoice  |  ${opts.invoiceNumber}  |  ${opts.copyLabel}`,
    pageW / 2,
    pageH - 5.5,
    { align: 'center' },
  );
}

function renderInvoiceCopyPages(
  doc: jsPDF,
  opts: {
    invoice: Invoice;
    profile: BusinessProfile;
    customer?: Customer;
    copyLabel: InvoiceCopyLabel;
    showWatermark: boolean;
    logoPng: string | null;
    qrPng: string | null;
    isUploadedQr?: boolean;
    signaturePng: string | null;
    einvoiceQrPng: string | null;
  },
): void {
  const {
    invoice,
    profile,
    customer,
    copyLabel,
    showWatermark,
    logoPng,
    qrPng,
    isUploadedQr = false,
    signaturePng,
    einvoiceQrPng,
  } = opts;
  const pageW = 210;
  const margin = 14; // 4mm inside the 10mm A4 border frame
  const contentW = pageW - margin * 2; // 182mm
  const balanceDue = round2(Math.max(0, invoice.grandTotal - invoice.amountPaid));
  const hasBankInfo = Boolean(
    profile.bankName || profile.bankAccountNumber || profile.bankIfsc || profile.upiId || qrPng,
  );
  const rule46 = getInvoiceRule46Meta(invoice);
  const uniformGstRate = getUniformItemGstRate(invoice);
  const recipientAddressLines = formatRecipientAddressLines(
    customer,
    invoice.placeOfSupplyName,
    invoice.placeOfSupplyCode,
  );
  const hasEinvoiceDetails = Boolean(
    rule46.irn || rule46.ackNo || rule46.ackDate || einvoiceQrPng,
  );

  drawA4FrameAndWatermark(doc, {
    watermarkText: profile.watermarkText,
    logoPng,
    showWatermark,
    invoiceNumber: invoice.invoiceNumber,
    copyLabel,
  });

  let y = 14;

  // Top Header Row
  const headerStartY = y;
  let leftTextX = margin;
  if (logoPng) {
    try {
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(margin, y, 18, 18, 1.5, 1.5, 'S');
      doc.addImage(logoPng, 'PNG', margin + 1, y + 1, 16, 16);
      leftTextX = margin + 21;
    } catch {
      leftTextX = margin;
    }
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(profile.legalName || 'Business Name', leftTextX, y + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const addrLines = doc.splitTextToSize(profile.address || '', 88) as string[];
  let leftY = y + 8.5;
  for (const line of addrLines.slice(0, 3)) {
    doc.text(line, leftTextX, leftY);
    leftY += 3.6;
  }
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `GSTIN: ${profile.gstin || 'Unregistered'}  |  State: ${profile.stateName} (${profile.stateCode})`,
    leftTextX,
    leftY + 0.5,
  );
  const contactLine = [profile.phone, profile.email].filter(Boolean).join('  |  ');
  if (contactLine) {
    leftY += 4;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(contactLine, leftTextX, leftY + 0.5);
  }

  // Right Header: Copy Badge + TAX INVOICE + Meta
  const copyBadgeW = 58;
  doc.setDrawColor(15, 23, 42);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(pageW - margin - copyBadgeW, headerStartY, copyBadgeW, 6.2, 1, 1, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(15, 23, 42);
  doc.text(copyLabel, pageW - margin - copyBadgeW / 2, headerStartY + 4.2, { align: 'center' });

  doc.setFontSize(11);
  doc.text('TAX INVOICE', pageW - margin, headerStartY + 11.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Invoice #: ${invoice.invoiceNumber}`, pageW - margin, headerStartY + 16, {
    align: 'right',
  });
  doc.text(
    `Date: ${invoice.invoiceDate}   |   Due: ${invoice.dueDate}`,
    pageW - margin,
    headerStartY + 19.8,
    { align: 'right' },
  );
  doc.setFont('helvetica', 'bold');
  doc.text(
    `Reverse Charge: ${rule46.isReverseCharge ? 'Yes' : 'No'}`,
    pageW - margin,
    headerStartY + 23.5,
    { align: 'right' },
  );
  doc.setFont('helvetica', 'normal');

  y = Math.max(leftY + 4, headerStartY + 26);
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y, pageW - margin, y);
  y += 3.5;

  // Optional E-Invoice Details bar (shown only if filled)
  if (hasEinvoiceDetails) {
    const textMaxW = einvoiceQrPng ? contentW - 28 : contentW - 7;
    const irnLines = rule46.irn
      ? (doc.splitTextToSize(`IRN: ${rule46.irn}`, textMaxW) as string[])
      : [];
    const ackLineParts: string[] = [];
    if (rule46.ackNo) ackLineParts.push(`Ack. No.: ${rule46.ackNo}`);
    if (rule46.ackDate) ackLineParts.push(`Ack. Date: ${rule46.ackDate}`);
    const ackText = ackLineParts.join('   |   ');
    const eInvTextH = 6 + irnLines.length * 3.3 + (ackText ? 3.8 : 0);
    const eInvBoxH = Math.max(einvoiceQrPng ? 20 : 11, eInvTextH + 1.5);

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, y, contentW, eInvBoxH, 1.2, 1.2, 'FD');

    let ey = y + 4.2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text('E-INVOICE DETAILS', margin + 3.5, ey);
    ey += 3.6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(30, 41, 59);
    irnLines.slice(0, 2).forEach((ln) => {
      doc.text(ln, margin + 3.5, ey);
      ey += 3.3;
    });
    if (ackText) {
      doc.text(ackText, margin + 3.5, ey);
    }

    if (einvoiceQrPng) {
      const qrSize = 15;
      const qrX = pageW - margin - qrSize - 3;
      const qrY = y + (eInvBoxH - qrSize - 2.5) / 2;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.rect(qrX - 0.8, qrY - 0.8, qrSize + 1.6, qrSize + 1.6, 'FD');
      try {
        doc.addImage(einvoiceQrPng, 'PNG', qrX, qrY, qrSize, qrSize);
      } catch {
        // Ignore optional e-invoice QR failure
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(100, 116, 139);
      doc.text('E-INVOICE QR', qrX + qrSize / 2, qrY + qrSize + 2.8, { align: 'center' });
    }

    y += eInvBoxH + 2.5;
  }

  // Billed To & Place of Supply box (dynamic height for multi-line Rule 46 address)
  const wrappedRecipientLines: string[] = [];
  for (const line of recipientAddressLines) {
    const wrapped = doc.splitTextToSize(line, 102) as string[];
    wrapped.forEach((w) => wrappedRecipientLines.push(w));
  }
  const displayAddrLines = wrappedRecipientLines.slice(0, 5);
  const addrLineGap = 3.5;
  const partyBoxH = Math.max(21, 14.5 + displayAddrLines.length * addrLineGap + 1.2);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentW, partyBoxH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('BILLED TO', margin + 3.5, y + 4.3);
  doc.text('PLACE OF SUPPLY', pageW - margin - 3.5, y + 4.3, { align: 'right' });

  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(invoice.customerName, margin + 3.5, y + 9);
  doc.setFontSize(8.5);
  doc.text(
    `${invoice.placeOfSupplyName} (Code: ${invoice.placeOfSupplyCode})`,
    pageW - margin - 3.5,
    y + 9,
    { align: 'right' },
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(71, 85, 105);
  let recY = y + 13;
  displayAddrLines.forEach((ln) => {
    doc.text(ln, margin + 3.5, recY);
    recY += addrLineGap;
  });
  doc.setTextColor(30, 41, 59);
  doc.text(
    `GSTIN: ${invoice.customerGstin || 'Unregistered (B2C)'}`,
    margin + 3.5,
    recY + 0.6,
  );
  doc.text(
    `Supply: ${invoice.taxMode === 'INTRA_STATE' ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)'}`,
    pageW - margin - 3.5,
    y + 13.5,
    { align: 'right' },
  );

  y += partyBoxH + 2.5;

  // 4-Slot Reference Strip: PO Number, PO Date, E-Way Bill No., Vehicle Number
  const refStripH = 11.5;
  const slotW = contentW / 4;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentW, refStripH, 1.2, 1.2, 'FD');

  const refSlots: Array<{ label: string; value: string }> = [
    { label: 'PO NUMBER', value: invoice.poNumber || '—' },
    { label: 'PO DATE', value: invoice.poDate || '—' },
    { label: 'E-WAY BILL NO.', value: invoice.ewayBillNumber || '—' },
    { label: 'VEHICLE NUMBER', value: invoice.vehicleNumber || '—' },
  ];

  refSlots.forEach((slot, sIdx) => {
    const sx = margin + sIdx * slotW;
    if (sIdx > 0) {
      doc.setDrawColor(226, 232, 240);
      doc.line(sx, y, sx, y + refStripH);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(slot.label, sx + 2.5, y + 4);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(slot.value, sx + 2.5, y + 8.8);
  });

  y += refStripH + 3;

  // Fixed A4 Lower Zone Positions (anchored to bottom of A4 frame at y = 287mm)
  const hasFreight = round2(invoice.freightCharges || 0) > 0;
  const footerTermsTop = 260;
  const bankBoxH = hasBankInfo ? 29 : 0;
  const bankBoxTop = hasBankInfo ? footerTermsTop - bankBoxH - 4 : footerTermsTop;
  const summaryBlockH = hasFreight ? 49 : 44;
  const summaryTopY = bankBoxTop - summaryBlockH - 4;
  const fullPageTableEndY = summaryTopY - 4;

  // Line Items Table (182mm total width)
  const isIntra = invoice.taxMode === 'INTRA_STATE';
  const colWidths = isIntra
    ? [7, 46, 15, 16, 18, 22, 19.5, 19.5, 19] // sums to 182mm
    : [7, 56, 16, 17, 20, 23, 22, 21]; // sums to 182mm
  const cgstHeader =
    uniformGstRate !== null ? `CGST ${formatGstRatePct(uniformGstRate / 2)}` : 'CGST';
  const sgstHeader =
    uniformGstRate !== null ? `SGST ${formatGstRatePct(uniformGstRate / 2)}` : 'SGST';
  const igstHeader =
    uniformGstRate !== null ? `IGST ${formatGstRatePct(uniformGstRate)}` : 'IGST';
  const headers = isIntra
    ? ['#', 'Item & Description', 'HSN', 'Qty', 'Rate', 'Taxable', cgstHeader, sgstHeader, 'Total']
    : ['#', 'Item & Description', 'HSN', 'Qty', 'Rate', 'Taxable', igstHeader, 'Total'];

  const drawColumnVerticals = (topY: number, bottomY: number) => {
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, topY, contentW, bottomY - topY, 'S');
    let cx = margin;
    colWidths.forEach((w, cIdx) => {
      if (cIdx > 0) doc.line(cx, topY, cx, bottomY);
      cx += w;
    });
  };

  const drawTableHeader = (topY: number): number => {
    const h = 7;
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, topY, contentW, h, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    let cx = margin;
    headers.forEach((label, idx) => {
      const w = colWidths[idx];
      const isRight = idx >= 3;
      if (idx > 0) doc.line(cx, topY, cx, topY + h);
      doc.text(label, isRight ? cx + w - 1.5 : cx + 1.5, topY + 4.7, {
        align: isRight ? 'right' : 'left',
      });
      cx += w;
    });
    return topY + h;
  };

  let tableBodyStartY = drawTableHeader(y);
  y = tableBodyStartY;
  const items = invoice.items ?? [];

  items.forEach((item, idx) => {
    const titleLines = doc.splitTextToSize(item.itemName, colWidths[1] - 3) as string[];
    const subLabel = `SKU: ${item.sku} | GST ${item.gstRate}%${item.discountPct > 0 ? ` | Disc ${item.discountPct}%` : ''}`;
    const rowH = Math.max(
      uniformGstRate === null ? 10.5 : 9.5,
      titleLines.length * 3.6 + 5.2,
    );

    if (y + rowH > fullPageTableEndY) {
      if (y > tableBodyStartY) {
        drawColumnVerticals(tableBodyStartY, y);
      }
      doc.addPage('a4', 'portrait');
      drawA4FrameAndWatermark(doc, {
        watermarkText: profile.watermarkText,
        logoPng,
        showWatermark,
        invoiceNumber: invoice.invoiceNumber,
        copyLabel,
      });
      tableBodyStartY = drawTableHeader(14);
      y = tableBodyStartY;
    }

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + rowH, margin + contentW, y + rowH);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);

    let xPos = margin;
    doc.text(String(idx + 1), xPos + 1.5, y + 4.3);
    xPos += colWidths[0];

    doc.setFont('helvetica', 'bold');
    titleLines.forEach((line, lIdx) => {
      doc.text(line, xPos + 1.5, y + 4 + lIdx * 3.5);
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(subLabel, xPos + 1.5, y + 4 + titleLines.length * 3.5);
    xPos += colWidths[1];

    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);
    doc.text(item.hsnSac || '-', xPos + 1.5, y + 4.5);
    xPos += colWidths[2];

    doc.text(`${item.qty} ${item.unit}`, xPos + colWidths[3] - 1.5, y + 4.5, { align: 'right' });
    xPos += colWidths[3];

    doc.text(formatPdfNum(item.rate), xPos + colWidths[4] - 1.5, y + 4.5, { align: 'right' });
    xPos += colWidths[4];

    doc.text(formatPdfNum(item.taxableValue), xPos + colWidths[5] - 1.5, y + 4.5, {
      align: 'right',
    });
    xPos += colWidths[5];

    if (isIntra) {
      if (uniformGstRate === null) {
        doc.setFontSize(6.2);
        doc.setTextColor(100, 116, 139);
        doc.text(formatGstRatePct(item.gstRate / 2), xPos + colWidths[6] - 1.5, y + 3.4, {
          align: 'right',
        });
        doc.setFontSize(7.5);
        doc.setTextColor(30, 41, 59);
        doc.text(formatPdfNum(item.cgstAmount), xPos + colWidths[6] - 1.5, y + 7.2, {
          align: 'right',
        });
      } else {
        doc.text(formatPdfNum(item.cgstAmount), xPos + colWidths[6] - 1.5, y + 4.5, {
          align: 'right',
        });
      }
      xPos += colWidths[6];
      if (uniformGstRate === null) {
        doc.setFontSize(6.2);
        doc.setTextColor(100, 116, 139);
        doc.text(formatGstRatePct(item.gstRate / 2), xPos + colWidths[7] - 1.5, y + 3.4, {
          align: 'right',
        });
        doc.setFontSize(7.5);
        doc.setTextColor(30, 41, 59);
        doc.text(formatPdfNum(item.sgstAmount), xPos + colWidths[7] - 1.5, y + 7.2, {
          align: 'right',
        });
      } else {
        doc.text(formatPdfNum(item.sgstAmount), xPos + colWidths[7] - 1.5, y + 4.5, {
          align: 'right',
        });
      }
      xPos += colWidths[7];
      doc.setFont('helvetica', 'bold');
      doc.text(formatPdfNum(item.lineTotal), xPos + colWidths[8] - 1.5, y + 4.5, {
        align: 'right',
      });
    } else {
      if (uniformGstRate === null) {
        doc.setFontSize(6.2);
        doc.setTextColor(100, 116, 139);
        doc.text(formatGstRatePct(item.gstRate), xPos + colWidths[6] - 1.5, y + 3.4, {
          align: 'right',
        });
        doc.setFontSize(7.5);
        doc.setTextColor(30, 41, 59);
        doc.text(formatPdfNum(item.igstAmount), xPos + colWidths[6] - 1.5, y + 7.2, {
          align: 'right',
        });
      } else {
        doc.text(formatPdfNum(item.igstAmount), xPos + colWidths[6] - 1.5, y + 4.5, {
          align: 'right',
        });
      }
      xPos += colWidths[6];
      doc.setFont('helvetica', 'bold');
      doc.text(formatPdfNum(item.lineTotal), xPos + colWidths[7] - 1.5, y + 4.5, {
        align: 'right',
      });
    }

    y += rowH;
  });

  // Stretch table borders cleanly down to the A4 lower summary block so the A4 page is properly proportioned
  const stretchedEndY = Math.max(y, fullPageTableEndY);
  drawColumnVerticals(tableBodyStartY, stretchedEndY);

  // HSN Summary + Totals Block (anchored on A4 page)
  const hsnMap = new Map<
    string,
    {
      hsn: string;
      rate: number;
      taxable: number;
      cgst: number;
      sgst: number;
      igst: number;
      tax: number;
    }
  >();
  for (const item of items) {
    const key = `${item.hsnSac}__${item.gstRate}`;
    const existing = hsnMap.get(key) ?? {
      hsn: item.hsnSac,
      rate: item.gstRate,
      taxable: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      tax: 0,
    };
    existing.taxable = round2(existing.taxable + item.taxableValue);
    existing.cgst = round2(existing.cgst + item.cgstAmount);
    existing.sgst = round2(existing.sgst + item.sgstAmount);
    existing.igst = round2(existing.igst + item.igstAmount);
    existing.tax = round2(existing.tax + item.cgstAmount + item.sgstAmount + item.igstAmount);
    hsnMap.set(key, existing);
  }
  if (hasFreight) {
    const freightRate = invoice.freightGstRate ?? 18;
    const freightTaxable = round2(invoice.freightCharges || 0);
    const freightTax = round2((freightTaxable * freightRate) / 100);
    const freightCgst = isIntra ? round2(freightTax / 2) : 0;
    const freightSgst = isIntra ? round2(freightTax - freightCgst) : 0;
    const freightIgst = isIntra ? 0 : freightTax;
    hsnMap.set(`9965__${freightRate}`, {
      hsn: '9965 (Freight)',
      rate: freightRate,
      taxable: freightTaxable,
      cgst: freightCgst,
      sgst: freightSgst,
      igst: freightIgst,
      tax: freightTax,
    });
  }
  const hsnRows = Array.from(hsnMap.values());

  const leftBlockW = 112;
  const rightBlockX = margin + leftBlockW + 6;
  const rightBlockW = contentW - leftBlockW - 6;

  // Left: HSN Table & Amount in Words
  let leftBlockY = summaryTopY;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text('HSN / SAC Tax Summary', margin, leftBlockY + 3);
  leftBlockY += 5;

  const hsnCols = isIntra
    ? [20, 18, 12, 16, 12, 16, 18] // sums to 112mm
    : [26, 26, 16, 22, 22]; // sums to 112mm
  const hsnHeaders = isIntra
    ? ['HSN/SAC', 'Taxable', 'CGST %', 'CGST', 'SGST %', 'SGST', 'Total Tax']
    : ['HSN/SAC', 'Taxable', 'IGST %', 'IGST', 'Total Tax'];

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(margin, leftBlockY, leftBlockW, 6, 'FD');
  doc.setFontSize(6.4);
  let hx = margin;
  hsnHeaders.forEach((h, i) => {
    if (i > 0) doc.line(hx, leftBlockY, hx, leftBlockY + 6);
    doc.text(h, i === 0 ? hx + 1.2 : hx + hsnCols[i] - 1.2, leftBlockY + 4.1, {
      align: i === 0 ? 'left' : 'right',
    });
    hx += hsnCols[i];
  });
  leftBlockY += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  hsnRows.slice(0, 4).forEach((r) => {
    doc.rect(margin, leftBlockY, leftBlockW, 5.4, 'S');
    const values = isIntra
      ? [
          r.hsn || '-',
          formatPdfNum(r.taxable),
          formatGstRatePct(r.rate / 2),
          formatPdfNum(r.cgst),
          formatGstRatePct(r.rate / 2),
          formatPdfNum(r.sgst),
          formatPdfNum(r.tax),
        ]
      : [
          r.hsn || '-',
          formatPdfNum(r.taxable),
          formatGstRatePct(r.rate),
          formatPdfNum(r.igst),
          formatPdfNum(r.tax),
        ];
    let rx = margin;
    values.forEach((val, i) => {
      if (i > 0) doc.line(rx, leftBlockY, rx, leftBlockY + 5.4);
      doc.text(val, i === 0 ? rx + 1.2 : rx + hsnCols[i] - 1.2, leftBlockY + 3.7, {
        align: i === 0 ? 'left' : 'right',
      });
      rx += hsnCols[i];
    });
    leftBlockY += 5.4;
  });

  leftBlockY += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 41, 59);
  doc.text('Amount in Words:', margin, leftBlockY);
  doc.setFont('helvetica', 'normal');
  const wordLines = doc.splitTextToSize(numberToIndianWords(invoice.grandTotal), leftBlockW) as string[];
  wordLines.slice(0, 2).forEach((line, i) => {
    doc.text(line, margin, leftBlockY + 3.8 + i * 3.5);
  });

  // Right: Totals Summary Box
  const totalLines: Array<{ label: string; val: string; bold?: boolean; green?: boolean; sep?: boolean }> = [
    { label: 'Items Taxable', val: formatPdfRs(invoice.subtotal) },
  ];
  if (hasFreight) {
    totalLines.push({
      label: `Freight (${invoice.freightGstRate ?? 18}% GST)`,
      val: formatPdfRs(invoice.freightCharges),
    });
  }
  if (isIntra) {
    totalLines.push({ label: 'Total CGST', val: formatPdfRs(invoice.cgstTotal) });
    totalLines.push({ label: 'Total SGST', val: formatPdfRs(invoice.sgstTotal) });
  } else {
    totalLines.push({ label: 'Total IGST', val: formatPdfRs(invoice.igstTotal) });
  }
  totalLines.push({ label: 'Round Off', val: invoice.roundOff.toFixed(2) });
  totalLines.push({ label: 'Invoice Total', val: formatPdfRs(invoice.grandTotal), bold: true, sep: true });
  totalLines.push({ label: 'Amount Paid', val: formatPdfRs(invoice.amountPaid), green: true });
  totalLines.push({ label: 'Balance Due', val: formatPdfRs(balanceDue), bold: true });

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(rightBlockX, summaryTopY, rightBlockW, summaryBlockH, 1.5, 1.5, 'FD');

  let ty = summaryTopY + 5.2;
  totalLines.forEach((row) => {
    if (row.sep) {
      doc.setDrawColor(203, 213, 225);
      doc.line(rightBlockX + 3, ty - 3.3, rightBlockX + rightBlockW - 3, ty - 3.3);
    }
    doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
    doc.setFontSize(row.bold ? 8.5 : 7.8);
    if (row.green) {
      doc.setTextColor(4, 120, 87);
    } else {
      doc.setTextColor(15, 23, 42);
    }
    doc.text(row.label, rightBlockX + 3.5, ty);
    doc.text(row.val, rightBlockX + rightBlockW - 3.5, ty, { align: 'right' });
    ty += 5.2;
  });

  // Bank Account Details + QR Code Section
  if (hasBankInfo) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, bankBoxTop, contentW, bankBoxH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text("Company's Bank Details (NEFT / RTGS / IMPS / UPI)", margin + 3.5, bankBoxTop + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const bankRows = [
      ['Account Name:', profile.bankAccountHolder || profile.legalName],
      profile.bankName ? ['Bank Name:', profile.bankName] : null,
      profile.bankAccountNumber ? ['Account No.:', profile.bankAccountNumber] : null,
      profile.bankIfsc || profile.bankBranch
        ? [
            'IFSC / Branch:',
            `${profile.bankIfsc}${profile.bankIfsc && profile.bankBranch ? '  |  ' : ''}${profile.bankBranch}`,
          ]
        : null,
      profile.upiId ? ['UPI ID:', profile.upiId] : null,
    ].filter((r): r is [string, string] => Boolean(r));

    let by = bankBoxTop + 9.5;
    bankRows.forEach(([k, v]) => {
      doc.setTextColor(100, 116, 139);
      doc.text(k, margin + 3.5, by);
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', k === 'Account No.:' || k === 'UPI ID:' ? 'bold' : 'normal');
      doc.text(v, margin + 28, by);
      doc.setFont('helvetica', 'normal');
      by += 3.9;
    });

    if (qrPng) {
      const qrBoxW = 48;
      const qrBoxX = pageW - margin - qrBoxW - 3;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(qrBoxX, bankBoxTop + 2.5, qrBoxW, 24, 1, 1, 'FD');
      doc.addImage(qrPng, 'PNG', qrBoxX + 1.5, bankBoxTop + 3.5, 22, 22);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text('Payment QR', qrBoxX + 25.5, bankBoxTop + 9);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(100, 116, 139);
      doc.text(
        isUploadedQr ? 'BHIM UPI · Scan' : 'Scan & Pay (UPI)',
        qrBoxX + 25.5,
        bankBoxTop + 13,
      );
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(15, 23, 42);
      doc.text(
        formatPdfRs(balanceDue > 0 ? balanceDue : invoice.grandTotal),
        qrBoxX + 25.5,
        bankBoxTop + 18.5,
      );
    }
  }

  // Footer: Terms & Authorized Signatory (anchored cleanly at bottom of A4 sheet)
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, footerTermsTop, pageW - margin, footerTermsTop);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 41, 59);
  doc.text('Terms & Conditions', margin, footerTermsTop + 4.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  const termsText = resolvePaymentTermsText(
    invoice.notes || profile.termsNotes || '',
    invoice.invoiceDate,
    invoice.dueDate,
  );
  const termLines = doc.splitTextToSize(termsText, 110) as string[];
  termLines.slice(0, 4).forEach((line, i) => {
    doc.text(line, margin, footerTermsTop + 8.3 + i * 3.4);
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`For ${profile.legalName}`, pageW - margin, footerTermsTop + 5.5, { align: 'right' });
  if (signaturePng) {
    try {
      doc.addImage(signaturePng, 'PNG', pageW - margin - 40, footerTermsTop + 6.5, 36, 10.5);
    } catch {
      // Keep blank signing space if signature image fails to decode
    }
  }
  doc.setDrawColor(148, 163, 184);
  doc.line(pageW - margin - 45, footerTermsTop + 17.5, pageW - margin, footerTermsTop + 17.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text('Authorized Signatory', pageW - margin, footerTermsTop + 21.5, { align: 'right' });
}

export async function downloadInvoicePdf(options: {
  invoice: Invoice;
  profile: BusinessProfile;
  customer?: Customer;
  mode: 'single' | 'quad';
  copyLabel?: InvoiceCopyLabel;
  showWatermark?: boolean;
}): Promise<string> {
  const {
    invoice,
    profile,
    customer,
    mode,
    copyLabel = 'ORIGINAL FOR RECIPIENT',
    showWatermark = true,
  } = options;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const balanceDue = round2(Math.max(0, invoice.grandTotal - invoice.amountPaid));
  const qrAmount = balanceDue > 0 ? balanceDue : invoice.grandTotal;
  const rule46 = getInvoiceRule46Meta(invoice);
  const signatureDataUrl = getProfileSignature(profile);
  const uploadedPaymentQr = getProfilePaymentQr(profile);
  const [logoPng, qrPng, signaturePng, einvoiceQrPng] = await Promise.all([
    rasterizeImageToPng(profile.logoDataUrl),
    uploadedPaymentQr
      ? rasterizeImageToPng(uploadedPaymentQr, 480, true)
      : buildQrPng(profile, qrAmount, invoice.invoiceNumber),
    rasterizeImageToPng(signatureDataUrl),
    rasterizeImageToPng(rule46.einvoiceQrDataUrl, 480, true),
  ]);

  const copiesToRender: InvoiceCopyLabel[] =
    mode === 'quad' ? [...INVOICE_COPY_LABELS] : [copyLabel];

  copiesToRender.forEach((label, index) => {
    if (index > 0) {
      doc.addPage('a4', 'portrait');
    }
    renderInvoiceCopyPages(doc, {
      invoice,
      profile,
      customer,
      copyLabel: label,
      showWatermark,
      logoPng,
      qrPng,
      isUploadedQr: Boolean(uploadedPaymentQr),
      signaturePng,
      einvoiceQrPng,
    });
  });

  const fileName =
    mode === 'quad'
      ? `${invoice.invoiceNumber}-A4-4-Copies.pdf`
      : `${invoice.invoiceNumber}-A4.pdf`;

  doc.save(fileName);
  return fileName;
}
