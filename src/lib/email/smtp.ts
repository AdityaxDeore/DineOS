import 'server-only';
import nodemailer from 'nodemailer';

export interface EmailSendResult {
  sent: boolean;
  reason?: string;
  messageId?: string;
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export function getSmtpConfig(): SmtpConfig | null {
  const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = Number(process.env.SMTP_PORT || '465');
  const secure = (process.env.SMTP_SECURE || 'true').toLowerCase() !== 'false';
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_APP_PASSWORD?.trim();
  const from = (process.env.EMAIL_FROM || (user ? `RestroOS <${user}>` : '')).trim();

  if (!user || !pass || !from) return null;
  if (
    user.includes('your-restaurant-sender') ||
    pass.includes('your_16_char_gmail_app_password')
  ) {
    return null;
  }

  return { host, port, secure, user, pass, from };
}

export function isSmtpConfigured(): boolean {
  return getSmtpConfig() !== null;
}

function createTransporter(cfg: SmtpConfig) {
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
  });
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export async function sendStaffInvitationEmail(params: {
  to: string;
  staffName: string;
  restaurantName: string;
  role: string;
  inviterName: string;
  inviteUrl: string;
  expiresAtIso: string;
}): Promise<EmailSendResult> {
  const cfg = getSmtpConfig();
  if (!cfg) {
    return { sent: false, reason: 'SMTP_NOT_CONFIGURED' };
  }

  try {
    const transporter = createTransporter(cfg);
    const expiryLabel = new Date(params.expiresAtIso).toUTCString();
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #171717; background: #ffffff; border: 1px solid #e5e5e5; border-radius: 12px;">
        <p style="font-size: 13px; color: #737373; margin: 0 0 8px;">RestroOS Staff Invitation</p>
        <h1 style="font-size: 20px; font-weight: 600; margin: 0 0 16px;">Join ${escapeHtml(params.restaurantName)}</h1>
        <p style="font-size: 14px; line-height: 1.6; color: #525252; margin: 0 0 16px;">
          Hello ${escapeHtml(params.staffName)}, ${escapeHtml(params.inviterName)} has invited you to join
          <strong>${escapeHtml(params.restaurantName)}</strong> as <strong>${escapeHtml(params.role)}</strong>.
        </p>
        <p style="margin: 24px 0;">
          <a href="${escapeHtml(params.inviteUrl)}" style="display: inline-block; background: #c2410c; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-size: 14px; font-weight: 600;">
            Accept Invitation
          </a>
        </p>
        <p style="font-size: 12px; color: #737373; margin: 16px 0 0;">
          This single-use invitation expires on ${escapeHtml(expiryLabel)}.
          If the button does not work, copy this link: ${escapeHtml(params.inviteUrl)}
        </p>
      </div>
    `;

    const info = await transporter.sendMail({
      from: cfg.from,
      to: params.to,
      subject: `Invitation to join ${params.restaurantName} on RestroOS`,
      text: `Hello ${params.staffName},\n\n${params.inviterName} invited you to join ${params.restaurantName} as ${params.role}.\nAccept invitation: ${params.inviteUrl}\nExpires: ${expiryLabel}`,
      html,
    });

    return { sent: true, messageId: info.messageId };
  } catch (err) {
    return {
      sent: false,
      reason: err instanceof Error ? err.message : 'SMTP_SEND_FAILED',
    };
  }
}

export async function sendReceiptEmail(params: {
  to: string;
  restaurantName: string;
  receiptNumber: string;
  pdfBuffer: Buffer;
}): Promise<EmailSendResult> {
  const cfg = getSmtpConfig();
  if (!cfg) {
    return { sent: false, reason: 'SMTP_NOT_CONFIGURED' };
  }

  try {
    const transporter = createTransporter(cfg);
    const info = await transporter.sendMail({
      from: cfg.from,
      to: params.to,
      subject: `Your receipt ${params.receiptNumber} from ${params.restaurantName}`,
      text: `Thank you for dining at ${params.restaurantName}. Your receipt (${params.receiptNumber}) is attached.`,
      attachments: [
        {
          filename: `${params.receiptNumber}.pdf`,
          content: params.pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    return {
      sent: false,
      reason: err instanceof Error ? err.message : 'SMTP_SEND_FAILED',
    };
  }
}
