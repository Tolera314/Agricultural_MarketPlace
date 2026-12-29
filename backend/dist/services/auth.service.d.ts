export declare const ACCESS_TOKEN_EXPIRES_IN: string;
export declare function generateSecureOtpCode(): string;
export declare function hashOtpCode(rawCode: string): string;
export declare function verifyOtpDigest(candidateCode: string, storedValue: string): boolean;
export declare const STANDARD_SESSION_HOURS: number;
export declare const REMEMBER_ME_REFRESH_DAYS: number;
export declare const SUPPORTED_LANGUAGES: readonly ["en", "am", "om"];
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];
/**
 * Shared serializer ensuring every auth response consistently exposes profile avatar & user preferences.
 */
export declare function serializeAuthUser(user: {
    id: string;
    fullName: string;
    phone: string | null;
    email: string | null;
    role: string;
    isActive?: boolean;
    isVerified: boolean;
    onboardingStatus?: string | null;
    createdAt?: Date;
    userProfile?: {
        avatarUrl?: string | null;
        preferredLanguage?: string | null;
        orderSmsUpdates?: boolean | null;
    } | null;
}): {
    avatarUrl: string | null;
    preferredLanguage: "en" | "am" | "om";
    orderSmsUpdates: boolean;
    preferences: {
        preferredLanguage: "en" | "am" | "om";
        orderSmsUpdates: boolean;
    };
    createdAt?: Date;
    isVerified: boolean;
    onboardingStatus: string;
    isActive?: boolean;
    id: string;
    fullName: string;
    phone: string | null;
    email: string | null;
    role: string;
};
/**
 * Issue a short-lived, cryptographically signed JWT carrying role & revocation version.
 */
export declare function signAccessToken(user: {
    id: string;
    role: string;
    tokenVersion: number;
}): string;
/**
 * Password Policy Enforcement:
 * Minimum 8 characters, at least 1 uppercase, at least 1 digit, at least 1 symbol.
 * Never trimmed, never silently modified.
 */
export declare function validatePasswordStrength(password: string): {
    valid: boolean;
    message?: string;
};
/**
 * Normalise an Ethiopian phone number to canonical E.164 (+251XXXXXXXXX).
 */
export declare function normalizeEthiopianPhone(raw: string): string;
/**
 * Resolve whether an identifier is an email address or Ethiopian phone number.
 */
export declare function resolveUserIdentifier(identifier: string): {
    isEmail: boolean;
    value: string;
};
export interface RequestMetadata {
    ipAddress?: string | null;
    userAgent?: string | null;
}
export interface RegisterInput {
    fullName: string;
    phone: string;
    email?: string | undefined;
    password: string;
}
/**
 * Issue new short-lived access token (15m) + cryptographic refresh token family
 * - rememberMe=true: persistent 30-day session (configurable via REFRESH_TOKEN_DAYS)
 * - rememberMe=false: 24-hour standard session paired with browser session cookie
 */
export declare function createSession(user: {
    id: string;
    role: string;
    tokenVersion: number;
}, meta?: RequestMetadata, familyOrOptions?: string | {
    family?: string;
    rememberMe?: boolean;
}): Promise<{
    accessToken: string;
    refreshToken: string;
    expiresAt: Date;
    isPersistent: boolean;
}>;
/**
 * Rotate Refresh Token with Reuse Detection
 */
export declare function rotateRefreshToken(rawRefreshToken: string, meta?: RequestMetadata): Promise<{
    accessToken: string;
    refreshToken: string;
    expiresAt: Date;
    isPersistent: boolean;
    user: {
        avatarUrl: string | null;
        preferredLanguage: "en" | "am" | "om";
        orderSmsUpdates: boolean;
        preferences: {
            preferredLanguage: "en" | "am" | "om";
            orderSmsUpdates: boolean;
        };
        createdAt?: Date;
        isVerified: boolean;
        onboardingStatus: string;
        isActive?: boolean;
        id: string;
        fullName: string;
        phone: string | null;
        email: string | null;
        role: string;
    };
}>;
/**
 * Revoke specific refresh token on logout
 */
export declare function revokeRefreshToken(rawRefreshToken: string): Promise<void>;
/**
 * Revoke all active sessions for a user (e.g., password change or global logout)
 */
export declare function revokeAllUserSessions(userId: string): Promise<void>;
/**
 * Register a new user
 */
export declare function registerUser(input: RegisterInput, meta?: RequestMetadata): Promise<{
    requiresVerification: boolean;
    verificationChannel: "SMS" | "EMAIL";
    verificationChannels: ("SMS" | "EMAIL")[];
    recipient: string;
    otpDelivered: boolean;
    accessToken: string;
    refreshToken: string;
    expiresAt: Date;
    token: string;
    user: {
        avatarUrl: string | null;
        preferredLanguage: "en" | "am" | "om";
        orderSmsUpdates: boolean;
        preferences: {
            preferredLanguage: "en" | "am" | "om";
            orderSmsUpdates: boolean;
        };
        createdAt?: Date;
        isVerified: boolean;
        onboardingStatus: string;
        isActive?: boolean;
        id: string;
        fullName: string;
        phone: string | null;
        email: string | null;
        role: string;
    };
}>;
/**
 * Verify 6-digit OTP code submitted by user
 */
export declare function verifyOTPUser(identifier: string, otpCode: string, meta?: RequestMetadata): Promise<{
    accessToken: string;
    refreshToken: string;
    expiresAt: Date;
    token: string;
    user: {
        avatarUrl: string | null;
        preferredLanguage: "en" | "am" | "om";
        orderSmsUpdates: boolean;
        preferences: {
            preferredLanguage: "en" | "am" | "om";
            orderSmsUpdates: boolean;
        };
        createdAt?: Date;
        isVerified: boolean;
        onboardingStatus: string;
        isActive?: boolean;
        id: string;
        fullName: string;
        phone: string | null;
        email: string | null;
        role: string;
    };
    message: string;
}>;
/**
 * Resend OTP verification code
 */
export declare function resendOTPUser(identifier: string): Promise<{
    success: boolean;
    message: string;
}>;
/**
 * Sign in using Phone Number OR Email Address
 */
export declare function loginUser(identifier: string, password: string, meta?: RequestMetadata, rememberMe?: boolean): Promise<{
    accessToken: string;
    refreshToken: string;
    expiresAt: Date;
    isPersistent: boolean;
    token: string;
    user: {
        avatarUrl: string | null;
        preferredLanguage: "en" | "am" | "om";
        orderSmsUpdates: boolean;
        preferences: {
            preferredLanguage: "en" | "am" | "om";
            orderSmsUpdates: boolean;
        };
        createdAt?: Date;
        isVerified: boolean;
        onboardingStatus: string;
        isActive?: boolean;
        id: string;
        fullName: string;
        phone: string | null;
        email: string | null;
        role: string;
    };
}>;
/**
 * Forgot Password - Send Single-Use OTP (Prevents Account Enumeration)
 */
export declare function forgotPassword(identifier: string): Promise<{
    success: boolean;
    message: string;
}>;
/**
 * Verify Recovery Code
 */
export declare function verifyPasswordResetCode(identifier: string, code: string): Promise<{
    valid: boolean;
    resetToken: string;
    expiresInMinutes: number;
    message: string;
}>;
/**
 * Reset Password with Verified Reset Token (or unverified 6-digit OTP for direct single-step reset)
 */
export declare function resetPasswordWithCode(identifier: string, codeOrToken: string, newPassword: string, explicitResetToken?: string): Promise<{
    success: boolean;
    message: string;
}>;
/**
 * Get current authenticated user details
 */
export declare function getUserById(userId: string): Promise<{
    avatarUrl: string | null;
    preferredLanguage: "en" | "am" | "om";
    orderSmsUpdates: boolean;
    preferences: {
        preferredLanguage: "en" | "am" | "om";
        orderSmsUpdates: boolean;
    };
    createdAt?: Date;
    isVerified: boolean;
    onboardingStatus: string;
    isActive?: boolean;
    id: string;
    fullName: string;
    phone: string | null;
    email: string | null;
    role: string;
}>;
export interface UpdateProfileInput {
    fullName?: string;
    email?: string | null;
    phone?: string | null;
    preferredLanguage?: string;
    orderSmsUpdates?: boolean;
}
/**
 * Update authenticated user's self-service profile fields and notification preferences.
 * Enforces email/phone uniqueness, normalizes Ethiopian phone numbers, validates language codes,
 * prevents mass assignment, and records an immutable AuditLog entry.
 */
export declare function updateUserProfile(userId: string, input: UpdateProfileInput, meta?: RequestMetadata): Promise<{
    avatarUrl: string | null;
    preferredLanguage: "en" | "am" | "om";
    orderSmsUpdates: boolean;
    preferences: {
        preferredLanguage: "en" | "am" | "om";
        orderSmsUpdates: boolean;
    };
    createdAt?: Date;
    isVerified: boolean;
    onboardingStatus: string;
    isActive?: boolean;
    id: string;
    fullName: string;
    phone: string | null;
    email: string | null;
    role: string;
}>;
/**
 * Change authenticated user's password.
 * Verifies currentPassword (unless Google-only user with null passwordHash),
 * enforces strong password rules, atomically revokes all prior refresh tokens,
 * increments tokenVersion, records AuditLog, and returns a fresh session for this device.
 */
export declare function changeUserPassword(userId: string, input: {
    currentPassword?: string;
    newPassword: string;
}, meta?: RequestMetadata): Promise<{
    success: boolean;
    message: string;
    accessToken: string;
    refreshToken: string;
    expiresAt: Date;
}>;
export declare function __setGoogleVerifierForTesting(verifier: ((token: string) => Promise<any>) | null): void;
/**
 * Verify a Google ID token or exchange an OAuth authorization code.
 * Validates issuer, audience, signature, expiration, and extracts verified sub and email.
 */
export declare function verifyGoogleCredential(credentialOrCode: string, explicitRedirectUri?: string): Promise<any>;
/**
 * Main Google Authentication Service
 * Supports:
 * - Returning linked Google accounts
 * - Registration of new accounts with Google
 * - Detection of unlinked accounts with identical email (requires password to prevent takeover)
 */
export declare function authenticateWithGoogle(credential: string, meta?: RequestMetadata, redirectUri?: string): Promise<{
    success: boolean;
    isNewUser: boolean;
    user: {
        avatarUrl: string | null;
        preferredLanguage: "en" | "am" | "om";
        orderSmsUpdates: boolean;
        preferences: {
            preferredLanguage: "en" | "am" | "om";
            orderSmsUpdates: boolean;
        };
        createdAt?: Date;
        isVerified: boolean;
        onboardingStatus: string;
        isActive?: boolean;
        id: string;
        fullName: string;
        phone: string | null;
        email: string | null;
        role: string;
    };
    accessToken: string;
    refreshToken: string;
    expiresAt: Date;
}>;
/**
 * Secure Account Linking
 * Requires user to submit their existing account password alongside the Google credential.
 */
export declare function linkGoogleAccount(credential: string, password: string, meta?: RequestMetadata, redirectUri?: string): Promise<{
    success: boolean;
    message: string;
    user: {
        avatarUrl: string | null;
        preferredLanguage: "en" | "am" | "om";
        orderSmsUpdates: boolean;
        preferences: {
            preferredLanguage: "en" | "am" | "om";
            orderSmsUpdates: boolean;
        };
        createdAt?: Date;
        isVerified: boolean;
        onboardingStatus: string;
        isActive?: boolean;
        id: string;
        fullName: string;
        phone: string | null;
        email: string | null;
        role: string;
    };
    accessToken: string;
    refreshToken: string;
    expiresAt: Date;
}>;
//# sourceMappingURL=auth.service.d.ts.map