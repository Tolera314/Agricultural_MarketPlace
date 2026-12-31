import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_HOSTED_BACKEND_URL,
  DEFAULT_HOSTED_FRONTEND_URL,
  getBackendUrl,
  getCleanEnv,
  getFrontendUrl,
  isLoopbackUrl,
} from '../config/env.js';
import {
  NotificationService,
  escapeHtml,
  normalizeEthiopianSmsPhone,
  resolveLogisticsActionPath,
  resolveNotificationActionPath,
} from '../services/notification.service.js';
import { validateGpsAccuracyMeters } from '../services/location.service.js';
import { getChapaWebhookUrl } from '../services/payment.service.js';

function restoreEnv(snapshot: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(snapshot)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

test('Env helpers strip inline # comments, quotes, whitespace, and resolve hosted URLs', () => {
  assert.equal(
    getCleanEnv('https://agricultural-market-place.vercel.app #http://localhost:3000  '),
    'https://agricultural-market-place.vercel.app'
  );
  assert.equal(getCleanEnv('"AgriMarket Ethiopia"'), 'AgriMarket Ethiopia');
  assert.equal(getCleanEnv('undefined', 'fallback-val'), 'fallback-val');
  assert.equal(isLoopbackUrl('http://localhost:3000'), true);
  assert.equal(isLoopbackUrl('https://agricultural-market-place.vercel.app'), false);

  const prevFrontend = process.env.FRONTEND_URL;
  const prevBackend = process.env.BACKEND_URL;
  const prevWebhook = process.env.CHAPA_WEBHOOK_URL;
  const prevAllowed = process.env.ALLOWED_ORIGINS;
  const prevNodeEnv = process.env.NODE_ENV;
  try {
    process.env.FRONTEND_URL = 'http://localhost:3000 #comment';
    process.env.ALLOWED_ORIGINS = 'https://agricultural-market-place.vercel.app';
    assert.equal(getFrontendUrl({ preferHosted: true }), 'https://agricultural-market-place.vercel.app');

    delete process.env.FRONTEND_URL;
    delete process.env.ALLOWED_ORIGINS;
    assert.equal(getFrontendUrl({ preferHosted: true }), DEFAULT_HOSTED_FRONTEND_URL);

    process.env.NODE_ENV = 'production';
    delete process.env.BACKEND_URL;
    delete process.env.CHAPA_WEBHOOK_URL;
    assert.equal(getBackendUrl(), DEFAULT_HOSTED_BACKEND_URL);

    const hostedWebhook = getChapaWebhookUrl();
    assert.ok(hostedWebhook.startsWith('https://'), `Expected hosted webhook URL, got ${hostedWebhook}`);
    assert.equal(hostedWebhook, `${DEFAULT_HOSTED_BACKEND_URL}/api/payment/chapa/webhook`);
    assert.doesNotMatch(hostedWebhook, /localhost|127\.0\.0\.1|#/);

    process.env.CHAPA_WEBHOOK_URL = 'https://hooks.agrimarket.et/chapa #trailing-comment';
    assert.equal(getChapaWebhookUrl(), 'https://hooks.agrimarket.et/chapa');

    process.env.FRONTEND_URL = 'https://custom-agrimarket.vercel.app/';
    assert.equal(getFrontendUrl({ preferHosted: true }), 'https://custom-agrimarket.vercel.app');
  } finally {
    restoreEnv({
      FRONTEND_URL: prevFrontend,
      BACKEND_URL: prevBackend,
      CHAPA_WEBHOOK_URL: prevWebhook,
      ALLOWED_ORIGINS: prevAllowed,
      NODE_ENV: prevNodeEnv,
    });
  }
});

test('Phone normalization, HTML escaping, and role-aware redirect path resolution work cleanly', () => {
  assert.equal(normalizeEthiopianSmsPhone('+251 911-22-33-44'), '251911223344');
  assert.equal(normalizeEthiopianSmsPhone('0911223344'), '251911223344');
  assert.equal(normalizeEthiopianSmsPhone('911223344'), '251911223344');
  assert.equal(normalizeEthiopianSmsPhone('0711223344'), '251711223344');
  assert.equal(normalizeEthiopianSmsPhone('+2510911223344'), '251911223344');
  assert.equal(normalizeEthiopianSmsPhone('002510711223344'), '251711223344');

  assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');

  assert.equal(resolveLogisticsActionPath('ORDER_SHIPPED', 'BUYER'), '/dashboard/buyer?tab=orders');
  assert.equal(resolveLogisticsActionPath('FARMER_WITHDRAWAL', 'FARMER'), '/dashboard/farmer/earnings');
  assert.equal(resolveLogisticsActionPath('FARMER_PICKUP_SCHEDULED', 'FARMER'), '/dashboard/farmer/deliveries');
  assert.equal(resolveLogisticsActionPath('SHIPMENT_ASSIGNED', 'DELIVERY_WORKER'), '/dashboard/worker?tab=intercity');
  assert.equal(resolveLogisticsActionPath('DELIVERY_ASSIGNED', 'DELIVERY_WORKER'), '/dashboard/worker?tab=deliveries');
});

test('Brevo emails and Geez SMS embed hosted FRONTEND_URL links (never localhost), escape HTML, and inspect gateway errors', async () => {
  const prevFrontend = process.env.FRONTEND_URL;
  const prevBrevoKey = process.env.BREVO_API_KEY;
  const prevGeezToken = process.env.GEEZ_SMS_TOKEN;
  const prevSender = process.env.BREVO_SENDER_EMAIL;
  const originalFetch = globalThis.fetch;

  const fetchCalls: { url: string; body: Record<string, any> }[] = [];

  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const parsedBody = init?.body ? JSON.parse(String(init.body)) : {};
    fetchCalls.push({ url: String(url), body: parsedBody });

    if (String(url).includes('api.brevo.com')) {
      return new Response(JSON.stringify({ messageId: 'msg-brevo-test-1' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (parsedBody.msg && String(parsedBody.msg).includes('FORCE_GEEZ_ERR')) {
      return new Response(JSON.stringify({ error: true, msg: 'Invalid sender' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: false, acknowledge: 'success' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    process.env.FRONTEND_URL = 'https://agricultural-market-place.vercel.app #http://localhost:3000';
    process.env.BREVO_API_KEY = 'xkeysib-test-key-not-real';
    process.env.BREVO_SENDER_EMAIL = 'verified@agrimarket.et';
    process.env.GEEZ_SMS_TOKEN = 'geez-test-token';

    await NotificationService.sendOTPVerification({
      phone: '+251911223344',
      email: 'abebe@example.com',
      fullName: 'Abebe <Admin>',
      otpCode: '654321',
    });

    await NotificationService.sendVerificationStatusNotification({
      phone: '+251911223344',
      email: 'farmer@example.com',
      fullName: 'Kebede Farmer',
      role: 'FARMER',
      status: 'REJECTED',
      reason: 'Unclear <ID> scan',
    });

    await NotificationService.sendPasswordResetOTP({
      phone: '+251911223344',
      email: 'buyer@example.com',
      fullName: 'Selam',
      otpCode: '778899',
    });

    await NotificationService.sendDraftResumptionSMS({
      phone: '0911223344',
      fullName: 'Dawit',
      role: 'DELIVERY_WORKER',
    });

    const geezReject = await NotificationService.sendSMS({
      phone: '+251911223344',
      message: 'FORCE_GEEZ_ERR',
    });
    assert.equal(geezReject.success, false);

    const brevoCalls = fetchCalls.filter((c) => c.url.includes('api.brevo.com'));
    const geezCalls = fetchCalls.filter((c) => c.url.includes('api.geezsms.com'));

    assert.equal(brevoCalls.length, 3);
    assert.equal(geezCalls.length, 5);

    // Verify OTP email: escaped HTML, textContent, hosted CTA link, no localhost
    assert.match(brevoCalls[0]!.body.htmlContent, /Abebe &lt;Admin&gt;/);
    assert.match(
      brevoCalls[0]!.body.htmlContent,
      /https:\/\/agricultural-market-place\.vercel\.app\/verify-otp/
    );
    assert.doesNotMatch(brevoCalls[0]!.body.htmlContent, /localhost|127\.0\.0\.1/);
    assert.ok(brevoCalls[0]!.body.textContent.includes('654321'));

    // Verify OTP SMS is ALWAYS sent alongside email when phone is provided
    assert.equal(geezCalls[0]!.body.phone, '251911223344');
    assert.ok(geezCalls[0]!.body.msg.includes('654321'));

    // Verify KYC rejection email points to real hosted verification-status route
    assert.match(
      brevoCalls[1]!.body.htmlContent,
      /https:\/\/agricultural-market-place\.vercel\.app\/dashboard\/farmer\/verification-status/
    );
    assert.match(brevoCalls[1]!.body.htmlContent, /Unclear &lt;ID&gt; scan/);

    // Verify Password reset email points to /reset-password cleanly without OTP in URL,
    // and password reset OTP SMS is also sent to user phone
    assert.match(
      brevoCalls[2]!.body.htmlContent,
      /href="https:\/\/agricultural-market-place\.vercel\.app\/reset-password"/
    );
    assert.equal(geezCalls[2]!.body.phone, '251911223344');
    assert.ok(geezCalls[2]!.body.msg.includes('778899'));

    // Verify Geez SMS normalized phone & hosted onboarding resume URL
    assert.equal(geezCalls[3]!.body.phone, '251911223344');
    assert.match(
      geezCalls[3]!.body.msg,
      /https:\/\/agricultural-market-place\.vercel\.app\/onboarding\/worker\?resume=true/
    );
    assert.doesNotMatch(geezCalls[3]!.body.msg, /localhost|127\.0\.0\.1/);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv({
      FRONTEND_URL: prevFrontend,
      BREVO_API_KEY: prevBrevoKey,
      GEEZ_SMS_TOKEN: prevGeezToken,
      BREVO_SENDER_EMAIL: prevSender,
    });
  }
});

test('Geez SMS handles GEEZ_SMS_API_KEY, numeric shortcode_id, 422 validation errors, and OTP SMS fallback', async () => {
  const prevApiKey = process.env.GEEZ_SMS_API_KEY;
  const prevToken = process.env.GEEZ_SMS_TOKEN;
  const prevSenderId = process.env.GEEZ_SMS_SENDER_ID;
  const prevBrevoKey = process.env.BREVO_API_KEY;
  const prevBrevoSender = process.env.BREVO_SENDER_EMAIL;
  const originalFetch = globalThis.fetch;

  const calls: Array<{ url: string; method: string; body: Record<string, any> }> = [];
  let failBrevo = true;

  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const parsedBody = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ url: String(url), method: init?.method || 'GET', body: parsedBody });

    if (String(url).includes('api.brevo.com')) {
      if (failBrevo) {
        return new Response(JSON.stringify({ message: 'Sender unverified' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ messageId: 'ok' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (parsedBody.msg === 'TRIGGER_422') {
      return new Response(
        JSON.stringify({
          message: 'The phone number format is invalid.',
          errors: { phone: ['The phone number format is invalid.'] },
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ error: false, acknowledge: 'success' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    delete process.env.GEEZ_SMS_TOKEN;
    process.env.GEEZ_SMS_API_KEY = 'primary-geez-api-key';
    process.env.GEEZ_SMS_SENDER_ID = 'AgriMarket'; // non-numeric -> must be ignored
    process.env.BREVO_API_KEY = 'xkeysib-test-key';
    process.env.BREVO_SENDER_EMAIL = 'verified@agrimarket.et';

    // 1. Registration OTP delivers SMS reliably even if email delivery fails
    const otpDelivery = await NotificationService.sendOTPVerification({
      phone: '0911223344',
      email: 'buyer@example.com',
      fullName: 'Abebe',
      otpCode: '112233',
    });
    assert.equal(otpDelivery.channel, 'SMS');
    assert.deepEqual(otpDelivery.channels, ['SMS']);
    assert.equal(otpDelivery.delivered, true);

    // 1b. When both SMS & Email succeed, BOTH channels are reported with SMS dispatched
    failBrevo = false;
    const dualDelivery = await NotificationService.sendOTPVerification({
      phone: '0911223344',
      email: 'buyer@example.com',
      fullName: 'Abebe',
      otpCode: '223344',
    });
    assert.equal(dualDelivery.channel, 'SMS');
    assert.deepEqual(dualDelivery.channels, ['SMS', 'EMAIL']);
    assert.equal(dualDelivery.delivered, true);
    failBrevo = true;

    const smsCall1 = calls.find((c) => c.url.includes('/sms/send'));
    assert.ok(smsCall1);
    assert.equal(smsCall1.body.token, 'primary-geez-api-key');
    assert.equal(smsCall1.body.phone, '251911223344');
    assert.equal(smsCall1.body.shortcode_id, undefined);
    assert.match(smsCall1.body.msg, /112233/);

    // 2. Numeric shortcode_id is included on both /sms/send and /sms/otp
    process.env.GEEZ_SMS_SENDER_ID = '9090';
    const resetDelivery = await NotificationService.sendPasswordResetOTP({
      phone: '+251711223344',
      email: 'buyer@example.com',
      fullName: 'Abebe',
      otpCode: '445566',
    });
    assert.equal(resetDelivery.channel, 'SMS');
    assert.equal(resetDelivery.delivered, true);
    const sendSmsCalls = calls.filter((c) => c.url.includes('/sms/send'));
    const smsCallReset = sendSmsCalls[sendSmsCalls.length - 1]!;
    assert.equal(smsCallReset.body.shortcode_id, '9090');
    assert.equal(smsCallReset.body.phone, '251711223344');

    const otpEndpointRes = await NotificationService.sendSMSOtp('0911223344');
    assert.equal(otpEndpointRes.success, true);
    const otpGetCall = calls.find((c) => c.url.includes('/sms/otp'))!;
    assert.match(otpGetCall.url, /shortcode_id=9090/);
    assert.match(otpGetCall.url, /phone=251911223344/);

    // 3. Laravel 422 validation message is extracted cleanly
    const errRes = await NotificationService.sendSMS({ phone: '0911223344', message: 'TRIGGER_422' });
    assert.equal(errRes.success, false);
    assert.equal(errRes.error, 'The phone number format is invalid.');
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv({
      GEEZ_SMS_API_KEY: prevApiKey,
      GEEZ_SMS_TOKEN: prevToken,
      GEEZ_SMS_SENDER_ID: prevSenderId,
      BREVO_API_KEY: prevBrevoKey,
      BREVO_SENDER_EMAIL: prevBrevoSender,
    });
  }
});

test('Role-aware notification actionPath resolver maps Admin, Superadmin, Farmer, Worker, and Buyer links accurately', () => {
  assert.equal(
    resolveNotificationActionPath({ type: 'ADMIN_WITHDRAWAL_REQUEST', role: 'ADMIN' }),
    '/dashboard/admin/transactions/withdrawals'
  );
  assert.equal(
    resolveNotificationActionPath({ type: 'ADMIN_COD_RECONCILIATION', role: 'ADMIN' }),
    '/dashboard/admin/transactions/reconciliations'
  );
  assert.equal(
    resolveNotificationActionPath({ type: 'ADMIN_FARMER_VERIFICATION', role: 'ADMIN' }),
    '/dashboard/admin/farmers'
  );
  assert.equal(
    resolveNotificationActionPath({ type: 'ADMIN_WORKER_VERIFICATION', role: 'ADMIN' }),
    '/dashboard/admin/workers'
  );
  assert.equal(
    resolveNotificationActionPath({ type: 'ADMIN_SUPPORT_TICKET', role: 'ADMIN' }),
    '/dashboard/admin/support-tickets'
  );
  assert.equal(
    resolveNotificationActionPath({ type: 'ADMIN_REPORT_SUBMITTED', role: 'ADMIN' }),
    '/dashboard/admin/reports'
  );

  assert.equal(
    resolveNotificationActionPath({ type: 'ADMIN_FARMER_VERIFICATION', role: 'SUPERADMIN' }),
    '/dashboard/superadmin/users?role=FARMER'
  );
  assert.equal(
    resolveNotificationActionPath({ type: 'ADMIN_WORKER_VERIFICATION', role: 'SUPERADMIN' }),
    '/dashboard/superadmin/users?role=DELIVERY_WORKER'
  );
  assert.equal(
    resolveNotificationActionPath({ type: 'ADMIN_REPORT_SUBMITTED', role: 'SUPERADMIN' }),
    '/dashboard/superadmin/audit-logs'
  );

  // Legacy mobile /shared/messages/* path must resolve dynamically per Web recipient role
  assert.equal(
    resolveNotificationActionPath({
      type: 'DIRECT_MESSAGE',
      role: 'FARMER',
      metadata: { conversationId: 'conv-123', actionPath: '/shared/messages/conv-123' },
    }),
    '/dashboard/farmer/messages?conversationId=conv-123'
  );
  assert.equal(
    resolveNotificationActionPath({
      type: 'DIRECT_MESSAGE',
      role: 'BUYER',
      metadata: { conversationId: 'conv-123', actionPath: '/shared/messages/conv-123' },
    }),
    '/dashboard/buyer?tab=messages&conversationId=conv-123'
  );

  const enriched = NotificationService.enrichNotificationRecord(
    {
      id: 'notif-1',
      type: 'POST_COMMENTED',
      status: 'SENT',
      readAt: null,
      metadata: { postId: 'post-99' },
    },
    'FARMER'
  );
  assert.equal(enriched.isRead, false);
  assert.equal(enriched.actionPath, '/dashboard/farmer/posts');
  assert.equal(enriched.metadata.actionPath, '/dashboard/farmer/posts');
});

test('Location accuracy validator allows 50000m coarse discovery share while enforcing strict worker limits', () => {
  assert.equal(
    validateGpsAccuracyMeters({
      accuracy: 50000,
      isManualPin: false,
      enforceStrictAccuracy: false,
    }),
    true
  );

  assert.equal(
    validateGpsAccuracyMeters({
      accuracy: 18,
      isManualPin: false,
      enforceStrictAccuracy: true,
    }),
    false
  );

  assert.throws(
    () =>
      validateGpsAccuracyMeters({
        accuracy: 850,
        isManualPin: false,
        enforceStrictAccuracy: true,
      }),
    (err: any) => err?.code === 'ACCURACY_TOO_LOW'
  );

  assert.throws(
    () =>
      validateGpsAccuracyMeters({
        accuracy: 250000,
        isManualPin: false,
        enforceStrictAccuracy: false,
      }),
    (err: any) => err?.code === 'ACCURACY_TOO_LOW'
  );
});
