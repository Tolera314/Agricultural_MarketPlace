'use client';

import dynamic from 'next/dynamic';

const DynamicChatbotWidget = dynamic(
  () => import('./ChatbotWidget').then((mod) => mod.ChatbotWidget),
  { ssr: false }
);

export function LazyChatbotWidget() {
  return <DynamicChatbotWidget />;
}
