import type { Request, Response, NextFunction } from "express";
export declare const REFRESH_COOKIE_NAME = "agrimarket_refresh";
/**
 * Production-ready secure cookie options for rotating refresh token
 */
export declare function resolveCookieSecurity(req?: Request): boolean;
export declare function getRefreshCookieOptions(expires?: Date, persistent?: boolean, req?: Request): {
    expires: Date;
    httpOnly: boolean;
    secure: boolean;
    sameSite: "none" | "lax";
    path: string;
} | {
    maxAge: number;
    httpOnly: boolean;
    secure: boolean;
    sameSite: "none" | "lax";
    path: string;
} | {
    httpOnly: boolean;
    secure: boolean;
    sameSite: "none" | "lax";
    path: string;
};
/**
 * Secure cookie options for access token (SSR & middleware access)
 */
export declare function getAccessCookieOptions(expires?: Date, req?: Request): {
    expires: Date;
    httpOnly: boolean;
    secure: boolean;
    sameSite: "none" | "lax";
    path: string;
} | {
    maxAge: number;
    httpOnly: boolean;
    secure: boolean;
    sameSite: "none" | "lax";
    path: string;
};
/**
 * POST /api/auth/register
 */
export declare function handleRegister(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/auth/login
 * Accepts: identifier (email or phone) OR phone OR email, along with password
 */
export declare function handleLogin(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/auth/refresh
 * Silent session rotation using HttpOnly refresh cookie
 */
export declare function handleRefreshToken(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/auth/logout
 * Revokes current refresh token and clears cookie
 */
export declare function handleLogout(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/auth/logout-all
 * Revokes all sessions for user and increments tokenVersion
 */
export declare function handleLogoutAll(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/auth/verify-otp
 */
export declare function handleVerifyOTP(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/auth/resend-otp
 */
export declare function handleResendOTP(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/auth/forgot-password
 */
export declare function handleForgotPassword(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/auth/verify-reset-code
 */
export declare function handleVerifyResetCode(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/auth/reset-password
 */
export declare function handleResetPassword(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/auth/me
 * Returns current authenticated user profile
 */
export declare function handleGetMe(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/auth/google
 * Handles Google Sign-In and Google Sign-Up using verified ID token or OAuth code.
 */
export declare function handleGoogleAuth(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/auth/google/link
 * Securely links a Google identity to an existing account after verifying account password.
 */
export declare function handleGoogleLink(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/auth/google/mobile-callback
 * OAuth redirect target for the AgriMarket mobile app. Google redirects here with
 * `code`/`state` (or `error`). The `state` param is a JSON payload produced by the
 * app containing a nonce and the app's own deep-link return URL. This endpoint only
 * bounces the result back into the app via a 302 — it never exchanges tokens itself.
 */
export declare function handleGoogleMobileCallback(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/auth/profile/avatar
 * Uploads/replaces user profile avatar in Cloudinary directly from memory buffer.
 */
export declare function handleUploadAvatar(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * DELETE /api/auth/profile/avatar
 * Deletes user profile avatar from Cloudinary and clears database fields.
 */
export declare function handleDeleteAvatar(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * PUT /api/auth/profile
 * Updates authenticated user's self-service profile fields (fullName, email, phone).
 */
export declare function handleUpdateProfile(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * PUT /api/auth/password
 * Changes authenticated user's password, revokes prior sessions, and rotates current session tokens.
 */
export declare function handleChangePassword(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/auth/preferences
 * Returns persisted user language and order SMS notification preferences.
 */
export declare function handleGetPreferences(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * PUT / PATCH /api/auth/preferences
 * Updates persisted user language & order SMS preferences on UserProfile.
 */
export declare function handleUpdatePreferences(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/auth/push-token
 * Registers or refreshes an Expo push notification token for the authenticated user.
 */
export declare function handleRegisterPushToken(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * DELETE /api/auth/push-token
 * Deactivates the device's Expo push token on sign-out.
 */
export declare function handleUnregisterPushToken(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
//# sourceMappingURL=auth.controller.d.ts.map