import 'server-only';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';

export async function generateTableQrPngBuffer(url: string): Promise<Buffer> {
  return QRCode.toBuffer(url, {
    type: 'png',
    width: 512,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#171717',
      light: '#ffffff',
    },
  });
}

export async function generateTableQrSvg(url: string): Promise<string> {
  return QRCode.toString(url, {
    type: 'svg',
    width: 512,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#171717',
      light: '#ffffff',
    },
  });
}

export async function generateAllTablesQrZipBuffer(params: {
  restaurantName: string;
  restaurantSlug: string;
  appOrigin: string;
  tables: Array<{ tableNumber: string; qrToken: string; section?: string | null }>;
}): Promise<Buffer> {
  const zip = new JSZip();
  const folder = zip.folder(`${params.restaurantSlug}-qr-codes`) ?? zip;

  for (const table of params.tables) {
    const safeName = table.tableNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
    const url = `${params.appOrigin.replace(/\/$/, '')}/r/${params.restaurantSlug}/table/${table.qrToken}`;
    const [png, svg] = await Promise.all([
      generateTableQrPngBuffer(url),
      generateTableQrSvg(url),
    ]);
    folder.file(`table-${safeName}.png`, png);
    folder.file(`table-${safeName}.svg`, svg);
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export async function generatePrintableQrStickerSheetPdf(params: {
  restaurantName: string;
  restaurantSlug: string;
  appOrigin: string;
  tables: Array<{ tableNumber: string; qrToken: string; section?: string | null; capacity: number }>;
}): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdf.embedFont(StandardFonts.Helvetica);

  // A4 portrait: 595.28 x 841.89 pt, 2 cols x 3 rows = 6 cards per page
  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const marginX = 36;
  const marginY = 36;
  const gapX = 18;
  const gapY = 18;
  const cardW = (pageWidth - marginX * 2 - gapX) / 2;
  const cardH = (pageHeight - marginY * 2 - gapY * 2) / 3;

  const perPage = 6;
  for (let i = 0; i < params.tables.length; i += perPage) {
    const page = pdf.addPage([pageWidth, pageHeight]);
    const slice = params.tables.slice(i, i + perPage);

    for (let idx = 0; idx < slice.length; idx++) {
      const table = slice[idx];
      const col = idx % 2;
      const row = Math.floor(idx / 2);

      const x = marginX + col * (cardW + gapX);
      const y = pageHeight - marginY - (row + 1) * cardH - row * gapY;

      // Outer sticker card border
      page.drawRectangle({
        x,
        y,
        width: cardW,
        height: cardH,
        borderColor: rgb(0.85, 0.85, 0.85),
        borderWidth: 1,
        color: rgb(1, 1, 1),
      });

      // Top accent bar
      page.drawRectangle({
        x,
        y: y + cardH - 6,
        width: cardW,
        height: 6,
        color: rgb(0.76, 0.25, 0.05),
      });

      // Restaurant name
      page.drawText(params.restaurantName.slice(0, 32), {
        x: x + 16,
        y: y + cardH - 26,
        size: 11,
        font: fontBold,
        color: rgb(0.09, 0.09, 0.09),
      });

      // Table number badge text
      page.drawText(`Table ${table.tableNumber}`, {
        x: x + 16,
        y: y + cardH - 44,
        size: 16,
        font: fontBold,
        color: rgb(0.76, 0.25, 0.05),
      });

      // QR image
      const url = `${params.appOrigin.replace(/\/$/, '')}/r/${params.restaurantSlug}/table/${table.qrToken}`;
      const pngBuffer = await generateTableQrPngBuffer(url);
      const pngImage = await pdf.embedPng(pngBuffer);
      const qrSize = 128;
      page.drawImage(pngImage, {
        x: x + (cardW - qrSize) / 2,
        y: y + 40,
        width: qrSize,
        height: qrSize,
      });

      // Scan prompt footer
      page.drawText('Scan to view menu, order & pay', {
        x: x + 28,
        y: y + 20,
        size: 9.5,
        font: fontRegular,
        color: rgb(0.35, 0.35, 0.35),
      });
    }
  }

  if (params.tables.length === 0) {
    const page = pdf.addPage([pageWidth, pageHeight]);
    page.drawText(`${params.restaurantName} — No active tables configured`, {
      x: 48,
      y: pageHeight - 80,
      size: 14,
      font: fontBold,
    });
  }

  const bytes = await pdf.save();
  return Buffer.from(bytes);
}
