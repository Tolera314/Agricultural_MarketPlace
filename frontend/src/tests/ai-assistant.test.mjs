import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const memoryStorage = new Map();
if (!globalThis.window) {
  globalThis.window = {
    location: { hostname: 'localhost', protocol: 'http:' },
    localStorage: null,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}
if (!globalThis.localStorage) {
  globalThis.localStorage = {
    getItem: (k) => (memoryStorage.has(k) ? memoryStorage.get(k) : null),
    setItem: (k, v) => memoryStorage.set(k, String(v)),
    removeItem: (k) => memoryStorage.delete(k),
    clear: () => memoryStorage.clear(),
  };
}
globalThis.window.localStorage = globalThis.localStorage;

test('Web chatbot UI components render messages, live-data badges, citations, suggestions, and retry errors safely', async () => {
  const { ChatHeader } = await import('../components/chatbot/ChatHeader.tsx');
  const { ChatMessage } = await import('../components/chatbot/ChatMessage.tsx');
  const { SuggestedQuestions } = await import('../components/chatbot/SuggestedQuestions.tsx');
  const { TypingIndicator } = await import('../components/chatbot/TypingIndicator.tsx');

  const headerHtml = renderToStaticMarkup(
    React.createElement(ChatHeader, {
      roleLabel: 'Buyer Assistant',
      aiAvailable: true,
      language: 'am',
      showHistory: false,
      canUseHistory: true,
      onChangeLanguage: () => {},
      onToggleHistory: () => {},
      onNewConversation: () => {},
      onClose: () => {},
    })
  );
  assert.match(headerHtml, /AgriMarket Assistant/);
  assert.match(headerHtml, /Buyer Assistant/);

  const assistantMsgHtml = renderToStaticMarkup(
    React.createElement(ChatMessage, {
      message: {
        id: 'm1',
        role: 'ASSISTANT',
        content: 'Your **order #AGRI-123456** is currently CONFIRMED.',
        language: 'en',
        toolsUsed: ['getMyOrders'],
        sourceReferences: [
          {
            title: 'Buyer Marketplace Guide',
            sectionHeading: 'Order Lifecycle',
            sourceReference: 'docs/buyer/buyer-marketplace-guide.md#Order Lifecycle',
            language: 'en',
            version: '1.0.0',
            score: 0.88,
          },
        ],
        metadata: { retrievedAt: '2026-12-22T12:00:00.000Z' },
        createdAt: '2026-12-22T12:00:00.000Z',
      },
    })
  );
  assert.match(assistantMsgHtml, /<strong[^>]*>order #AGRI-123456<\/strong>/);
  assert.ok(!assistantMsgHtml.includes('**'), 'Assistant markdown bold should be formatted, not literal **');
  assert.match(assistantMsgHtml, /Live data checked/);
  assert.match(assistantMsgHtml, /Buyer Marketplace Guide/);
  assert.ok(!assistantMsgHtml.includes('docs/'), 'Source badge and hover title must not expose repo file paths');
  assert.ok(!assistantMsgHtml.includes('.md'), 'Source badge and hover title must not expose .md paths');

  const errMsgHtml = renderToStaticMarkup(
    React.createElement(ChatMessage, {
      message: {
        id: 'm2',
        role: 'ASSISTANT',
        content: 'AI assistant is temporarily unavailable.',
        language: 'en',
        createdAt: '2026-12-22T12:00:00.000Z',
        isError: true,
        retryPrompt: 'Check my orders',
      },
      onRetry: () => {},
    })
  );
  assert.match(errMsgHtml, /Assistant Unavailable/);
  assert.match(errMsgHtml, /Retry/);

  const suggHtml = renderToStaticMarkup(
    React.createElement(SuggestedQuestions, {
      suggestions: ['What is the status of my latest order?'],
      onSelect: () => {},
    })
  );
  assert.match(suggHtml, /What is the status of my latest order\?/);

  const typingHtml = renderToStaticMarkup(React.createElement(TypingIndicator, {}));
  assert.match(typingHtml, /AgriMarket Assistant is thinking/);
});

test('chatbotApi.streamMessage parses SSE meta, token, and done frames reliably', async () => {
  const { chatbotApi } = await import('../lib/chatbotApi.ts');
  const originalFetch = globalThis.fetch;

  const encoder = new TextEncoder();
  const sseBody = [
    'event: meta\ndata: {"conversationId":"c1","language":"en","intent":"LIVE_DATA","role":"BUYER","toolsUsed":["getMyOrders"],"sourceReferences":[]}\n\n',
    'event: token\ndata: {"token":"Order "}\n\n',
    'event: token\ndata: {"token":"confirmed."}\n\n',
    'event: done\ndata: {"conversationId":"c1","messageId":"m1","reply":"Order confirmed.","language":"en","intent":"LIVE_DATA","role":"BUYER","toolsUsed":["getMyOrders"],"sourceReferences":[],"model":"llama-3.3-70b-versatile","createdAt":"2026-12-22T12:00:00.000Z"}\n\n',
  ].join('');

  globalThis.fetch = async () =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(sseBody));
          controller.close();
        },
      }),
      { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
    );

  try {
    let tokens = '';
    let metaTools = [];
    const done = await chatbotApi.streamMessage(
      { message: 'Check my order', language: 'en' },
      {
        onMeta: (m) => {
          metaTools = m.toolsUsed;
        },
        onToken: (tok) => {
          tokens += tok;
        },
      },
      false
    );

    assert.equal(tokens, 'Order confirmed.');
    assert.deepEqual(metaTools, ['getMyOrders']);
    assert.equal(done.conversationId, 'c1');
    assert.equal(done.reply, 'Order confirmed.');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
