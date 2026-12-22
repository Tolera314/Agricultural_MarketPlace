import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { chatbotApi } from '../services/chatbotApi.ts';
import { setAccessToken } from '../services/api.ts';
import { AuthProvider } from '../contexts/AuthContext.tsx';
import { SupportAssistant } from '../components/SupportAssistant.tsx';

test('Mobile chatbotApi calls /api/chatbot/* endpoints with auth and guest options cleanly', async () => {
  const originalFetch = globalThis.fetch;
  const captured = [];
  setAccessToken('mobile-test-jwt');

  globalThis.fetch = async (url, init) => {
    captured.push({ url: String(url), method: init?.method, headers: init?.headers, body: init?.body });
    if (String(url).includes('/api/chatbot/suggestions')) {
      return new Response(
        JSON.stringify({ success: true, data: { role: 'BUYER', language: 'am', suggestions: ['ትዕዛዜን አሳይ'] } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        success: true,
        data: {
          conversationId: 'conv-m1',
          messageId: 'msg-m1',
          reply: 'Your latest order is PREPARING.',
          language: 'en',
          intent: 'LIVE_DATA',
          role: 'BUYER',
          toolsUsed: ['getMyOrders'],
          sourceReferences: [],
          model: 'llama-3.3-70b-versatile',
          createdAt: '2026-12-22T12:00:00.000Z',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const sugg = await chatbotApi.suggestions('am', false);
    assert.equal(sugg?.suggestions?.[0], 'ትዕዛዜን አሳይ');
    assert.ok(!captured[0].headers?.Authorization);

    const turn = await chatbotApi.sendMessage({ message: 'Latest order?', language: 'en' }, true);
    assert.equal(turn?.conversationId, 'conv-m1');
    assert.equal(captured[1].headers?.Authorization, 'Bearer mobile-test-jwt');
  } finally {
    globalThis.fetch = originalFetch;
    setAccessToken(null);
  }
});

test('Mobile SupportAssistant renders AI toolbar, language switcher, and escalation action cleanly', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(SupportAssistant, {
        role: 'buyer',
        onEscalate: () => {},
      })
    )
  );
  assert.match(html, /AI Assistant/);
  assert.match(html, /EN/);
  assert.match(html, /AM/);
  assert.match(html, /OM/);
  assert.match(html, /Contact human support/);
  assert.ok(!html.includes('docs/'), 'Mobile AI UI should never leak doc file paths');
});

test('Mobile theme primary button palette enforces #075C3B in light mode and #10B981 in dark mode', async () => {
  const { getPrimaryButtonColor } = await import('../constants/theme.ts');
  assert.equal(getPrimaryButtonColor('light'), '#075C3B');
  assert.equal(getPrimaryButtonColor('dark'), '#10B981');
  assert.equal(getPrimaryButtonColor(null), '#075C3B');
});
