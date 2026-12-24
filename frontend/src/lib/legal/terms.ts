import type { LegalSection } from "./common";

/**
 * Terms of Service sections served at /terms. Bodies are grounded in the audited
 * AgriMarket backend behaviour; update alongside backend/src and docs/legal.
 */

export const TERMS_OF_SERVICE_SECTIONS: LegalSection[] = [
  {
    id: "acceptance",
    headingKey: "terms.heading.acceptance",
    paragraphs: [
      "These Terms of Service govern your access to and use of the AgriMarket agricultural marketplace, including browsing produce, creating an account, selling or buying agricultural products, delivering orders, and using platform features such as messaging, ratings, and the AI assistant. By creating an account, checking the acceptance box during registration or onboarding, or otherwise using AgriMarket, you agree to these Terms and to our Privacy Policy.",
      "If you use AgriMarket on behalf of a business or cooperative, you confirm you are authorized to bind that organization, and the organization remains responsible for actions taken through the account.",
    ],
  },
  {
    id: "definitions",
    headingKey: "terms.heading.definitions",
    paragraphs: [
      'In these Terms: "AgriMarket" refers to the marketplace platform and its operator; "User" means any registered account holder; "Farmer" means a user who sells agricultural produce on the platform; "Buyer" means a user who purchases produce; "Delivery Worker" means a user who performs local or inter-city delivery of orders; "Listing" means a product offered for sale by a Farmer; "Order" means a purchase request accepted through the platform; "COD" means cash-on-delivery; "Chapa" means the payment service provider used for online payments; "Commission" means the platform fee applied to orders under administrator-configured rules.',
    ],
  },
  {
    id: "eligibility",
    headingKey: "terms.heading.eligibility",
    paragraphs: [
      "You may register only if you can lawfully enter into binding contracts under Ethiopian law and you provide truthful registration information. Registration requires a valid Ethiopian mobile phone number, and optionally an email address, and is completed with a one-time verification code delivered to you.",
      "Each person may maintain one account. You must not share your account credentials with others, and you are responsible for activity performed through your account.",
    ],
  },
  {
    id: "account-security",
    headingKey: "terms.heading.account-security",
    paragraphs: [
      "Choose a strong password, keep it confidential, and never share verification codes sent to you. Notify support immediately at support@agrimarket.et if you suspect unauthorized use of your account. We may revoke active sessions, including after password changes or account suspension, to protect your account.",
      "You are responsible for keeping your registration details, profile information, payout settings, and vehicle information accurate and current. Providing false information may lead to verification rejection or account suspension.",
    ],
  },
  {
    id: "roles",
    headingKey: "terms.heading.roles",
    paragraphs: [
      "AgriMarket is a marketplace that connects Farmers and Buyers and coordinates Delivery Workers for fulfilment. AgriMarket is not the seller of the produce: farmers sell their own products to buyers, and AgriMarket facilitates discovery, ordering, payments, delivery coordination, and dispute handling as described in these Terms.",
      "Farmers are responsible for the accuracy of their listings and for the quality and condition of the produce they sell. Buyers are responsible for their orders and payments. Delivery Workers are responsible for careful handling and timely delivery. AgriMarket is responsible for operating the platform, processing payments through its providers, applying its fee rules, dispatching and coordinating deliveries, verifying participants, moderating content, and administering disputes, commissions, and payouts as described in these Terms.",
    ],
  },
  {
    id: "farmer-registration",
    headingKey: "terms.heading.farmer-registration",
    paragraphs: [
      "To sell on AgriMarket you must complete the farmer registration wizard, provide your identity details and supporting documents, your farm location and cultivation details, and accept the farmer declaration. AgriMarket administrators review applications and may approve, reject with remarks, or request corrections; you can resubmit after addressing the remarks.",
      "Verification status affects selling privileges. Unverified farmers may publish only a limited number of listings; verified farmers can publish and sell without that restriction, subject to platform moderation. AgriMarket may suspend a farmer account for violations of these Terms.",
    ],
  },
  {
    id: "farmer-obligations",
    headingKey: "terms.heading.farmer-obligations",
    paragraphs: [
      "Farmers must list only agricultural produce they are entitled to sell, describe it truthfully, keep stock quantities current, honour confirmed orders, and prepare produce for pickup at the registered farm location at the agreed time. Farmers must not misstate quality grades or organic certification claims.",
      "Farmers are responsible for complying with obligations attaching to the sale of agricultural produce, including applicable tax obligations arising from their sales. AgriMarket records transaction data that farmers can use for their own accounting.",
    ],
  },
  {
    id: "listing-accuracy",
    headingKey: "terms.heading.listing-accuracy",
    paragraphs: [
      "Each listing must accurately describe the product, unit of sale, price per unit in Ethiopian Birr, available quantity, minimum and maximum order quantities, quality grade where assigned, harvest or expiry details where relevant, and any special handling requirement such as cold chain. Listing images must depict the actual produce offered.",
      "AgriMarket may pause, hide, or remove listings that violate these Terms or applicable law, and administrators may moderate listing status. Prices are set by farmers; AgriMarket does not rewrite a farmer price, and platform fees are added on top as described in the commissions section.",
    ],
  },
  {
    id: "inventory",
    headingKey: "terms.heading.inventory",
    paragraphs: [
      "When a buyer checks out, AgriMarket reserves the listed stock for a short reservation window while payment is completed. If payment fails or is not completed in time, the reservation is released and the produce returns to availability. Confirmed payments commit the reserved stock.",
      "Farmers must keep listing availability and quantities current so that reservations correspond to real produce. Repeated failure to honour reserved stock may lead to listing or account restrictions.",
    ],
  },
  {
    id: "buyer-responsibilities",
    headingKey: "terms.heading.buyer-responsibilities",
    paragraphs: [
      "Buyers are responsible for the accuracy of their delivery addresses and notes, for completing payment through Chapa or preparing cash-on-delivery payment, for being available to receive the delivery and provide the delivery verification code, and for inspecting produce at delivery and raising any issue promptly through the platform.",
      "Buyers must use their real identity and must not misuse the review, report, or dispute systems. Fraudulent orders, false complaints, or abuse of other users may lead to suspension.",
    ],
  },
  {
    id: "business-buyers",
    headingKey: "terms.heading.business-buyers",
    paragraphs: [
      "AgriMarket supports bulk and inter-city purchasing, including consolidated freight shipments between regional markets. Large-value orders may be routed for administrator approval before payment and dispatch, based on platform limits configured by AgriMarket.",
      "Businesses, cooperatives, and resellers may buy through buyer accounts under these Terms. AgriMarket currently does not offer separate business account registration, invoicing, or credit terms; purchases are settled per order through the payment methods described in these Terms.",
    ],
  },
  {
    id: "ordering",
    headingKey: "terms.heading.ordering",
    paragraphs: [
      "Placing an order through the checkout creates a purchase request between you and the participating farmers at the prices and quantities shown, plus the applicable fees shown in the checkout summary. The contract for the produce is formed between the buyer and the farmer when the order is confirmed, and the item details and agreed unit prices are frozen in the order record.",
      "The order summary discloses the product subtotal, delivery or freight fee, platform commission, and any applicable tax or discount, so the total is known before payment. AgriMarket applies administrator-configured pricing rules to compute these amounts.",
    ],
  },
  {
    id: "payments-etb",
    headingKey: "terms.heading.payments-etb",
    paragraphs: [
      "All amounts on AgriMarket are denominated and charged in Ethiopian Birr (ETB). Online payment is processed by Chapa; cash-on-delivery is paid to the delivery worker at handover. AgriMarket does not offer credit, instalments, or payment in foreign currency.",
    ],
  },
  {
    id: "chapa",
    headingKey: "terms.heading.chapa",
    paragraphs: [
      "When you choose online payment, AgriMarket creates a Chapa checkout session for the exact order amount. Completing the payment on the Chapa page confirms your order; AgriMarket verifies the payment outcome before confirming fulfilment. If the payment fails or is abandoned, the order is cancelled and reserved stock is released.",
      "Any payment credential entered on the Chapa checkout is handled by Chapa, and AgriMarket does not receive it. Refund execution for payments made through Chapa is performed by AgriMarket administration as described in the refunds section rather than by automatic gateway reversal.",
    ],
  },
  {
    id: "cod",
    headingKey: "terms.heading.cod",
    paragraphs: [
      "Cash-on-delivery is available for supported orders. For COD orders, delivery proceeds without online prepayment, the delivery worker collects the exact order amount at handover, records the collection, and submits it for cash reconciliation, which administrators review. Per-worker daily cash-on-delivery holding limits apply and are enforced when a worker accepts a cash-on-delivery assignment, so a worker may be asked to reconcile collected cash before accepting further COD orders.",
      "Buyers must have the exact amount ready at delivery. COD orders cannot be switched to online prepayment after dispatch has begun.",
    ],
  },
  {
    id: "commissions",
    headingKey: "terms.heading.commissions",
    paragraphs: [
      "AgriMarket charges a platform commission on orders to fund marketplace operations. Commissions are computed from administrator-configured pricing rules that may vary by scope such as global, category, market, or inter-city route; where no specific rule applies, a default platform commission of five percent of the product subtotal is used. Local delivery base fees, inter-city freight fees, transport rates including distance, weight, volume, loading, and cold-chain factors, and applicable taxes or discounts are also applied through configured rules and shown in the checkout summary.",
      "Commission and fee rates may change; the amount shown at checkout for a given order governs that order. A separate logistics commission applies to inter-city freight settlements.",
    ],
  },
  {
    id: "settlements",
    headingKey: "terms.heading.settlements",
    paragraphs: [
      "Farmer earnings accrue from delivered order items after applicable platform commission and fees. Farmers can view their earnings balance in the farmer dashboard and request withdrawals to a payout destination they designate; the destination defaults to Telebirr wallet details derived from the payout settings stored with the farmer profile, and each withdrawal request records the destination and account reference in the platform ledger.",
      "Withdrawal requests are recorded in the platform ledger and processed by AgriMarket operations. Delivery worker and carrier payouts for inter-city freight are recorded in settlement ledgers per shipment, split between produce amount, transport amount, loading fees, platform commission, and net payouts, and are released by administrators after delivery verification or dispute resolution. AgriMarket may hold settlements while a dispute is unresolved.",
    ],
  },
  {
    id: "delivery",
    headingKey: "terms.heading.delivery",
    paragraphs: [
      "Local orders are dispatched by broadcasting time-limited offers to verified delivery workers near the pickup location; the first accepting worker is assigned. Inter-city bulk orders are fulfilled through freight shipments with scheduled pickups, loading, dispatch, transit, arrival, and unloading milestones recorded as immutable events.",
      "Delivery timelines shown on the platform are estimates. AgriMarket coordinates delivery but does not guarantee any specific arrival time; the assigned delivery worker performs the physical carriage. Delivery incidents and delays can be reported by any participant of the shipment and are reviewed by administrators.",
    ],
  },
  {
    id: "gps-coordination",
    headingKey: "terms.heading.gps-coordination",
    paragraphs: [
      "Delivery workers consent to duty location sharing as a condition of dispatch eligibility. Live GPS is used to match nearby workers with pickup jobs, to route deliveries, and to show tracking to the participants of that delivery. Route breadcrumb recording applies only to active assignments, and consent can be withdrawn as described in the Privacy Policy.",
      "Buyers and farmers receive delivery tracking only for orders in which they participate. Fleet-wide live location views are restricted to administrators.",
    ],
  },
  {
    id: "proof-delivery",
    headingKey: "terms.heading.proof-delivery",
    paragraphs: [
      "Each order is protected by a one-time delivery verification code that AgriMarket delivers to the buyer. A delivery worker completes a delivery by submitting that code, and optionally a delivery proof photo; local delivery completion requires the code or photo evidence, and inter-city offloading requires the buyer code together with received weight and cargo condition confirmation.",
      "Verification codes expire (twenty-four hours for local deliveries and longer windows for inter-city shipments) and permit a limited number of attempts, after which a refreshed code can be requested. Sharing your code with anyone other than the delivering worker may compromise your delivery verification.",
    ],
  },
  {
    id: "cancellations",
    headingKey: "terms.heading.cancellations",
    paragraphs: [
      "Buyers may cancel an order from their dashboard before it enters transit. Once a delivery is in transit, cancellation through the dashboard is no longer available and any issue must be raised as a dispute or support ticket. Unpaid online orders are automatically cancelled if payment is not completed within the platform grace period, and stock reservations are released.",
      "AgriMarket or its administrators may cancel an order that fails verification, exceeds configured approval limits without approval, involves suspected fraud, or cannot be fulfilled, and will notify the affected parties. Farmers and delivery workers should not treat dispatched assignments as optional; abandoning an assigned active delivery is a violation of these Terms.",
    ],
  },
  {
    id: "refunds",
    headingKey: "terms.heading.refunds",
    paragraphs: [
      "Refunds are not executed as automatic payment gateway reversals. Refund outcomes are administered by AgriMarket: buyers raise a dispute or support ticket for the affected order, administrators review the evidence, including delivery confirmations, incident reports, weights, and photo evidence, and resolve the dispute with a payout release, partial refund, or full refund decision recorded in the settlement ledger and the order status.",
      "AgriMarket aims to review disputes promptly, but does not commit to a fixed refund period. Amounts held for a disputed delivery may be released or adjusted only after the dispute decision. COD overpayments and failed online payments that were nonetheless deducted are corrected through the same administrative process.",
    ],
  },
  {
    id: "quality-complaints",
    headingKey: "terms.heading.quality-complaints",
    paragraphs: [
      "Buyers may inspect produce at delivery. Shortages, damage, spoilage, or condition issues should be captured in the delivery verification step, including received weights and cargo condition, and where applicable photo evidence, because these records feed dispute resolution and settlement holds.",
      "Primary responsibility for produce quality, quantity, and fitness rests with the farmer. AgriMarket moderates outcomes, holds or adjusts settlements, and may restrict or suspend farmers responsible for repeated misdescribed or defective produce.",
    ],
  },
  {
    id: "support-resolution",
    headingKey: "terms.heading.support-resolution",
    paragraphs: [
      "Buyers can open support tickets from their dashboard, and any participant of a delivery or shipment can report incidents. AgriMarket support and administrators review tickets, disputes, incidents, and user reports and communicate decisions through notifications and dashboards.",
      "Escalation and abuse of the process, such as knowingly false complaints, may itself lead to account action. Nothing in this section limits rights you may have under Ethiopian consumer protection law.",
    ],
  },
  {
    id: "messaging-conduct",
    headingKey: "terms.heading.messaging-conduct",
    paragraphs: [
      "Buyer-farmer chat, farmer posts, comments, and AI assistant usage must remain lawful and respectful. Do not send harassment, threats, hate speech, spam, malware, or content that violates Ethiopian law. Do not use platform messaging to complete transactions outside the platform in order to evade its protections and fees.",
      "AgriMarket moderates posts, comments, reviews, and messages reported by users or detected by administrators, and may hide or remove violating content and act against the accounts responsible.",
    ],
  },
  {
    id: "reviews",
    headingKey: "terms.heading.reviews",
    paragraphs: [
      "Buyers can rate and review farmers and delivery workers for eligible transactions. Reviews must reflect genuine transaction experience, may be edited by their author within a limited window after publication, and are subject to moderation. Reviews may be hidden or removed when they are unrelated to a genuine transaction, abusive, or unlawful.",
    ],
  },
  {
    id: "prohibited-use",
    headingKey: "terms.heading.prohibited-use",
    paragraphs: [
      "You must not misuse AgriMarket. Prohibited conduct includes: creating accounts with false identity or on behalf of unauthorized persons; submitting forged verification documents or vehicle credentials; listing stolen, counterfeit, prohibited, or non-agricultural goods; manipulating prices, reviews, or dispatch; colluding to defraud buyers, farmers, or workers; misappropriating COD collections; circumventing payment or fee systems; scraping or reverse engineering the service; and any conduct prohibited by Ethiopian law, including computer misuse and fraud.",
      "AgriMarket may investigate suspected violations using platform records and may suspend accounts, remove content, hold payouts, and report unlawful conduct to competent authorities.",
    ],
  },
  {
    id: "suspension",
    headingKey: "terms.heading.suspension",
    paragraphs: [
      "AgriMarket may restrict or suspend accounts, hide listings and content, or revoke verification status where these Terms are violated, where verification fails, where reports or disputes substantiate misconduct, or where required to protect users or the platform. Suspension revokes active sessions and pauses marketplace participation.",
      "Suspended users may contact support to appeal or remediate; farmers and workers may resubmit corrected applications where the verification status allows. Records of violations are retained for platform integrity and audit.",
    ],
  },
  {
    id: "termination",
    headingKey: "terms.heading.termination",
    paragraphs: [
      "You may stop using AgriMarket at any time. Because AgriMarket currently does not offer self-service account deletion, account closure is handled through support and privacy requests, as described in the Privacy Policy.",
      "AgriMarket may terminate accounts for serious or repeated violations of these Terms, fraud, or legal requirements. Termination ends marketplace participation; transaction, payment, settlement, and audit records survive as business records, and obligations you incurred, such as pending deliveries, reconciliations, or payouts, must still be settled.",
    ],
  },
  {
    id: "intellectual-property",
    headingKey: "terms.heading.intellectual-property",
    paragraphs: [
      "AgriMarket retains all rights in the platform, its software, branding, and design. You retain ownership of the content you submit, including listing images and posts, and you grant AgriMarket a non-exclusive licence to host, reproduce, and display that content for operating, promoting, and improving the marketplace, including showing listings and posts to other users.",
      "You must not upload content you do not have the rights to use, and you must not copy AgriMarket materials without permission. Trademarks of third parties, including payment providers, belong to their owners.",
    ],
  },
  {
    id: "third-party-services",
    headingKey: "terms.heading.third-party-services",
    paragraphs: [
      "AgriMarket integrates third-party services for payments (Chapa), media hosting, email and SMS delivery, sign-in with Google, AI assistant responses, and optional route estimation. Your use of those services is also governed by their terms and policies. AgriMarket is not responsible for third-party service outages beyond its reasonable control, but will work to restore platform functioning.",
      "The Privacy Policy lists the categories of third-party providers and what they process for AgriMarket.",
    ],
  },
  {
    id: "availability",
    headingKey: "terms.heading.availability",
    paragraphs: [
      "We aim to keep AgriMarket available but provide the service on an as-available basis. Maintenance windows and incidents may interrupt access, and administrators may enable a temporary maintenance mode that pauses marketplace operations while allowing essential account and administrative functions.",
      "AgriMarket may add, change, or retire features. Material changes affecting how you sell, buy, or deliver will be communicated through the platform.",
    ],
  },
  {
    id: "liability",
    headingKey: "terms.heading.liability",
    paragraphs: [
      "To the maximum extent permitted by Ethiopian law, AgriMarket is not liable for indirect or consequential losses arising from use of the platform. AgriMarket acts as a marketplace operator and coordinator; the produce itself is sold by farmers, carried by delivery workers, and paid for through payment providers, and each party remains responsible for its own part of the transaction.",
      "AgriMarket does not warrant that listings, delivery estimates, or platform features will be error-free or uninterrupted. Nothing in these Terms excludes liability that cannot be excluded under applicable law.",
    ],
  },
  {
    id: "indemnification",
    headingKey: "terms.heading.indemnification",
    paragraphs: [
      "You agree to indemnify and hold AgriMarket harmless from claims, losses, and reasonable costs arising from your violation of these Terms, your infringement of the rights of others through content you submit, or unlawful conduct connected to your use of the platform, to the extent permitted by applicable law.",
    ],
  },
  {
    id: "force-majeure",
    headingKey: "terms.heading.force-majeure",
    paragraphs: [
      "AgriMarket is not responsible for delay or failure to perform caused by events beyond its reasonable control, including natural events, epidemics, unrest, infrastructure or utility failures, telecommunication outages, strikes, and governmental actions. Obligations are suspended while such events persist, and AgriMarket will resume performance when practicable.",
    ],
  },
  {
    id: "governing-law",
    headingKey: "terms.heading.governing-law",
    paragraphs: [
      "These Terms and any dispute arising out of or relating to AgriMarket are governed by the laws of the Federal Democratic Republic of Ethiopia, including its contract, commercial, consumer protection, electronic transaction, payment system, and personal data protection legislation. Courts of the competent jurisdiction in Ethiopia have authority over disputes unless mandatory law provides otherwise.",
      "Ethiopian consumer protection and e-transaction legislation may grant you rights in addition to these Terms, and those rights are not waived here.",
    ],
  },
  {
    id: "changes",
    headingKey: "terms.heading.changes",
    paragraphs: [
      "AgriMarket may revise these Terms. The document version and dates shown on this page identify the current version, and material revisions will be published with a new effective date and highlighted in the platform. Continuing to use AgriMarket after the revised effective date means you accept the revised Terms.",
      "Where a revision introduces materially new obligations, AgriMarket will present acceptance again at relevant flows such as registration or onboarding.",
    ],
  },
  {
    id: "contact",
    headingKey: "terms.heading.contact",
    paragraphs: [
      "Questions about these Terms can be directed to AgriMarket Support at support@agrimarket.et or +251 911 22 33 44. Privacy questions and requests are handled by our privacy desk at privacy@agrimarket.et as described in the Privacy Policy.",
    ],
  },
];
