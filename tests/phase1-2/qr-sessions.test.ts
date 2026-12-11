import { describe, expect, it } from 'vitest';
import {
  generateAllTablesQrZipBuffer,
  generatePrintableQrStickerSheetPdf,
  generateTableQrPngBuffer,
  generateTableQrSvg,
} from '@/lib/qr';
import { generateSecureToken } from '@/lib/security/crypto';
import {
  buildTableQrUrl,
  validateSessionClosureEligibility,
} from '@/services/tables';

describe('Phase 2 — QR Tokens, Assets & Table Session Guards', () => {
  it('generates unguessable unique QR tokens and canonical URLs', () => {
    const t1 = generateSecureToken(32);
    const t2 = generateSecureToken(32);
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(40);
    expect(buildTableQrUrl('https://restro.in/', 'spice-bistro', t1)).toBe(
      `https://restro.in/r/spice-bistro/table/${t1}`
    );
  });

  it('blocks closing a table session when orders are open or payments are unreconciled', () => {
    expect(
      validateSessionClosureEligibility([{ status: 'PREPARING', paymentStatus: 'SUCCESS' }])
    ).toEqual({
      eligible: false,
      reason: expect.stringContaining('still active'),
    });

    expect(
      validateSessionClosureEligibility([{ status: 'SERVED', paymentStatus: 'PENDING' }])
    ).toEqual({
      eligible: false,
      reason: expect.stringContaining('pending or unreconciled payments'),
    });

    expect(
      validateSessionClosureEligibility([
        { status: 'SERVED', paymentStatus: 'SUCCESS' },
        { status: 'CANCELLED', paymentStatus: 'PENDING' },
      ])
    ).toEqual({ eligible: true });
  });

  it('generates valid PNG, SVG, ZIP bundle, and printable A4 sticker PDF buffers', async () => {
    const url = 'https://restro.in/r/spice-bistro/table/tok123';
    const png = await generateTableQrPngBuffer(url);
    expect(png.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toBe(true);

    const svg = await generateTableQrSvg(url);
    expect(svg).toContain('<svg');

    const tables = [
      { tableNumber: 'A-1', qrToken: 'tok-a1', section: 'Main', capacity: 4 },
      { tableNumber: 'A-2', qrToken: 'tok-a2', section: 'Patio', capacity: 2 },
    ];

    const zip = await generateAllTablesQrZipBuffer({
      restaurantName: 'Spice Bistro',
      restaurantSlug: 'spice-bistro',
      appOrigin: 'https://restro.in',
      tables,
    });
    expect(zip.subarray(0, 2).toString('utf8')).toBe('PK');

    const pdf = await generatePrintableQrStickerSheetPdf({
      restaurantName: 'Spice Bistro',
      restaurantSlug: 'spice-bistro',
      appOrigin: 'https://restro.in',
      tables,
    });
    expect(pdf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });
});
