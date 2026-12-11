import { afterEach, describe, expect, it } from 'vitest';
import { getSmtpConfig, isSmtpConfigured, sendStaffInvitationEmail } from '@/lib/email/smtp';

describe('Phase 1 — Google SMTP Email Transport', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('detects missing or placeholder Google SMTP credentials honestly without faking delivery', async () => {
    delete process.env.SMTP_USER;
    delete process.env.SMTP_APP_PASSWORD;
    expect(isSmtpConfigured()).toBe(false);
    expect(getSmtpConfig()).toBeNull();

    const result = await sendStaffInvitationEmail({
      to: 'waiter@example.com',
      staffName: 'Suresh',
      restaurantName: 'Spice Bistro',
      role: 'WAITER',
      inviterName: 'Rajesh',
      inviteUrl: 'https://restro.in/invite/abc',
      expiresAtIso: new Date(Date.now() + 3600_000).toISOString(),
    });
    expect(result).toEqual({ sent: false, reason: 'SMTP_NOT_CONFIGURED' });
  });

  it('parses configured Google SMTP environment variables properly', () => {
    process.env.SMTP_HOST = 'smtp.gmail.com';
    process.env.SMTP_PORT = '465';
    process.env.SMTP_SECURE = 'true';
    process.env.SMTP_USER = 'ops@spicebistro.gmail.com';
    process.env.SMTP_APP_PASSWORD = 'abcd efgh ijkl mnop';
    process.env.EMAIL_FROM = 'RestroOS <ops@spicebistro.gmail.com>';

    expect(isSmtpConfigured()).toBe(true);
    expect(getSmtpConfig()).toEqual({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      user: 'ops@spicebistro.gmail.com',
      pass: 'abcd efgh ijkl mnop',
      from: 'RestroOS <ops@spicebistro.gmail.com>',
    });
  });
});
