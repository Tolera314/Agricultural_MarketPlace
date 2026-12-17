'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Bot, Headphones, Loader2, Send, User, LifeBuoy } from 'lucide-react';

export type SupportRole = 'farmer' | 'buyer' | 'driver' | 'admin';

interface ChatMessage {
  id: number;
  from: 'bot' | 'user';
  text: string;
}

interface SupportAssistantProps {
  role: SupportRole;
  /** Creates a real support ticket through the role's backend API. */
  onSubmitTicket: (payload: { subject: string; message: string }) => Promise<void>;
  title?: string;
  /** Extra height classes for the message list. */
  maxHeightClass?: string;
}

const ROLE_LABEL: Record<SupportRole, string> = {
  farmer: 'Farmer',
  buyer: 'Buyer',
  driver: 'Driver',
  admin: 'Admin',
};

const SUGGESTED: Record<SupportRole, string[]> = {
  farmer: [
    'How do I list a new product?',
    'How does farmer verification work?',
    'How do I update my farm profile?',
    'How are order payments handled?',
  ],
  buyer: [
    'How do I place an order?',
    'How do I track my delivery?',
    'How do favorites work?',
    'How do I contact a farmer?',
  ],
  driver: [
    'How do I accept a delivery job?',
    'How does proof of delivery work?',
    'What if a customer is unreachable?',
    'How do corridor batches work?',
  ],
  admin: [
    'How do I review farmer verifications?',
    'How do I manage system alerts?',
    'How do platform settings apply?',
    'How do I handle support tickets?',
  ],
};

interface FaqRule {
  match: RegExp;
  reply: string;
}

const COMMON_FAQ: FaqRule[] = [
  {
    match: /\b(human|agent|person|real person|call|phone|speak to someone)\b/i,
    reply:
      'I can connect you with our human support team. Use the "Contact human support" option below and your request will be logged as a support ticket for our operations team.',
  },
  {
    match: /\b(password|reset|forgot|login|log in|sign in|account)\b/i,
    reply:
      'To change your password, open your dashboard Settings → Security section and use "Change Password". If you cannot sign in, use the "Forgot password" link on the login page to receive a reset code by email or SMS.',
  },
  {
    match: /\b(payment|pay|birr|etb|money|refund|transaction|fee)\b/i,
    reply:
      'Payments on AgriMarket are processed through the platform payment gateway. Order totals, delivery fees, and platform fees are shown before you confirm checkout. If a payment looks incorrect, please open a support ticket with the order ID so our team can investigate.',
  },
  {
    match: /\b(verification|verify|document|kyc|approve)\b/i,
    reply:
      'Verification requirements depend on your role. Farmers must submit identity and farm documents during onboarding; admins review them in the verification queue. You can check your current status on your profile or verification page.',
  },
  {
    match: /\b(delivery|deliver|track|shipping|transport|driver)\b/i,
    reply:
      'After an order is confirmed, a driver is assigned and you can follow the delivery status from your Orders page. Status updates (assigned, picked up, in transit, delivered) are pushed automatically as the driver progresses.',
  },
  {
    match: /\b(order|buy|purchase|cart|checkout)\b/i,
    reply:
      'Browse products, add items to your cart, and check out from the cart page. You will see item totals, delivery fees, and the delivery address before confirming. Track the order afterwards from your Orders page.',
  },
  {
    match: /\b(notification|alert|message)\b/i,
    reply:
      'You can view your notifications from the bell icon in the dashboard header. Important events — order updates, verification decisions, and payment confirmations — appear there automatically.',
  },
  {
    match: /\b(hello|hi|hey|good morning|good afternoon)\b/i,
    reply:
      'Hello! I am the AgriMarket support assistant. Ask me about orders, payments, verification, delivery, or your account — or choose one of the suggested questions.',
  },
  {
    match: /\b(thank|thanks|great|ok|okay)\b/i,
    reply:
      'You are welcome! Is there anything else I can help you with today?',
  },
];

const ROLE_FAQ: Record<SupportRole, FaqRule[]> = {
  farmer: [
    {
      match: /\b(list|add|create|new)\b.*\b(product|listing|crop|harvest|item)\b|\b(product|listing|crop)\b.*\b(list|add|create)\b/i,
      reply:
        'To list a product, go to Products → Add Product, fill in the crop name, category, price per unit, available quantity, and photos, then save. If your account verification is still pending, the product is saved as a draft and published automatically once verification is approved.',
    },
    {
      match: /\b(profile|farm name|location|farm size|update)\b/i,
      reply:
        'Open your Profile page to update your farm name, description, location, farm size, and product categories. Changes are saved to your account immediately.',
    },
    {
      match: /\b(review|rating|reply)\b/i,
      reply:
        'Buyer reviews appear on your Reviews page with star ratings and comments. You can post one reply per review; the reply is shown publicly under the original review.',
    },
    {
      match: /\b(message|chat|buyer|contact)\b/i,
      reply:
        'Use the Messages page to chat directly with buyers who are interested in your produce. Conversations are private to you and the buyer.',
    },
  ],
  buyer: [
    {
      match: /\b(favorite|favourite|heart|save|saved)\b/i,
      reply:
        'Tap the heart icon on any product card to save it to your Favorites page for quick reordering. Tap it again to remove it. Saved products persist across sessions.',
    },
    {
      match: /\b(farmer|producer|seller|nearby)\b/i,
      reply:
        'Open the Farmers tab in your dashboard to browse all verified farmers in your service area, filter by saved farms, or search by name, farm, or crop. You can message a farmer directly from their card.',
    },
    {
      match: /\b(product|crop|harvest|price|quality)\b/i,
      reply:
        'Use the Products tab to search and filter harvest listings by crop, category, and price. Each card shows the farmer, price per unit, distance, and availability.',
    },
  ],
  driver: [
    {
      match: /\b(accept|job|delivery|assign)\b/i,
      reply:
        'New delivery jobs appear in your Jobs list. Open a job to see pickup and drop-off details, then accept it to start the delivery flow. Accepted jobs appear in your active deliveries.',
    },
    {
      match: /\b(proof|photo|otp|code|confirm)\b/i,
      reply:
        'Proof of delivery requires a photo of the delivered goods and, where enabled, the customer\'s confirmation code. Upload the photo from the job details page to complete delivery.',
    },
    {
      match: /\b(corridor|batch|cluster)\b/i,
      reply:
        'Corridor batches group nearby pickups and drop-offs into one efficient route. When a batch is offered, review the stops and accept to claim the whole batch.',
    },
  ],
  admin: [
    {
      match: /\b(verification|verify|approve|reject|document)\b/i,
      reply:
        'Pending farmer verifications appear in the Farmers/Verification section. Open a request to review submitted documents, then approve or reject with a reason. Decisions are recorded immediately.',
    },
    {
      match: /\b(alert|notification|warning)\b/i,
      reply:
        'System alerts on the dashboard highlight pending verifications, order issues, and delivery problems. You can open the related item or dismiss an alert once handled.',
    },
    {
      match: /\b(setting|platform|config|maintenance)\b/i,
      reply:
        'Platform-wide settings are managed in Settings → Platform. Changes (maintenance mode, verification requirements, notification gateway) persist in the database and apply across the app.',
    },
  ],
};

function getBotReply(text: string, role: SupportRole): string | null {
  const rules = [...ROLE_FAQ[role], ...COMMON_FAQ];
  for (const rule of rules) {
    if (rule.match.test(text)) return rule.reply;
  }
  return null;
}

export function SupportAssistant({
  role,
  onSubmitTicket,
  title,
  maxHeightClass = 'max-h-56',
}: SupportAssistantProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [escalateOpen, setEscalateOpen] = useState(false);
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketSending, setTicketSending] = useState(false);
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [ticketSent, setTicketSent] = useState(false);
  const idRef = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);

  const roleName = ROLE_LABEL[role];

  useEffect(() => {
    idRef.current += 1;
    setMessages([
      {
        id: idRef.current,
        from: 'bot',
        text: `Welcome to AgriMarket ${roleName} Support. I am your assistant — ask me anything about your account, orders, or how features work, or pick a suggested question below.`,
      },
    ]);
    setEscalateOpen(false);
    setTicketSent(false);
  }, [role, roleName]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, thinking, escalateOpen]);

  const pushMessage = (from: 'bot' | 'user', text: string) => {
    idRef.current += 1;
    setMessages((prev) => [...prev, { id: idRef.current, from, text }]);
  };

  const send = (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || thinking) return;
    setInput('');
    pushMessage('user', text);
    setThinking(true);

    // Simulate a short assistant "thinking" delay for a natural chat feel.
    window.setTimeout(() => {
      const reply = getBotReply(text, role);
      setThinking(false);
      if (reply) {
        pushMessage('bot', reply);
        return;
      }
      pushMessage(
        'bot',
        `I do not have a specific answer for that yet. You can try one of the suggested questions, or open a support ticket and our team will get back to you.`
      );
    }, 450);
  };

  const openEscalation = () => {
    setEscalateOpen(true);
    setTicketError(null);
  };

  const submitTicket = async () => {
    const subject = ticketSubject.trim() || `${roleName} Support Request`;
    const transcript = messages
      .filter((m) => m.from === 'user')
      .map((m) => m.text)
      .join('\n');
    const message = [
      `Support request from ${roleName} dashboard.`,
      transcript ? `Conversation summary:\n${transcript}` : '',
      '',
      'Please assist with the above.',
    ]
      .filter(Boolean)
      .join('\n');

    if (ticketSending || ticketSent) return;
    setTicketSending(true);
    setTicketError(null);
    try {
      await onSubmitTicket({ subject, message });
      setTicketSent(true);
      pushMessage(
        'bot',
        'Thank you — your support ticket has been submitted. Our operations team has been notified and will respond as soon as possible.'
      );
      setEscalateOpen(false);
    } catch (err: any) {
      setTicketError(err?.message || 'Failed to submit support ticket. Please try again.');
    } finally {
      setTicketSending(false);
    }
  };

  return (
    <div className="flex flex-col">
      {/* Message list */}
      <div
        ref={listRef}
        className={`overflow-y-auto space-y-2.5 pr-1 ${maxHeightClass}`}
      >
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex gap-2 ${m.from === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {m.from === 'bot' && (
              <div className="w-6 h-6 rounded-full bg-[#075C3B] text-white flex items-center justify-center shrink-0 mt-0.5">
                <Bot className="w-3.5 h-3.5" />
              </div>
            )}
            <div
              className={`max-w-[85%] px-3 py-2 rounded-2xl text-xs leading-relaxed whitespace-pre-wrap ${
                m.from === 'bot'
                  ? 'bg-[#F2F7F4] dark:bg-[#12281E] text-[#0B3322] dark:text-[#EEFAF3] rounded-tl-sm'
                  : 'bg-[#075C3B] text-white rounded-tr-sm'
              }`}
            >
              {m.text}
            </div>
            {m.from === 'user' && (
              <div className="w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                <User className="w-3.5 h-3.5" />
              </div>
            )}
          </div>
        ))}

        {thinking && (
          <div className="flex gap-2 justify-start">
            <div className="w-6 h-6 rounded-full bg-[#075C3B] text-white flex items-center justify-center shrink-0">
              <Bot className="w-3.5 h-3.5" />
            </div>
            <div className="bg-[#F2F7F4] dark:bg-[#12281E] px-3 py-2 rounded-2xl rounded-tl-sm flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#517663] animate-bounce" style={{ animationDelay: '0ms' }} />
              <span className="w-1.5 h-1.5 rounded-full bg-[#517663] animate-bounce" style={{ animationDelay: '150ms' }} />
              <span className="w-1.5 h-1.5 rounded-full bg-[#517663] animate-bounce" style={{ animationDelay: '300ms' }} />
            </div>
          </div>
        )}

        {/* Escalation form */}
        {escalateOpen && !ticketSent && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-2xl p-3 space-y-2">
            <p className="text-[11px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <LifeBuoy className="w-3.5 h-3.5" />
              Create a support ticket for our team
            </p>
            <input
              type="text"
              value={ticketSubject}
              onChange={(e) => setTicketSubject(e.target.value)}
              placeholder="Subject (optional)"
              className="w-full text-xs bg-white dark:bg-[#0D221A] border border-amber-200 dark:border-amber-900/50 rounded-xl px-3 py-1.5 text-[#0B3322] dark:text-[#EEFAF3] focus:outline-none focus:border-[#075C3B]"
            />
            {ticketError && (
              <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">{ticketError}</p>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => setEscalateOpen(false)}
                className="flex-1 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/50 text-[11px] font-bold text-amber-800 dark:text-amber-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={submitTicket}
                disabled={ticketSending}
                className="flex-1 py-1.5 rounded-xl bg-[#075C3B] hover:bg-[#05462D] disabled:opacity-60 text-white text-[11px] font-bold cursor-pointer flex items-center justify-center gap-1"
              >
                {ticketSending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                {ticketSending ? 'Sending…' : 'Submit Ticket'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Suggested questions */}
      {messages.length <= 1 && !ticketSent && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {SUGGESTED[role].map((q) => (
            <button
              key={q}
              onClick={() => send(q)}
              className="px-2.5 py-1 rounded-full bg-[#EBF7F0] dark:bg-[#133A27] text-[#075C3B] dark:text-[#34D399] text-[11px] font-semibold hover:bg-[#DFF2E7] dark:hover:bg-[#17452F] transition-colors cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {/* Human escalation shortcut */}
      {!escalateOpen && !ticketSent && (
        <button
          onClick={openEscalation}
          className="mt-2 text-[11px] font-bold text-[#075C3B] dark:text-[#34D399] hover:underline flex items-center gap-1 cursor-pointer self-start"
        >
          <Headphones className="w-3 h-3" />
          Contact human support
        </button>
      )}

      {/* Input */}
      <div className="mt-2 flex items-center gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') send();
          }}
          placeholder="Type your question…"
          className="flex-1 text-xs bg-white dark:bg-[#0D221A] border border-[#D7E6DD] dark:border-[#1E4130] rounded-xl px-3 py-2 text-[#0B3322] dark:text-[#EEFAF3] placeholder-[#8EA89B] dark:placeholder-[#4E7361] focus:outline-none focus:border-[#075C3B]"
        />
        <button
          onClick={() => send()}
          disabled={!input.trim() || thinking}
          className="w-8 h-8 rounded-xl bg-[#075C3B] hover:bg-[#05462D] disabled:opacity-50 text-white flex items-center justify-center transition-colors cursor-pointer"
          aria-label="Send message"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
