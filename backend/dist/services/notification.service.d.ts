/**
 * Notification Service for AgriMarket Ethiopia
 * Handles transactional Emails via Brevo REST API v3, SMS via Geez SMS,
 * and persistent IN_APP notifications respecting user and platform governance settings.
 */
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
export declare function escapeHtml(value: unknown): string;
export declare function normalizeEthiopianSmsPhone(rawPhone: string): string;
export declare function resolveLogisticsActionPath(type: string, role?: string | null): string;
export declare class NotificationService {
    private static get brevoApiKey();
    private static get brevoSenderEmail();
    private static get brevoSenderName();
    /**
     * Always resolves hosted web URL from `.env` `FRONTEND_URL` (avoiding dead localhost links in external emails/SMS).
     */
    static get frontendUrl(): string;
    private static get geezSmsToken();
    private static get geezSmsSenderId();
    private static get ethioTelecomKey();
    /**
     * Send transactional Email via Brevo REST API v3
     */
    static sendEmail(params: SendEmailParams): Promise<{
        success: boolean;
        messageId?: string;
        mocked?: boolean;
        error?: string;
    }>;
    /**
     * Send transactional SMS via Geez SMS API
     */
    static sendSMS(params: SendSMSParams): Promise<{
        success: boolean;
        mocked?: boolean;
        error?: string;
    }>;
    /**
     * Send a raw OTP code via Geez SMS's dedicated /otp endpoint.
     * The /otp endpoint is a GET request and uses a simpler format than /send.
     * Use this when you already have the numeric OTP code and want to send it
     * directly without constructing a message body.
     *
     * API: GET https://api.geezsms.com/api/v1/sms/otp?phone=X&token=Y
     * Source: https://github.com/mdmasudsikdar71/geezsms-php-client
     */
    static sendSMSOtp(phone: string): Promise<{
        success: boolean;
        mocked?: boolean;
        error?: string;
    }>;
    /**
     * Send OTP Verification Code.
     * Always sends SMS to the user's phone number when present, and also sends Email when a valid email is provided.
     */
    private static dispatchOtpChannels;
    /**
     * Send OTP Verification Code.
     * Always sends SMS to the user's phone number when present, and also sends Email when a valid email is provided.
     */
    static sendOTPVerification(user: {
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
    }>;
    /**
     * Send Welcome Notification upon successful account verification
     */
    static sendWelcomeNotification(user: {
        phone: string;
        email?: string | null;
        fullName: string;
    }): Promise<void>;
    /**
     * Send SMS for Application Draft Resumption
     */
    static sendDraftResumptionSMS(params: {
        phone: string;
        fullName: string;
        role: string;
    }): Promise<void>;
    /**
     * Send Admin Verification Status Update (Approved or Changes Requested)
     */
    static sendVerificationStatusNotification(params: {
        userId?: string;
        phone: string;
        email?: string | null;
        fullName: string;
        role: 'FARMER' | 'DELIVERY_WORKER';
        status: 'VERIFIED' | 'REJECTED';
        reason?: string | null;
    }): Promise<void>;
    /**
     * Send Password Recovery OTP Code
     */
    static sendPasswordResetOTP(params: {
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
    }>;
    /**
     * Send Password Reset Success Confirmation Alert
     */
    static sendPasswordResetSuccessNotification(params: {
        phone: string;
        email?: string | null;
        fullName: string;
    }): Promise<void>;
    /**
     * Non-blocking Inter-City Logistics, Order, Payment & Freight Notification.
     * Persists IN_APP Notification record + dispatches optional SMS/Email without blocking business transactions.
     */
    static notifyUserLogisticsEvent(params: {
        userId: string;
        title: string;
        message: string;
        type: string;
        metadata?: Record<string, any>;
        sendSms?: boolean;
        sendEmail?: boolean;
    }): Promise<void>;
    /**
     * Sends push notifications to a user's active mobile Expo tokens via Expo Push API v2
     * and automatically deactivates unregistered tokens.
     */
    static sendExpoPushNotification(params: {
        userId: string;
        title: string;
        body: string;
        data?: Record<string, any>;
    }): Promise<{
        sent: number;
    }>;
}
export {};
//# sourceMappingURL=notification.service.d.ts.map