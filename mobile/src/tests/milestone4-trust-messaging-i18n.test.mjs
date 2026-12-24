import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Milestone 4 chatSync handles jittered backoff, monotonic statuses, and id/clientMessageId deduplication', async () => {
  const {
    computeJitteredBackoffMs,
    mergeAndDeduplicateMessages,
    resolveChatMessageStatus,
  } = await import('../utils/chatSync.ts');

  assert.equal(computeJitteredBackoffMs(0, 1000, 30_000, 0), 750);
  assert.equal(computeJitteredBackoffMs(0, 1000, 30_000, 1), 1250);
  assert.equal(computeJitteredBackoffMs(2, 1000, 30_000, 0.5), 4000);
  assert.ok(computeJitteredBackoffMs(20, 1000, 30_000, 1) <= 37_500);

  assert.equal(
    resolveChatMessageStatus({
      id: 'm1',
      conversationId: 'c1',
      senderId: 'u1',
      content: 'hi',
      createdAt: '2026-10-01T10:00:00Z',
      deliveryStatus: 'sending',
    }),
    'sending'
  );
  assert.equal(
    resolveChatMessageStatus({
      id: 'm2',
      conversationId: 'c1',
      senderId: 'u1',
      content: 'hi',
      createdAt: '2026-10-01T10:00:00Z',
      deliveryStatus: 'delivered',
      isRead: true,
    }),
    'read'
  );

  // Optimistic temporary message replaced cleanly by server DB message via clientMessageId,
  // and stale 'sent' payload does not downgrade an already-'read' status.
  const merged = mergeAndDeduplicateMessages(
    [
      {
        id: 'tmp-1',
        clientMessageId: 'cid-abc',
        conversationId: 'c1',
        senderId: 'u1',
        content: 'On my way',
        createdAt: '2026-10-01T10:00:01.000Z',
        deliveryStatus: 'sending',
      },
      {
        id: 'db-2',
        conversationId: 'c1',
        senderId: 'u1',
        content: 'Second message',
        createdAt: '2026-10-01T10:00:02.000Z',
        isRead: true,
        deliveryStatus: 'read',
      },
    ],
    [
      {
        id: 'db-1',
        clientMessageId: 'cid-abc',
        conversationId: 'c1',
        senderId: 'u1',
        content: 'On my way',
        createdAt: '2026-10-01T10:00:01.500Z',
        deliveryStatus: 'delivered',
      },
      {
        id: 'db-2',
        conversationId: 'c1',
        senderId: 'u1',
        content: 'Second message',
        createdAt: '2026-10-01T10:00:02.000Z',
        isRead: false,
        deliveryStatus: 'sent',
      },
    ]
  );

  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'db-1');
  assert.equal(merged[0].clientMessageId, 'cid-abc');
  assert.equal(merged[0].deliveryStatus, 'delivered');
  assert.equal(merged[1].id, 'db-2');
  assert.equal(merged[1].deliveryStatus, 'read');
  assert.equal(merged[1].isRead, true);
});

test('Milestone 4 messageApi supports cursor pagination & clientMessageId, and socketClient manages chat rooms cleanly', async () => {
  const { setAccessToken } = await import('../services/api.ts');
  const { messageApi } = await import('../services/messageApi.ts');
  const {
    disconnectSocket,
    emitChatDelivered,
    emitChatRead,
    getJoinedChatRoomCount,
    joinChatRoom,
    leaveChatRoom,
    sendChatMessageOverSocket,
  } = await import('../services/socketClient.ts');
  const { __getLastMockSocket } = await import('socket.io-client');

  const captured = [];
  const originalFetch = globalThis.fetch;
  setAccessToken('jwt-m4-token');

  globalThis.fetch = async (url, init = {}) => {
    captured.push({
      url: String(url),
      method: init.method || 'GET',
      body: init.body ? JSON.parse(String(init.body)) : null,
    });
    return new Response(JSON.stringify({ success: true, data: { messages: [] } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    await messageApi.messages('conv-42', {
      limit: 25,
      before: '2026-10-01T08:00:00.000Z',
      after: '2026-10-01T09:00:00.000Z',
    });
    await messageApi.sendMessage('conv-42', 'Fresh teff ready', 'cid-teff-1');

    assert.match(
      captured[0].url,
      /\/api\/messages\/conversations\/conv-42\?limit=25&before=2026-10-01T08%3A00%3A00\.000Z&after=2026-10-01T09%3A00%3A00\.000Z$/
    );
    assert.equal(captured[1].method, 'POST');
    assert.deepEqual(captured[1].body, {
      content: 'Fresh teff ready',
      clientMessageId: 'cid-teff-1',
    });

    const joinAck = await joinChatRoom('conv-42');
    assert.equal(joinAck.ok, true);
    assert.equal(getJoinedChatRoomCount(), 1);

    emitChatDelivered('conv-42', 'msg-1');
    emitChatRead('conv-42');
    const sockSend = await sendChatMessageOverSocket({
      conversationId: 'conv-42',
      content: 'Delivered cleanly',
      clientMessageId: 'cid-sock-1',
    });
    assert.equal(sockSend.ok, false); // mock ack returns { ok: true } without .data unless server echoes created message

    const mockSock = __getLastMockSocket();
    assert.ok(mockSock);
    const events = mockSock.emitted.map((e) => e.ev);
    assert.ok(events.includes('chat:join'));
    assert.ok(events.includes('chat:delivered'));
    assert.ok(events.includes('chat:read'));
    assert.ok(events.includes('chat:message'));

    leaveChatRoom('conv-42');
    assert.equal(getJoinedChatRoomCount(), 0);
    assert.ok(mockSock.emitted.some((e) => e.ev === 'chat:leave'));

    disconnectSocket();
    const offlineRes = await sendChatMessageOverSocket({
      conversationId: 'conv-42',
      content: 'Should trigger REST fallback',
      clientMessageId: 'cid-fallback',
    });
    assert.equal(offlineRes.ok, false);
  } finally {
    disconnectSocket();
    setAccessToken(null);
    globalThis.fetch = originalFetch;
  }
});

test('Milestone 4 i18n provides 100% key parity across English, Amharic, and Afaan Oromo', async () => {
  const { AM_DICT, EN_DICT, OM_DICT, SUPPORTED_LANGUAGES, t } = await import('../lib/i18n.ts');

  const enKeys = Object.keys(EN_DICT);
  assert.ok(enKeys.length >= 50, `Expected comprehensive i18n coverage, found ${enKeys.length} keys`);

  for (const lang of SUPPORTED_LANGUAGES) {
    assert.equal(lang.coverage, 'complete', `${lang.code} coverage should be complete`);
  }

  for (const key of enKeys) {
    assert.equal(typeof AM_DICT[key], 'string', `Missing Amharic translation for ${key}`);
    assert.ok(AM_DICT[key].trim().length > 0, `Empty Amharic translation for ${key}`);

    assert.equal(typeof OM_DICT[key], 'string', `Missing Afaan Oromo translation for ${key}`);
    assert.ok(OM_DICT[key].trim().length > 0, `Empty Afaan Oromo translation for ${key}`);

    assert.notEqual(AM_DICT[key], EN_DICT[key], `Amharic translation for ${key} duplicates English`);
  }

  assert.equal(t('am', 'legal.privacyPolicy'), 'የግላዊነት ፖሊሲ');
  assert.equal(t('om', 'location.privacyTitle'), 'To’annoo Bakkaafi Iccitii');
});

test('Milestone 4 LocationConsentCard and LegalAndAboutScreen render cleanly without crash', async () => {
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { AuthProvider } = await import('../contexts/AuthContext.tsx');
  const { ThemeProvider } = await import('../contexts/ThemeContext.tsx');
  const { ToastProvider } = await import('../contexts/ToastContext.tsx');
  const { LocationConsentCard } = await import('../components/location/LocationConsentCard.tsx');
  const LegalScreen = (await import('../app/shared/legal.tsx')).default;

  const html = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(
        ToastProvider,
        null,
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            'div',
            null,
            React.createElement(LocationConsentCard, { source: 'ACCOUNT_SETTINGS' }),
            React.createElement(LegalScreen, null)
          )
        )
      )
    )
  );

  assert.match(html, /Location &amp; Privacy Control/);
  assert.match(html, /Update GPS Position/);
  assert.match(html, /Revoke Location History/);
  assert.match(html, /AgriMarket Trust &amp; Legal/);
  assert.match(html, /AgriMarket Privacy Policy/);
  assert.match(html, /privacy@agrimarket\.et/);
});

test('Milestone 4 public worker reputation screen enforces strict privacy boundary and order/farmer wiring', async () => {
  const workerSource = await fs.readFile(
    path.join(SRC_ROOT, 'app', 'shared', 'worker', '[id].tsx'),
    'utf8'
  );
  const orderSource = await fs.readFile(
    path.join(SRC_ROOT, 'app', 'shared', 'order', '[id].tsx'),
    'utf8'
  );
  const farmerSource = await fs.readFile(
    path.join(SRC_ROOT, 'app', 'shared', 'farmer', '[id].tsx'),
    'utf8'
  );

  assert.match(workerSource, /socialApi\.getWorkerRatings/);
  assert.match(workerSource, /targetType:\s*'DELIVERY_WORKER'/);
  assert.doesNotMatch(workerSource, /workerPhone|earnings|walletBalance|lastLatitude|lastLongitude/);

  assert.match(orderSource, /<RatingModal/);
  assert.match(orderSource, /<ReportModal/);
  assert.match(orderSource, /\/shared\/worker\/\[id\]/);

  assert.match(farmerSource, /<ReportModal/);
  assert.match(farmerSource, /targetType:\s*'POST'/);
  assert.match(farmerSource, /targetType:\s*'COMMENT'/);
});
