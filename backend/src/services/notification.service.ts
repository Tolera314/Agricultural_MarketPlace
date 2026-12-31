/**
 * Notification Service for AgriMarket Ethiopia
 * Handles transactional Emails via Brevo REST API v3, SMS via Geez SMS,
 * and persistent IN_APP notifications respecting user and platform governance settings.
 */

import prisma from '../config/prisma.js';
import { getCleanEnv, getFrontendUrl } from '../config/env.js';
import { getPlatformSettings } from './governance.service.js';
import { ForbiddenError, NotFoundError } from '../utils/errors.js';

interface SendEmailParams {
  to: string;
  name?: string;
  subject: string;
  htmlContent: string;
  textContent?: string;
  tags?: string[];
}

interface SendSMSParams {
  phone: string;
  message: string;
}

const REQUEST_TIMEOUT_MS = 10_000;
const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeEthiopianSmsPhone(rawPhone: string): string {
  const digitsOnly = String(rawPhone || '').replace(/[\s\-+()]/g, '');
  if (!digitsOnly) return '';
  if (digitsOnly.startsWith('00251')) {
    const rest = digitsOnly.slice(5);
    return rest.startsWith('0') ? `251${rest.slice(1)}` : `251${rest}`;
  }
  if (digitsOnly.startsWith('251')) {
    const rest = digitsOnly.slice(3);
    return rest.startsWith('0') ? `251${rest.slice(1)}` : digitsOnly;
  }
  if (digitsOnly.startsWith('09') || digitsOnly.startsWith('07')) {
    return `251${digitsOnly.slice(1)}`;
  }
  if ((digitsOnly.startsWith('9') || digitsOnly.startsWith('7')) && digitsOnly.length === 9) {
    return `251${digitsOnly}`;
  }
  return digitsOnly;
}

function extractGeezErrorMessage(data: Record<string, any>, status: number): string {
  if (typeof data?.msg === 'string' && data.msg.trim()) return data.msg.trim();
  if (typeof data?.message === 'string' && data.message.trim()) return data.message.trim();
  if (data?.errors && typeof data.errors === 'object') {
    for (const val of Object.values(data.errors)) {
      if (Array.isArray(val) && typeof val[0] === 'string' && val[0].trim()) {
        return val[0].trim();
      }
      if (typeof val === 'string' && val.trim()) {
        return val.trim();
      }
    }
  }
  return `HTTP ${status}`;
}

export function resolveNotificationActionPath(params: {
  type?: string | null | undefined;
  role?: string | null | undefined;
  metadata?: Record<string, any> | null | undefined;
}): string {
  const upperType = String(params.type || '').toUpperCase();
  const upperRole = String(params.role || '').toUpperCase();
  const meta =
    params.metadata && typeof params.metadata === 'object' ? params.metadata : {};
  const explicitPath =
    typeof meta.actionPath === 'string' && meta.actionPath.startsWith('/')
      ? meta.actionPath.trim()
      : null;

  const rolePrefix =
    upperRole === 'FARMER'
      ? '/dashboard/farmer'
      : upperRole === 'DELIVERY_WORKER'
        ? '/dashboard/worker'
        : upperRole === 'BUYER'
          ? '/dashboard/buyer'
          : upperRole === 'ADMIN'
            ? '/dashboard/admin'
            : upperRole === 'SUPERADMIN'
              ? '/dashboard/superadmin'
              : null;

  if (
    explicitPath &&
    rolePrefix &&
    explicitPath.startsWith(rolePrefix) &&
    !explicitPath.startsWith('/shared/')
  ) {
    return explicitPath;
  }

  const orderId =
    typeof meta.orderId === 'string' && meta.orderId.trim() ? meta.orderId.trim() : null;
  const conversationId =
    typeof meta.conversationId === 'string' && meta.conversationId.trim()
      ? meta.conversationId.trim()
      : null;

  if (upperRole === 'ADMIN') {
    if (upperType.includes('WITHDRAWAL') || upperType.includes('PAYOUT')) {
      return '/dashboard/admin/transactions/withdrawals';
    }
    if (upperType.includes('RECONCILIATION') || upperType.includes('COD')) {
      return '/dashboard/admin/transactions/reconciliations';
    }
    if (upperType.includes('PAYMENT') || upperType.includes('TRANSACTION')) {
      return '/dashboard/admin/transactions/payments';
    }
    if (
      upperType.includes('REPORT') ||
      upperType.includes('ESCALATION')
    ) {
      return '/dashboard/admin/reports';
    }
    if (upperType.includes('MODERATION') || upperType.includes('REVIEW')) {
      return '/dashboard/admin/moderation';
    }
    if (upperType.includes('SUPPORT') || upperType.includes('TICKET')) {
      return '/dashboard/admin/support-tickets';
    }
    if (upperType.includes('FARMER_VERIFICATION') || upperType.includes('ONBOARDING_FARMER')) {
      return '/dashboard/admin/farmers';
    }
    if (upperType.includes('WORKER_VERIFICATION') || upperType.includes('ONBOARDING_WORKER')) {
      return '/dashboard/admin/workers';
    }
    if (upperType.includes('INTERCITY') || upperType.includes('SHIPMENT')) {
      return '/dashboard/admin/intercity';
    }
    if (upperType.includes('ORDER')) {
      return '/dashboard/admin/orders';
    }
    return '/dashboard/admin/notifications';
  }

  if (upperRole === 'SUPERADMIN') {
    if (upperType.includes('FARMER_VERIFICATION') || upperType.includes('ONBOARDING_FARMER')) {
      return '/dashboard/superadmin/users?role=FARMER';
    }
    if (upperType.includes('WORKER_VERIFICATION') || upperType.includes('ONBOARDING_WORKER')) {
      return '/dashboard/superadmin/users?role=DELIVERY_WORKER';
    }
    if (upperType.includes('SECURITY')) {
      return '/dashboard/superadmin/security';
    }
    if (upperType.includes('AUDIT') || upperType.includes('REPORT') || upperType.includes('MODERATION') || upperType.includes('ESCALATION')) {
      return '/dashboard/superadmin/audit-logs';
    }
    if (upperType.includes('COMMISSION') || upperType.includes('SETTING') || upperType.includes('SUPPORT') || upperType.includes('TICKET')) {
      return '/dashboard/superadmin/settings';
    }
    if (
      upperType.includes('WITHDRAWAL') ||
      upperType.includes('RECONCILIATION') ||
      upperType.includes('PAYMENT') ||
      upperType.includes('ORDER') ||
      upperType.includes('INTERCITY')
    ) {
      return '/dashboard/superadmin/reports';
    }
    return '/dashboard/superadmin/notifications';
  }

  if (upperRole === 'FARMER') {
    if (upperType.includes('MESSAGE') || upperType.includes('CHAT') || conversationId) {
      return conversationId
        ? `/dashboard/farmer/messages?conversationId=${encodeURIComponent(conversationId)}`
        : '/dashboard/farmer/messages';
    }
    if (upperType.includes('POST_') || meta.postId) {
      return '/dashboard/farmer/posts';
    }
    if (upperType.includes('WITHDRAWAL') || upperType.includes('PAYOUT') || upperType.includes('EARNING')) {
      return '/dashboard/farmer/earnings';
    }
    if (upperType.includes('PICKUP') || upperType.includes('DELIVERY') || upperType.includes('SHIPMENT')) {
      return '/dashboard/farmer/deliveries';
    }
    if (upperType.includes('REVIEW') || upperType.includes('RATING')) {
      return '/dashboard/farmer/reviews';
    }
    if (upperType.includes('VERIFICATION') || upperType.includes('KYC')) {
      return '/dashboard/farmer/profile';
    }
    if (upperType.includes('PRODUCT') || upperType.includes('LISTING') || upperType.includes('STOCK')) {
      return '/dashboard/farmer/products';
    }
    return orderId
      ? `/dashboard/farmer/orders?orderId=${encodeURIComponent(orderId)}`
      : '/dashboard/farmer/orders';
  }

  if (upperRole === 'DELIVERY_WORKER') {
    if (upperType.includes('OFFER')) {
      return '/dashboard/worker?tab=offers';
    }
    if (upperType.includes('SHIPMENT') || upperType.includes('CORRIDOR') || upperType.includes('INTERCITY')) {
      return '/dashboard/worker?tab=intercity';
    }
    if (
      upperType.includes('RECONCILIATION') ||
      upperType.includes('COD') ||
      upperType.includes('EARNING') ||
      upperType.includes('PAYOUT')
    ) {
      return '/dashboard/worker?tab=earnings';
    }
    if (upperType.includes('VERIFICATION') || upperType.includes('KYC')) {
      return '/dashboard/worker?tab=vehicle';
    }
    if (upperType.includes('SUPPORT') || upperType.includes('INCIDENT')) {
      return '/dashboard/worker?tab=incidents';
    }
    if (upperType.includes('DELIVERY') || upperType.includes('DISPATCH') || upperType.includes('ORDER')) {
      return '/dashboard/worker?tab=deliveries';
    }
    return '/dashboard/worker?tab=deliveries';
  }

  if (upperRole === 'BUYER') {
    if (upperType.includes('MESSAGE') || upperType.includes('CHAT') || conversationId) {
      return conversationId
        ? `/dashboard/buyer?tab=messages&conversationId=${encodeURIComponent(conversationId)}`
        : '/dashboard/buyer?tab=messages';
    }
    if (upperType.includes('SUPPORT') || upperType.includes('TICKET')) {
      return orderId
        ? `/dashboard/buyer?tab=orders&orderId=${encodeURIComponent(orderId)}`
        : '/dashboard/buyer/settings';
    }
    if (upperType.includes('PRODUCT')) {
      return '/dashboard/buyer?tab=products';
    }
    return orderId
      ? `/dashboard/buyer?tab=orders&orderId=${encodeURIComponent(orderId)}`
      : '/dashboard/buyer?tab=orders';
  }

  return '/dashboard';
}

export function resolveLogisticsActionPath(type: string, role?: string | null): string {
  return resolveNotificationActionPath({ type, role });
}

function buildBrandedEmailHtml(options: {
  badge?: string;
  title: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  accentColor?: string;
  footerNote?: string;
}): string {
  const accent = options.accentColor || '#075C3B';
  const safeTitle = escapeHtml(options.title);
  const safeBadge = options.badge ? escapeHtml(options.badge) : '';
  const safeCtaLabel = options.ctaLabel ? escapeHtml(options.ctaLabel) : '';
  const safeCtaUrl = options.ctaUrl ? escapeHtml(options.ctaUrl) : '';
  const footerNote = options.footerNote
    ? escapeHtml(options.footerNote)
    : 'Need help? Contact AgriMarket support at support@agrimarket.et.';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:24px;background-color:#F4F7F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1F2937;">
  <div style="max-width:600px;margin:0 auto;background-color:#FFFFFF;border:1px solid #DCE7E0;border-radius:16px;overflow:hidden;">
    <div style="background-color:#075C3B;padding:20px 24px;text-align:center;">
      <div style="font-size:20px;font-weight:800;color:#FFFFFF;letter-spacing:0.2px;">AgriMarket Ethiopia</div>
      <div style="font-size:12px;color:#D1FAE5;margin-top:4px;">Direct Farm-to-Buyer Marketplace</div>
    </div>
    <div style="padding:28px 24px;">
      ${
        safeBadge
          ? `<div style="display:inline-block;background-color:#E8F5E9;color:${accent};font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;margin-bottom:12px;text-transform:uppercase;letter-spacing:0.5px;">${safeBadge}</div>`
          : ''
      }
      <h1 style="margin:0 0 14px 0;font-size:20px;font-weight:800;color:#111827;line-height:1.3;">${safeTitle}</h1>
      <div style="font-size:14px;line-height:1.6;color:#374151;">
        ${options.bodyHtml}
      </div>
      ${
        safeCtaLabel && safeCtaUrl
          ? `<div style="text-align:center;margin:28px 0 12px 0;">
               <a href="${safeCtaUrl}" style="display:inline-block;background-color:${accent};color:#FFFFFF;padding:13px 28px;border-radius:10px;font-size:14px;font-weight:700;text-decoration:none;">
                 ${safeCtaLabel}
               </a>
             </div>
             <p style="margin:8px 0 0 0;font-size:11px;color:#6B7280;text-align:center;word-break:break-all;">
               Or open: <a href="${safeCtaUrl}" style="color:${accent};text-decoration:underline;">${safeCtaUrl}</a>
             </p>`
          : ''
      }
    </div>
    <div style="background-color:#F9FAFB;border-top:1px solid #E5E7EB;padding:16px 24px;text-align:center;font-size:11px;color:#6B7280;line-height:1.5;">
      <div>${footerNote}</div>
      <div style="margin-top:4px;color:#9CA3AF;">&copy; ${new Date().getFullYear()} AgriMarket Ethiopia. All rights reserved.</div>
    </div>
  </div>
</body>
</html>`;
}

export class NotificationService {
  private static get brevoApiKey(): string {
    return getCleanEnv(process.env.BREVO_API_KEY);
  }

  private static get brevoSenderEmail(): string {
    const configured = getCleanEnv(process.env.BREVO_SENDER_EMAIL);
    if (configured) return configured;
    return process.env.NODE_ENV === 'production' ? '' : 'noreply@agrimarket.local';
  }

  private static get brevoSenderName(): string {
    return getCleanEnv(process.env.BREVO_SENDER_NAME, 'AgriMarket Ethiopia');
  }

  /**
   * Always resolves hosted web URL from `.env` `FRONTEND_URL` (avoiding dead localhost links in external emails/SMS).
   */
  public static get frontendUrl(): string {
    return getFrontendUrl({ preferHosted: true });
  }

  private static get geezSmsToken(): string {
    // GEEZ_SMS_API_KEY is the primary key (matches .env configuration).
    // GEEZ_SMS_TOKEN is kept as a backward-compatible alias.
    return (
      getCleanEnv(process.env.GEEZ_SMS_API_KEY) ||
      getCleanEnv(process.env.GEEZ_SMS_TOKEN)
    );
  }

  private static get geezSmsSenderId(): string {
    // GEEZ_SMS_SENDER_ID should be the numeric shortcode_id from the Geez SMS
    // dashboard — NOT the string brand name. If unset we omit it entirely.
    return getCleanEnv(process.env.GEEZ_SMS_SENDER_ID);
  }

  private static get ethioTelecomKey(): string {
    return getCleanEnv(process.env.ETHIO_TELECOM_SMS_API_KEY);
  }

  /**
   * Send transactional Email via Brevo REST API v3
   */
  public static async sendEmail(
    params: SendEmailParams
  ): Promise<{ success: boolean; messageId?: string; mocked?: boolean; error?: string }> {
    const recipient = String(params.to || '').trim();
    const { name, subject, htmlContent, textContent, tags } = params;

    if (!BASIC_EMAIL_REGEX.test(recipient)) {
      console.warn('[Brevo Skipped] Invalid recipient email address.');
      return { success: false, mocked: false, error: 'INVALID_RECIPIENT' };
    }

    const apiKey = this.brevoApiKey;
    const senderEmail = this.brevoSenderEmail;
    const senderName = this.brevoSenderName;

    if (!BASIC_EMAIL_REGEX.test(senderEmail)) {
      console.error('[Brevo Error] Invalid BREVO_SENDER_EMAIL configuration.');
      return { success: false, mocked: false, error: 'INVALID_SENDER' };
    }

    if (!apiKey) {
      if (process.env.NODE_ENV === 'production') {
        console.error('[Brevo Error] BREVO_API_KEY is missing in production; transactional email rejected.');
        return { success: false, mocked: false, error: 'BREVO_NOT_CONFIGURED' };
      }
      console.log(`\n======================================================`);
      console.log(`[Brevo Email Mock] To: ${name ? `${name} <${recipient}>` : recipient}`);
      console.log(`[Brevo Email Mock] Subject: ${subject}`);
      console.log(
        `[Brevo Email Mock] Preview: ${(textContent || htmlContent.replace(/<[^>]+>/g, ' ')).slice(0, 160)}...`
      );
      console.log(`======================================================\n`);
      return { success: true, messageId: `mock-brevo-${Date.now()}`, mocked: true };
    }

    const plainTextFallback =
      textContent ||
      htmlContent
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'api-key': apiKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            sender: {
              name: senderName,
              email: senderEmail,
            },
            replyTo: {
              name: senderName,
              email: senderEmail,
            },
            to: [
              {
                email: recipient,
                name: (name || recipient).trim(),
              },
            ],
            subject,
            htmlContent,
            textContent: plainTextFallback,
            ...(tags && tags.length > 0 ? { tags } : {}),
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        const data = (await response.json().catch(() => ({}))) as Record<string, any>;
        if (!response.ok) {
          if ((response.status >= 500 || response.status === 429 || response.status === 408) && attempt === 1) {
            await new Promise((r) => setTimeout(r, 250));
            continue;
          }
          console.error('[Brevo Error]', response.status, data?.code || data?.message || 'Send failed');
          return {
            success: false,
            mocked: false,
            error: typeof data?.message === 'string' ? data.message : `HTTP ${response.status}`,
          };
        }

        console.log(
          `[Brevo Email Sent] To: ${recipient}, Sender: ${senderEmail}, MessageId: ${data?.messageId || 'ok'}`
        );
        return {
          success: true,
          ...(typeof data?.messageId === 'string' ? { messageId: data.messageId } : {}),
          mocked: false,
        };
      } catch (err: any) {
        if (attempt === 1) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        console.error('[Brevo Exception]', err?.message || err);
        return { success: false, mocked: false, error: err?.message || 'BREVO_NETWORK_ERROR' };
      }
    }
    return { success: false, mocked: false, error: 'BREVO_SEND_FAILED' };
  }

  /**
   * Send transactional SMS via Geez SMS API
   */
  public static async sendSMS(
    params: SendSMSParams
  ): Promise<{ success: boolean; mocked?: boolean; error?: string }> {
    const cleanPhone = normalizeEthiopianSmsPhone(params.phone);
    const message = String(params.message || '').trim();

    if (!cleanPhone || cleanPhone.length < 9 || !message) {
      console.warn('[Geez SMS Skipped] Missing valid recipient phone number or message body.');
      return { success: false, mocked: false, error: 'INVALID_SMS_PARAMS' };
    }

    const token = this.geezSmsToken;
    const ethioKey = this.ethioTelecomKey;
    const senderId = this.geezSmsSenderId;

    if (!token && !ethioKey) {
      if (process.env.NODE_ENV === 'production') {
        console.error('[SMS Error] SMS gateway token is missing in production; SMS delivery rejected.');
        return { success: false, mocked: false, error: 'SMS_GATEWAY_NOT_CONFIGURED' };
      }
      console.log(`\n======================================================`);
      console.log(`[Geez SMS Mock] Recipient: ***${cleanPhone.slice(-4)}`);
      console.log(`[Geez SMS Mock] Message: ${message}`);
      console.log(`======================================================\n`);
      return { success: true, mocked: true };
    }

    if (!token && ethioKey) {
      console.warn(
        '[SMS Config Warning] ETHIO_TELECOM_SMS_API_KEY is set without a GEEZ_SMS_API_KEY/GEEZ_SMS_TOKEN; configure Geez SMS token for live SMS delivery.'
      );
      return { success: false, mocked: false, error: 'GEEZ_SMS_TOKEN_MISSING' };
    }

    if (senderId && !/^\d+$/.test(senderId)) {
      console.warn(
        `[Geez SMS Config Warning] Ignoring non-numeric GEEZ_SMS_SENDER_ID="${senderId}"; Geez SMS requires a numeric shortcode_id or blank.`
      );
    }

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        // GeezSMS API: POST https://api.geezsms.com/api/v1/sms/send
        // Body (JSON): { token, phone, msg, shortcode_id? }
        // Docs source: https://github.com/mdmasudsikdar71/geezsms-php-client
        const body: Record<string, string> = {
          token,
          phone: cleanPhone,
          msg: message,
        };
        // Only include shortcode_id when it is a numeric ID from the dashboard
        if (senderId && /^\d+$/.test(senderId)) {
          body.shortcode_id = senderId;
        }

        const response = await fetch('https://api.geezsms.com/api/v1/sms/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        const data = (await response.json().catch(() => ({}))) as Record<string, any>;
        const gatewayRejected =
          data?.error === true ||
          data?.ack === false ||
          String(data?.status || '').toLowerCase() === 'error';

        if (!response.ok || gatewayRejected) {
          if ((response.status >= 500 || response.status === 429 || response.status === 408) && attempt === 1) {
            await new Promise((r) => setTimeout(r, 250));
            continue;
          }
          const errMsg = extractGeezErrorMessage(data, response.status);
          console.error('[Geez SMS Error]', response.status, errMsg);
          return {
            success: false,
            mocked: false,
            error: errMsg,
          };
        }

        console.log(`[Geez SMS Sent] Recipient: ***${cleanPhone.slice(-4)}`);
        return { success: true, mocked: false };
      } catch (err: any) {
        if (attempt === 1) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        console.error('[Geez SMS Exception]', err?.message || err);
        return { success: false, mocked: false, error: err?.message || 'GEEZ_NETWORK_ERROR' };
      }
    }
    return { success: false, mocked: false, error: 'GEEZ_SMS_FAILED' };
  }

  /**
   * Send a raw OTP code via Geez SMS's dedicated /otp endpoint.
   * The /otp endpoint is a GET request and uses a simpler format than /send.
   * Use this when you already have the numeric OTP code and want to send it
   * directly without constructing a message body.
   *
   * API: GET https://api.geezsms.com/api/v1/sms/otp?phone=X&token=Y
   * Source: https://github.com/mdmasudsikdar71/geezsms-php-client
   */
  public static async sendSMSOtp(
    phone: string
  ): Promise<{ success: boolean; mocked?: boolean; error?: string }> {
    const cleanPhone = normalizeEthiopianSmsPhone(phone);
    if (!cleanPhone || cleanPhone.length < 9) {
      return { success: false, error: 'INVALID_PHONE' };
    }

    const token = this.geezSmsToken;
    const senderId = this.geezSmsSenderId;
    if (!token) {
      if (process.env.NODE_ENV === 'production') {
        return { success: false, mocked: false, error: 'SMS_GATEWAY_NOT_CONFIGURED' };
      }
      console.log(`[Geez OTP Mock] Would send OTP to ***${cleanPhone.slice(-4)}`);
      return { success: true, mocked: true };
    }

    const url = new URL('https://api.geezsms.com/api/v1/sms/otp');
    url.searchParams.set('phone', cleanPhone);
    url.searchParams.set('token', token);
    if (senderId && /^\d+$/.test(senderId)) {
      url.searchParams.set('shortcode_id', senderId);
    }

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await fetch(url.toString(), {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
        const failed =
          data?.error === true ||
          data?.ack === false ||
          String(data?.status ?? '').toLowerCase() === 'error';

        if (!response.ok || failed) {
          if ((response.status >= 500 || response.status === 429) && attempt === 1) {
            await new Promise((r) => setTimeout(r, 250));
            continue;
          }
          const errMsg = extractGeezErrorMessage(data as Record<string, any>, response.status);
          console.error('[Geez OTP Error]', errMsg);
          return { success: false, mocked: false, error: errMsg };
        }

        console.log(`[Geez OTP Sent] ***${cleanPhone.slice(-4)}`);
        return { success: true, mocked: false };
      } catch (err: unknown) {
        if (attempt === 1) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        const msg = err instanceof Error ? err.message : 'GEEZ_NETWORK_ERROR';
        console.error('[Geez OTP Exception]', msg);
        return { success: false, mocked: false, error: msg };
      }
    }
    return { success: false, mocked: false, error: 'GEEZ_OTP_FAILED' };
  }

  /**
   * Send OTP Verification Code.
   * Always sends SMS to the user's phone number when present, and also sends Email when a valid email is provided.
   */
  private static async dispatchOtpChannels(params: {
    phone: string;
    email?: string | null | undefined;
    fullName: string;
    smsMessage: string;
    emailSubject: string;
    emailBadge: string;
    emailTitle: string;
    emailBodyHtml: string;
    emailCtaLabel: string;
    emailCtaUrl: string;
    emailTextContent: string;
    emailTag: string;
    logLabel: string;
  }): Promise<{
    channel: 'EMAIL' | 'SMS';
    channels?: ('SMS' | 'EMAIL')[];
    recipient: string;
    delivered?: boolean;
    error?: string;
  }> {
    const cleanPhone = String(params.phone || '').trim();
    const cleanEmail =
      params.email && BASIC_EMAIL_REGEX.test(params.email.trim()) ? params.email.trim() : '';

    const [smsRes, emailRes] = await Promise.all([
      cleanPhone
        ? this.sendSMS({ phone: cleanPhone, message: params.smsMessage })
        : Promise.resolve<{ success: boolean; mocked?: boolean; error?: string } | null>(null),
      cleanEmail
        ? this.sendEmail({
            to: cleanEmail,
            name: params.fullName,
            subject: params.emailSubject,
            htmlContent: buildBrandedEmailHtml({
              badge: params.emailBadge,
              title: params.emailTitle,
              bodyHtml: params.emailBodyHtml,
              ctaLabel: params.emailCtaLabel,
              ctaUrl: params.emailCtaUrl,
            }),
            textContent: params.emailTextContent,
            tags: [params.emailTag],
          })
        : Promise.resolve<{ success: boolean; messageId?: string; mocked?: boolean; error?: string } | null>(null),
    ]);

    const channels: ('SMS' | 'EMAIL')[] = [];
    if (smsRes?.success) channels.push('SMS');
    if (emailRes?.success) channels.push('EMAIL');

    if (cleanPhone && smsRes && !smsRes.success) {
      console.error(`[NotificationService] ${params.logLabel} SMS delivery failed:`, smsRes.error || 'unknown');
    }
    if (cleanEmail && emailRes && !emailRes.success) {
      console.warn(`[NotificationService] ${params.logLabel} email delivery failed:`, emailRes.error || 'unknown');
    }

    const delivered = channels.length > 0;
    const primaryChannel: 'EMAIL' | 'SMS' =
      smsRes?.success || (!emailRes?.success && Boolean(cleanPhone)) ? 'SMS' : 'EMAIL';
    const recipient = primaryChannel === 'SMS' ? cleanPhone : cleanEmail;
    const combinedError = !delivered
      ? [smsRes?.error, emailRes?.error].filter(Boolean).join('; ') || `${params.logLabel} delivery failed`
      : undefined;

    return {
      channel: primaryChannel,
      channels,
      recipient,
      delivered,
      ...(combinedError ? { error: combinedError } : {}),
    };
  }

  /**
   * Send OTP Verification Code.
   * Always sends SMS to the user's phone number when present, and also sends Email when a valid email is provided.
   */
  public static async sendOTPVerification(user: {
    phone: string;
    email?: string | null | undefined;
    fullName: string;
    otpCode: string;
  }): Promise<{
    channel: 'EMAIL' | 'SMS';
    channels?: ('SMS' | 'EMAIL')[] | undefined;
    recipient: string;
    delivered?: boolean | undefined;
    error?: string | undefined;
  }> {
    const { phone, email, fullName, otpCode } = user;
    const frontendUrl = this.frontendUrl;
    const verifyUrl = `${frontendUrl}/verify-otp`;
    const bodyHtml = `
      <p style="margin:0 0 12px 0;">Hello <strong>${escapeHtml(fullName)}</strong>,</p>
      <p style="margin:0 0 16px 0;">Thank you for registering with AgriMarket Ethiopia. Enter the 6-digit verification code below to activate your account:</p>
      <div style="margin:24px 0;text-align:center;">
        <div style="display:inline-block;background-color:#F0FDF4;border:2px dashed #059669;padding:16px 36px;border-radius:12px;">
          <span style="font-size:32px;font-weight:900;letter-spacing:8px;color:#047857;font-family:monospace;">${escapeHtml(otpCode)}</span>
        </div>
      </div>
      <p style="margin:0;color:#6B7280;font-size:13px;">
        This code expires in <strong>15 minutes</strong>. If you did not create an AgriMarket account, you can safely ignore this message.
      </p>
    `;

    return this.dispatchOtpChannels({
      phone,
      email,
      fullName,
      smsMessage: `AgriMarket: Your verification code is ${otpCode}. Valid for 15 minutes. Never share this code with anyone.`,
      emailSubject: `Your AgriMarket Verification Code: ${otpCode}`,
      emailBadge: 'Account Verification',
      emailTitle: 'Verify Your Account',
      emailBodyHtml: bodyHtml,
      emailCtaLabel: 'Open Verification Page',
      emailCtaUrl: verifyUrl,
      emailTextContent: `Hello ${fullName}, your AgriMarket verification code is ${otpCode} (valid for 15 minutes). Complete verification at: ${verifyUrl}`,
      emailTag: 'otp-verification',
      logLabel: 'OTP',
    });
  }

  /**
   * Send Welcome Notification upon successful account verification
   */
  public static async sendWelcomeNotification(user: {
    phone: string;
    email?: string | null;
    fullName: string;
  }): Promise<void> {
    const { phone, email, fullName } = user;
    const frontendUrl = this.frontendUrl;
    const dashboardUrl = `${frontendUrl}/dashboard`;

    if (email && BASIC_EMAIL_REGEX.test(email.trim())) {
      const bodyHtml = `
        <p style="margin:0 0 12px 0;">Hello <strong>${escapeHtml(fullName)}</strong>,</p>
        <p style="margin:0 0 12px 0;">Your account has been verified successfully. Welcome to Ethiopia's direct agricultural marketplace connecting verified farmers, buyers, and local/inter-city couriers.</p>
      `;

      await this.sendEmail({
        to: email.trim(),
        name: fullName,
        subject: `Welcome to AgriMarket Ethiopia, ${fullName}!`,
        htmlContent: buildBrandedEmailHtml({
          badge: 'Account Active',
          title: 'Welcome to AgriMarket Ethiopia',
          bodyHtml,
          ctaLabel: 'Go to Your Dashboard',
          ctaUrl: dashboardUrl,
        }),
        textContent: `Welcome to AgriMarket Ethiopia, ${fullName}! Access your dashboard anytime at: ${dashboardUrl}`,
        tags: ['welcome'],
      });
      return;
    }

    await this.sendSMS({
      phone,
      message: `Welcome to AgriMarket, ${fullName}! Your account is verified. Explore fresh harvests and direct trade at: ${frontendUrl}`,
    });
  }

  /**
   * Send SMS for Application Draft Resumption
   */
  public static async sendDraftResumptionSMS(params: {
    phone: string;
    fullName: string;
    role: string;
  }): Promise<void> {
    const { phone, fullName, role } = params;
    const frontendUrl = this.frontendUrl;
    const roleSlug = role === 'FARMER' ? 'farmer' : 'worker';
    const resumeUrl = `${frontendUrl}/onboarding/${roleSlug}?resume=true`;

    const message = `AgriMarket: Hello ${fullName}, your ${role.toLowerCase()} onboarding draft is saved. Resume anytime at: ${resumeUrl}`;
    await this.sendSMS({
      phone,
      message,
    });
  }

  /**
   * Send Admin Verification Status Update (Approved or Changes Requested)
   */
  public static async sendVerificationStatusNotification(params: {
    userId?: string;
    phone: string;
    email?: string | null;
    fullName: string;
    role: 'FARMER' | 'DELIVERY_WORKER';
    status: 'VERIFIED' | 'REJECTED';
    reason?: string | null;
  }): Promise<void> {
    const { userId, phone, email, fullName, role, status, reason } = params;
    const frontendUrl = this.frontendUrl;
    const roleTitle = role === 'FARMER' ? 'Farmer' : 'Delivery Courier';
    const roleSlug = role === 'FARMER' ? 'farmer' : 'worker';
    const dashboardPath =
      status === 'VERIFIED'
        ? `/dashboard/${roleSlug}`
        : `/dashboard/${roleSlug}/verification-status`;
    const actionUrl = `${frontendUrl}${dashboardPath}`;

    const settings = await getPlatformSettings().catch(() => null);
    const inAppOk = settings ? settings.notifications.inAppEnabled : true;
    const smsOk = settings ? settings.notifications.smsEnabled : true;
    const emailOk = settings ? settings.notifications.emailEnabled : true;

    if (userId && inAppOk) {
      await prisma.notification
        .create({
          data: {
            userId,
            title:
              status === 'VERIFIED'
                ? `${roleTitle} Account Verified`
                : `${roleTitle} Verification Update Required`,
            message:
              status === 'VERIFIED'
                ? `Congratulations ${fullName}! Your ${roleTitle} account has been approved by administrators.`
                : `Your ${roleTitle} application requires updates: ${reason || 'Please review your submitted documents.'}`,
            type: `VERIFICATION_${status}`,
            channel: 'IN_APP',
            status: 'SENT',
            sentAt: new Date(),
            metadata: { role, status, reason: reason || null, actionPath: dashboardPath, actionUrl },
          },
        })
        .catch((err) => console.warn('[Verification In-App Notification Error]', err?.message || err));
    }

    if (status === 'VERIFIED') {
      const smsMessage = `AgriMarket: Congratulations ${fullName}! Your ${roleTitle} application is APPROVED. Open dashboard: ${actionUrl}`;
      if (smsOk && phone) {
        await this.sendSMS({ phone, message: smsMessage });
      }

      if (emailOk && email && BASIC_EMAIL_REGEX.test(email.trim())) {
        await this.sendEmail({
          to: email.trim(),
          name: fullName,
          subject: `Congratulations! Your AgriMarket ${roleTitle} Account is Verified`,
          htmlContent: buildBrandedEmailHtml({
            badge: 'KYC Approved',
            title: `Congratulations, ${fullName}!`,
            bodyHtml: `<p style="margin:0;">Your <strong>${escapeHtml(roleTitle)}</strong> application has been approved by our verification team. You can now access full marketplace operations.</p>`,
            ctaLabel: `Open ${roleTitle} Dashboard`,
            ctaUrl: actionUrl,
          }),
          textContent: `Congratulations ${fullName}! Your ${roleTitle} account is approved. Access your dashboard: ${actionUrl}`,
          tags: ['verification-approved'],
        });
      }
      return;
    }

    const note = reason ? `Reason: "${reason}".` : 'Please review your submitted documents.';
    const smsMessage = `AgriMarket: Hello ${fullName}, your ${roleTitle} application needs updates. ${note} Review: ${actionUrl}`;
    if (smsOk && phone) {
      await this.sendSMS({ phone, message: smsMessage });
    }

    if (emailOk && email && BASIC_EMAIL_REGEX.test(email.trim())) {
      await this.sendEmail({
        to: email.trim(),
        name: fullName,
        subject: `Updates Required for Your AgriMarket ${roleTitle} Application`,
        htmlContent: buildBrandedEmailHtml({
          badge: 'Action Required',
          title: 'Updates Required for Your Application',
          accentColor: '#B91C1C',
          bodyHtml: `
            <p style="margin:0 0 12px 0;">Hello <strong>${escapeHtml(fullName)}</strong>, our verification team reviewed your ${escapeHtml(roleTitle)} submission and noted:</p>
            <blockquote style="background-color:#FEF2F2;border-left:4px solid #EF4444;padding:12px 14px;margin:16px 0;color:#991B1B;border-radius:6px;">
              ${escapeHtml(reason || 'Document verification could not be completed. Please upload clearer document copies.')}
            </blockquote>
          `,
          ctaLabel: 'Update Documents Now',
          ctaUrl: actionUrl,
        }),
        textContent: `Hello ${fullName}, your ${roleTitle} application requires updates. ${note} Update documents at: ${actionUrl}`,
        tags: ['verification-rejected'],
      });
    }
  }

  /**
   * Send Password Recovery OTP Code
   */
  public static async sendPasswordResetOTP(params: {
    phone: string;
    email?: string | null | undefined;
    fullName: string;
    otpCode: string;
  }): Promise<{
    channel: 'EMAIL' | 'SMS';
    channels?: ('SMS' | 'EMAIL')[] | undefined;
    recipient: string;
    delivered?: boolean | undefined;
    error?: string | undefined;
  }> {
    const { phone, email, fullName, otpCode } = params;
    const frontendUrl = this.frontendUrl;
    const resetUrl = `${frontendUrl}/reset-password`;
    const bodyHtml = `
      <p style="margin:0 0 12px 0;">Hello <strong>${escapeHtml(fullName)}</strong>,</p>
      <p style="margin:0 0 16px 0;">We received a request to reset your AgriMarket password. Enter this single-use 6-digit code on the recovery screen:</p>
      <div style="text-align:center;margin:24px 0;">
        <div style="display:inline-block;background-color:#F0FDF4;border:2px dashed #059669;border-radius:12px;padding:16px 36px;">
          <span style="font-size:32px;font-weight:900;letter-spacing:8px;color:#047857;font-family:monospace;">${escapeHtml(otpCode)}</span>
        </div>
      </div>
      <p style="margin:0;color:#6B7280;font-size:13px;">
        This code expires in <strong>15 minutes</strong>. If you did not request a password reset, ignore this message or contact support.
      </p>
    `;

    return this.dispatchOtpChannels({
      phone,
      email,
      fullName,
      smsMessage: `AgriMarket: Your password reset verification code is ${otpCode}. Expires in 15 minutes. Never share this code.`,
      emailSubject: `AgriMarket Password Reset Code: ${otpCode}`,
      emailBadge: 'Password Recovery',
      emailTitle: 'Reset Your Password',
      emailBodyHtml: bodyHtml,
      emailCtaLabel: 'Open Password Reset Page',
      emailCtaUrl: resetUrl,
      emailTextContent: `Hello ${fullName}, your AgriMarket password reset code is ${otpCode} (valid for 15 minutes). Reset at: ${resetUrl}`,
      emailTag: 'password-reset-otp',
      logLabel: 'Password reset OTP',
    });
  }

  /**
   * Send Password Reset Success Confirmation Alert
   */
  public static async sendPasswordResetSuccessNotification(params: {
    phone: string;
    email?: string | null;
    fullName: string;
  }): Promise<void> {
    const { phone, email, fullName } = params;
    const frontendUrl = this.frontendUrl;
    const loginUrl = `${frontendUrl}/login`;
    const timeString = new Date().toUTCString();

    if (email && BASIC_EMAIL_REGEX.test(email.trim())) {
      const bodyHtml = `
        <p style="margin:0 0 12px 0;">Hello <strong>${escapeHtml(fullName)}</strong>,</p>
        <p style="margin:0 0 12px 0;">Your AgriMarket account password was updated on <strong>${escapeHtml(timeString)}</strong>. Previous sessions have been safely signed out.</p>
        <p style="margin:0;color:#DC2626;font-size:12px;">
          If you did not make this change, please contact <a href="mailto:support@agrimarket.et" style="color:#DC2626;font-weight:700;">support@agrimarket.et</a> immediately.
        </p>
      `;

      await this.sendEmail({
        to: email.trim(),
        name: fullName,
        subject: 'Your AgriMarket Password Has Been Reset',
        htmlContent: buildBrandedEmailHtml({
          badge: 'Security Notice',
          title: 'Password Successfully Reset',
          bodyHtml,
          ctaLabel: 'Sign In to AgriMarket',
          ctaUrl: loginUrl,
        }),
        textContent: `Hello ${fullName}, your AgriMarket password was reset on ${timeString}. Sign in at: ${loginUrl}`,
        tags: ['password-reset-success'],
      });
      return;
    }

    const message = `AgriMarket Security: Your account password was reset. Sign in: ${loginUrl}. If this was not you, contact support immediately.`;
    await this.sendSMS({ phone, message });
  }

  /**
   * Non-blocking Inter-City Logistics, Order, Payment & Freight Notification.
   * Persists IN_APP Notification record + dispatches optional SMS/Email without blocking business transactions.
   */
  public static async notifyUserLogisticsEvent(params: {
    userId: string;
    title: string;
    message: string;
    type: string;
    metadata?: Record<string, any>;
    sendSms?: boolean;
    sendEmail?: boolean;
  }): Promise<void> {
    try {
      const [user, settings] = await Promise.all([
        prisma.user.findUnique({
          where: { id: params.userId },
          select: {
            id: true,
            role: true,
            fullName: true,
            phone: true,
            email: true,
            userProfile: { select: { orderSmsUpdates: true, preferredLanguage: true } },
            farmerProfile: { select: { notificationPreferences: true } },
          },
        }),
        getPlatformSettings().catch(() => null),
      ]);
      if (!user) return;

      const inAppEnabled = settings ? settings.notifications.inAppEnabled : true;
      const smsEnabled = settings ? settings.notifications.smsEnabled : true;
      const emailEnabled = settings ? settings.notifications.emailEnabled : true;

      const frontendUrl = this.frontendUrl;
      const actionPath = resolveNotificationActionPath({
        type: params.type,
        role: user.role,
        metadata: params.metadata,
      });
      const actionUrl = `${frontendUrl}${actionPath}`;

      const farmerPrefs = (user.farmerProfile?.notificationPreferences as Record<string, any> | null) || null;
      const isOrderType = params.type.includes('ORDER');
      const isCourierType =
        params.type.includes('DELIVERY') ||
        params.type.includes('COURIER') ||
        params.type.includes('SHIPMENT');
      const isEssentialSecurityOrOtp =
        params.type.includes('OTP') ||
        params.type.includes('SECURITY') ||
        params.metadata?.isDeliveryOtp === true;
      const userOrderSmsOptIn = user.userProfile?.orderSmsUpdates !== false;
      const farmerAllowsSms =
        !farmerPrefs ||
        ((!isOrderType || farmerPrefs.smsOnNewOrder !== false) &&
          (!isCourierType || farmerPrefs.courierArrivalNotice !== false));
      const userAllowsSms = isEssentialSecurityOrOtp || (userOrderSmsOptIn && farmerAllowsSms);

      if (inAppEnabled) {
        const createdNotif = await prisma.notification.create({
          data: {
            userId: user.id,
            title: params.title,
            message: params.message,
            type: params.type,
            channel: 'IN_APP',
            status: 'SENT',
            sentAt: new Date(),
            metadata: {
              ...(params.metadata || {}),
              actionPath,
              actionUrl,
            } as any,
          },
        });
        import('../socket.js')
          .then(({ emitUserNotification }) => {
            emitUserNotification({
              userId: user.id,
              notification: {
                id: createdNotif.id,
                title: createdNotif.title,
                message: createdNotif.message,
                type: createdNotif.type,
                metadata: (createdNotif.metadata as Record<string, any> | null) ?? null,
                createdAt: createdNotif.createdAt,
              },
            });
          })
          .catch(() => {});
      }

      if (params.sendSms && smsEnabled && userAllowsSms && user.phone) {
        const smsText = `AgriMarket: ${params.message} Details: ${actionUrl}`;
        this.sendSMS({
          phone: user.phone,
          message: smsText,
        }).catch((err) =>
          console.warn('[NotificationService] SMS delivery warning:', err?.message || err)
        );
      }

      if (params.sendEmail && emailEnabled && user.email && BASIC_EMAIL_REGEX.test(user.email.trim())) {
        this.sendEmail({
          to: user.email.trim(),
          name: user.fullName,
          subject: `AgriMarket: ${params.title}`,
          htmlContent: buildBrandedEmailHtml({
            badge: params.type.replace(/_/g, ' '),
            title: params.title,
            bodyHtml: `<p style="margin:0 0 12px 0;">Hello <strong>${escapeHtml(user.fullName)}</strong>,</p><p style="margin:0;">${escapeHtml(params.message)}</p>`,
            ctaLabel: 'Open in AgriMarket',
            ctaUrl: actionUrl,
          }),
          textContent: `Hello ${user.fullName}, ${params.message} View details at: ${actionUrl}`,
          tags: ['logistics-event'],
        }).catch((err) =>
          console.warn('[NotificationService] Email delivery warning:', err?.message || err)
        );
      }

      // Non-blocking mobile push notification delivery via Expo Push API
      this.sendExpoPushNotification({
        userId: user.id,
        title: params.title,
        body: params.message,
        data: {
          type: params.type,
          actionPath,
          ...(params.metadata || {}),
        },
      }).catch((err) =>
        console.warn('[NotificationService] Expo push delivery warning:', err?.message || err)
      );
    } catch (err: any) {
      console.warn('[NotificationService] Logistics notification skipped:', err?.message || err);
    }
  }

  /**
   * Sends push notifications to a user's active mobile Expo tokens via Expo Push API v2
   * and automatically deactivates unregistered tokens.
   */
  public static async sendExpoPushNotification(params: {
    userId: string;
    title: string;
    body: string;
    data?: Record<string, any>;
  }): Promise<{ sent: number }> {
    const tokens = await prisma.devicePushToken.findMany({
      where: { userId: params.userId, isActive: true },
      select: { id: true, token: true },
      take: 10,
    });
    if (tokens.length === 0) return { sent: 0 };

    const expoTokens = tokens.filter(
      (t) => t.token.startsWith('ExponentPushToken[') || t.token.startsWith('ExpoPushToken[')
    );
    if (expoTokens.length === 0) return { sent: 0 };

    const messages = expoTokens.map((t) => ({
      to: t.token,
      sound: 'default',
      title: params.title,
      body: params.body,
      data: params.data || {},
    }));

    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const json = (await res.json().catch(() => ({}))) as {
      data?: Array<{ status?: string; details?: { error?: string } }>;
    };

    if (Array.isArray(json?.data)) {
      const deadIds: string[] = [];
      json.data.forEach((ticket, idx) => {
        if (ticket?.status === 'error' && ticket?.details?.error === 'DeviceNotRegistered') {
          const dead = expoTokens[idx];
          if (dead) deadIds.push(dead.id);
        }
      });
      if (deadIds.length > 0) {
        await prisma.devicePushToken.updateMany({
          where: { id: { in: deadIds } },
          data: { isActive: false },
        });
      }
    }

    return { sent: expoTokens.length };
  }

  public static enrichNotificationRecord<T extends Record<string, any>>(
    notif: T,
    role?: string | null
  ): T & { isRead: boolean; actionPath: string; metadata: Record<string, any> } {
    const rawMeta =
      notif.metadata && typeof notif.metadata === 'object' && !Array.isArray(notif.metadata)
        ? (notif.metadata as Record<string, any>)
        : {};
    const actionPath = resolveNotificationActionPath({
      type: notif.type,
      role,
      metadata: rawMeta,
    });
    const isRead = Boolean(notif.readAt || notif.status === 'READ');
    return {
      ...notif,
      isRead,
      actionPath,
      metadata: {
        ...rawMeta,
        actionPath,
      },
    };
  }

  public static async listUserNotifications(
    userId: string,
    role: string | null | undefined,
    options?: {
      page?: number | undefined;
      limit?: number | undefined;
      unreadOnly?: boolean | undefined;
      type?: string | undefined;
    }
  ) {
    const page = Math.max(1, Math.floor(Number(options?.page) || 1));
    const limit = Math.min(50, Math.max(1, Math.floor(Number(options?.limit) || 20)));
    const skip = (page - 1) * limit;
    const typeFilter = options?.type?.trim();

    const baseWhere: Record<string, any> = { userId };
    if (options?.unreadOnly) {
      baseWhere.readAt = null;
    }
    if (typeFilter && typeFilter !== 'ALL') {
      baseWhere.type = { contains: typeFilter, mode: 'insensitive' };
    }

    const [total, unreadCount, rows] = await Promise.all([
      prisma.notification.count({ where: baseWhere }),
      prisma.notification.count({ where: { userId, readAt: null } }),
      prisma.notification.findMany({
        where: baseWhere,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    const notifications = rows.map((row) => this.enrichNotificationRecord(row, role));
    return {
      notifications,
      unreadCount,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        unreadCount,
      },
    };
  }

  public static async markSingleNotificationRead(
    userId: string,
    role: string | null | undefined,
    notifId: string
  ) {
    const existing = await prisma.notification.findUnique({ where: { id: notifId } });
    if (!existing) {
      throw new NotFoundError('notification', 'NOTIFICATION_NOT_FOUND');
    }
    if (existing.userId !== userId) {
      throw new ForbiddenError(
        'You are not authorized to modify another user’s notification.',
        'FORBIDDEN_NOTIFICATION'
      );
    }

    const updated =
      existing.readAt && existing.status === 'READ'
        ? existing
        : await prisma.notification.update({
            where: { id: notifId },
            data: {
              readAt: existing.readAt ?? new Date(),
              status: 'READ',
            },
          });

    const unreadCount = await prisma.notification.count({
      where: { userId, readAt: null },
    });

    return {
      notification: this.enrichNotificationRecord(updated, role),
      unreadCount,
    };
  }

  public static async markAllNotificationsRead(userId: string) {
    const result = await prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: {
        readAt: new Date(),
        status: 'READ',
      },
    });
    return {
      updatedCount: result.count,
      unreadCount: 0,
    };
  }

  /**
   * Broadcasts an actionable IN_APP + Socket.IO notification to all active ADMIN & SUPERADMIN accounts.
   */
  public static async notifyAdminsAndSuperadmins(params: {
    title: string;
    message: string;
    type: string;
    metadata?: Record<string, any> | undefined;
    excludeUserId?: string | undefined;
  }): Promise<void> {
    try {
      const settings = await getPlatformSettings().catch(() => null);
      if (settings && settings.notifications.inAppEnabled === false) return;

      const admins = await prisma.user.findMany({
        where: {
          role: { in: ['ADMIN', 'SUPERADMIN'] },
          isActive: true,
          ...(params.excludeUserId ? { id: { not: params.excludeUserId } } : {}),
        },
        select: { id: true, role: true },
      });
      if (admins.length === 0) return;

      const now = new Date();
      const createdList = await Promise.all(
        admins.map((adm) => {
          const actionPath = resolveNotificationActionPath({
            type: params.type,
            role: adm.role,
            metadata: params.metadata,
          });
          return prisma.notification.create({
            data: {
              userId: adm.id,
              title: params.title,
              message: params.message,
              type: params.type,
              channel: 'IN_APP',
              status: 'SENT',
              sentAt: now,
              metadata: {
                ...(params.metadata || {}),
                actionPath,
              } as any,
            },
          });
        })
      );

      import('../socket.js')
        .then(({ emitUserNotification }) => {
          for (const notif of createdList) {
            emitUserNotification({
              userId: notif.userId,
              notification: {
                id: notif.id,
                title: notif.title,
                message: notif.message,
                type: notif.type,
                metadata: (notif.metadata as Record<string, any> | null) ?? null,
                createdAt: notif.createdAt,
              },
            });
          }
        })
        .catch(() => {});
    } catch (err: any) {
      console.warn('[NotificationService] Admin broadcast skipped:', err?.message || err);
    }
  }
}
