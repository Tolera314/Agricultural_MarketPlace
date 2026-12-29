import { registerUser, loginUser, authenticateWithGoogle, linkGoogleAccount, verifyOTPUser, resendOTPUser, rotateRefreshToken, revokeRefreshToken, revokeAllUserSessions, forgotPassword, verifyPasswordResetCode, resetPasswordWithCode, getUserById, updateUserProfile, changeUserPassword, createSession, } from "../services/auth.service.js";
import { getJwtSecret } from "../middleware/requireAuth.js";
import { getCleanEnv } from "../config/env.js";
import prisma from "../config/prisma.js";
import jwt from "jsonwebtoken";
import { replaceCloudinaryAsset, deleteFromCloudinary, validateFileBuffer } from "../services/cloudinary.service.js";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const REFRESH_COOKIE_NAME = "agrimarket_refresh";
function clearAuthCookies(res, req) {
    const secureCookie = resolveCookieSecurity(req);
    const sameSiteMode = getCleanEnv(process.env.COOKIE_ONLY_WEB_AUTH) === "true"
        ? "lax"
        : (secureCookie ? "none" : "lax");
    const baseClearOpts = {
        httpOnly: true,
        secure: secureCookie,
        sameSite: sameSiteMode,
        path: "/",
    };
    res.clearCookie(REFRESH_COOKIE_NAME, baseClearOpts);
    res.clearCookie("accessToken", baseClearOpts);
}
/**
 * Production-ready secure cookie options for rotating refresh token
 */
export function resolveCookieSecurity(req) {
    const isProduction = process.env.NODE_ENV === "production";
    if (!isProduction)
        return false;
    if (req) {
        if (req.secure || req.headers["x-forwarded-proto"] === "https")
            return true;
        const host = String(req.headers.host || "");
        if (host.startsWith("localhost") || host.startsWith("127.0.0.1"))
            return false;
    }
    const frontendUrl = getCleanEnv(process.env.FRONTEND_URL).toLowerCase();
    if (frontendUrl.startsWith("http://localhost") || frontendUrl.startsWith("http://127.0.0.1")) {
        return false;
    }
    return true;
}
export function getRefreshCookieOptions(expires, persistent = Boolean(expires), req) {
    const secureCookie = resolveCookieSecurity(req);
    const sameSiteMode = isCookieOnlyWebAuth()
        ? "lax"
        : (secureCookie ? "none" : "lax");
    return {
        httpOnly: true,
        secure: secureCookie,
        sameSite: sameSiteMode,
        path: "/",
        ...(persistent ? (expires ? { expires } : { maxAge: 7 * 24 * 60 * 60 * 1000 }) : {}),
    };
}
/**
 * Secure cookie options for access token (SSR & middleware access)
 */
export function getAccessCookieOptions(expires, req) {
    const secureCookie = resolveCookieSecurity(req);
    const sameSiteMode = isCookieOnlyWebAuth()
        ? "lax"
        : (secureCookie ? "none" : "lax");
    return {
        httpOnly: true,
        secure: secureCookie,
        sameSite: sameSiteMode,
        path: "/",
        ...(expires ? { expires } : { maxAge: 15 * 60 * 1000 }), // 15 minutes
    };
}
/**
 * Extract client IP and User-Agent for audit and session tracking
 */
function extractRequestMeta(req) {
    const forwarded = req.headers["x-forwarded-for"];
    const ipAddress = (typeof forwarded === "string" ? forwarded.split(",")[0] : req.socket.remoteAddress) || null;
    const userAgent = req.headers["user-agent"] || null;
    return { ipAddress, userAgent };
}
function isMobileClient(req) {
    return String(req.headers["x-client-platform"] || "").toLowerCase() === "mobile";
}
function isCookieOnlyWebAuth() {
    return getCleanEnv(process.env.COOKIE_ONLY_WEB_AUTH) === "true";
}
function buildAuthTokenPayload(req, result) {
    const mobile = isMobileClient(req);
    const exposeAccessTokenInBody = mobile || !isCookieOnlyWebAuth();
    return {
        ...(exposeAccessTokenInBody && result.accessToken ? { accessToken: result.accessToken } : {}),
        ...(mobile && result.refreshToken ? { refreshToken: result.refreshToken } : {}),
    };
}
/**
 * POST /api/auth/register
 */
export async function handleRegister(req, res, next) {
    try {
        const { fullName, phone, email, password } = req.body;
        if (!fullName || typeof fullName !== "string" || fullName.trim().length < 2) {
            return res.status(400).json({
                success: false,
                error: {
                    field: "fullName",
                    message: "Please enter your full name (at least 2 characters).",
                },
            });
        }
        if (!phone || typeof phone !== "string" || phone.trim().length === 0) {
            return res.status(400).json({
                success: false,
                error: {
                    field: "phone",
                    message: "Phone number is required.",
                },
            });
        }
        if (email && typeof email === "string" && email.trim() !== "") {
            if (!EMAIL_REGEX.test(email.trim())) {
                return res.status(400).json({
                    success: false,
                    error: {
                        field: "email",
                        message: "Please enter a valid email address.",
                    },
                });
            }
        }
        if (!password || typeof password !== "string" || password.length < 8) {
            return res.status(400).json({
                success: false,
                error: {
                    field: "password",
                    message: "Password must be at least 8 characters long.",
                },
            });
        }
        const payload = {
            fullName: fullName.trim(),
            phone: phone.trim(),
            email: email && typeof email === "string" && email.trim() !== "" ? email.trim() : undefined,
            password,
        };
        const meta = extractRequestMeta(req);
        const result = await registerUser(payload, meta);
        // Set secure HttpOnly refresh token and access token cookies
        if (result.refreshToken) {
            res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions(result.expiresAt, true, req));
        }
        if (result.accessToken) {
            res.cookie("accessToken", result.accessToken, getAccessCookieOptions(undefined, req));
        }
        return res.status(201).json({
            success: true,
            message: "Registration successful.",
            data: {
                requiresVerification: result.requiresVerification,
                verificationChannel: result.verificationChannel,
                verificationChannels: result.verificationChannels,
                recipient: result.recipient,
                otpDelivered: result.otpDelivered,
                ...buildAuthTokenPayload(req, result),
                user: result.user,
            },
        });
    }
    catch (error) {
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                error: {
                    field: error.field,
                    message: error.message,
                },
            });
        }
        if (error.message && error.message.includes("Ethiopian phone")) {
            return res.status(400).json({
                success: false,
                error: {
                    field: "phone",
                    message: error.message,
                },
            });
        }
        return next(error);
    }
}
/**
 * POST /api/auth/login
 * Accepts: identifier (email or phone) OR phone OR email, along with password
 */
export async function handleLogin(req, res, next) {
    try {
        const { identifier, phone, email, password, rememberMe } = req.body;
        const loginIdentifier = (identifier || phone || email || "").toString().trim();
        if (!loginIdentifier) {
            return res.status(400).json({
                success: false,
                error: {
                    field: "identifier",
                    message: "Please enter your phone number or email address.",
                },
            });
        }
        if (!password || typeof password !== "string") {
            return res.status(400).json({
                success: false,
                error: {
                    field: "password",
                    message: "Password is required.",
                },
            });
        }
        const meta = extractRequestMeta(req);
        const result = await loginUser(loginIdentifier, password, meta, Boolean(rememberMe));
        // Set secure HttpOnly cookie for refresh token (persistent only when rememberMe=true) and short-lived access token
        const cookieOptions = getRefreshCookieOptions(rememberMe ? result.expiresAt : undefined, Boolean(rememberMe), req);
        res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, cookieOptions);
        if (result.accessToken) {
            res.cookie("accessToken", result.accessToken, getAccessCookieOptions(undefined, req));
        }
        return res.status(200).json({
            success: true,
            message: "Login successful.",
            data: {
                ...buildAuthTokenPayload(req, result),
                rememberMe: Boolean(rememberMe),
                user: result.user,
            },
        });
    }
    catch (error) {
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                error: {
                    message: error.message,
                },
            });
        }
        if (error.message && error.message.includes("Ethiopian phone")) {
            return res.status(400).json({
                success: false,
                error: {
                    field: "identifier",
                    message: error.message,
                },
            });
        }
        return next(error);
    }
}
/**
 * POST /api/auth/refresh
 * Silent session rotation using HttpOnly refresh cookie
 */
export async function handleRefreshToken(req, res, next) {
    try {
        const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken;
        if (!rawRefreshToken || typeof rawRefreshToken !== "string") {
            return res.status(401).json({
                success: false,
                error: {
                    message: "No active session found. Please sign in.",
                },
            });
        }
        const meta = extractRequestMeta(req);
        const result = await rotateRefreshToken(rawRefreshToken, meta);
        // Update HttpOnly cookie with new rotated refresh token (preserving rememberMe policy) and new access token
        res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions(result.isPersistent ? result.expiresAt : undefined, result.isPersistent, req));
        if (result.accessToken) {
            res.cookie("accessToken", result.accessToken, getAccessCookieOptions(undefined, req));
        }
        return res.status(200).json({
            success: true,
            data: {
                ...buildAuthTokenPayload(req, result),
                rememberMe: result.isPersistent,
                user: result.user,
            },
        });
    }
    catch (error) {
        // If refresh fails, clear invalid session cookies
        clearAuthCookies(res, req);
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                error: { message: error.message },
            });
        }
        return next(error);
    }
}
/**
 * POST /api/auth/logout
 * Revokes current refresh token and clears cookie
 */
export async function handleLogout(req, res, next) {
    try {
        const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken;
        if (rawRefreshToken) {
            await revokeRefreshToken(rawRefreshToken);
        }
        clearAuthCookies(res, req);
        return res.status(200).json({
            success: true,
            message: "Logged out successfully.",
        });
    }
    catch (error) {
        clearAuthCookies(res, req);
        return next(error);
    }
}
/**
 * POST /api/auth/logout-all
 * Revokes all sessions for user and increments tokenVersion
 */
export async function handleLogoutAll(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { message: "Authentication required." },
            });
        }
        await revokeAllUserSessions(userId);
        clearAuthCookies(res, req);
        return res.status(200).json({
            success: true,
            message: "All sessions have been signed out.",
        });
    }
    catch (error) {
        return next(error);
    }
}
/**
 * POST /api/auth/verify-otp
 */
export async function handleVerifyOTP(req, res, next) {
    try {
        const { identifier, otpCode } = req.body;
        if (!identifier || typeof identifier !== "string" || !identifier.trim()) {
            return res.status(400).json({
                success: false,
                error: { field: "identifier", message: "Account phone, email, or user identifier is required." },
            });
        }
        if (!otpCode || typeof otpCode !== "string" || !otpCode.trim()) {
            return res.status(400).json({
                success: false,
                error: { field: "otpCode", message: "6-digit verification code is required." },
            });
        }
        const meta = extractRequestMeta(req);
        const result = await verifyOTPUser(identifier.trim(), otpCode.trim(), meta);
        if (result.refreshToken) {
            res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions(result.expiresAt, true, req));
        }
        if (result.accessToken) {
            res.cookie("accessToken", result.accessToken, getAccessCookieOptions(undefined, req));
        }
        return res.status(200).json({
            success: true,
            message: result.message,
            data: {
                ...buildAuthTokenPayload(req, result),
                rememberMe: true,
                user: result.user,
            },
        });
    }
    catch (error) {
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                error: {
                    field: error.field,
                    message: error.message,
                },
            });
        }
        return next(error);
    }
}
/**
 * POST /api/auth/resend-otp
 */
export async function handleResendOTP(req, res, next) {
    try {
        const { identifier } = req.body;
        if (!identifier || typeof identifier !== "string" || !identifier.trim()) {
            return res.status(400).json({
                success: false,
                error: { field: "identifier", message: "Account phone or email is required." },
            });
        }
        const result = await resendOTPUser(identifier.trim());
        return res.status(200).json({
            success: true,
            message: result.message,
            data: result,
        });
    }
    catch (error) {
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                error: {
                    field: error.field,
                    message: error.message,
                },
            });
        }
        return next(error);
    }
}
/**
 * POST /api/auth/forgot-password
 */
export async function handleForgotPassword(req, res, next) {
    try {
        const { identifier } = req.body;
        if (!identifier || typeof identifier !== "string" || !identifier.trim()) {
            return res.status(400).json({
                success: false,
                error: {
                    field: "identifier",
                    message: "Please enter your registered phone number or email address.",
                },
            });
        }
        const result = await forgotPassword(identifier.trim());
        return res.status(200).json({
            success: true,
            message: result.message,
            data: result,
        });
    }
    catch (error) {
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                error: { message: error.message },
            });
        }
        return next(error);
    }
}
/**
 * POST /api/auth/verify-reset-code
 */
export async function handleVerifyResetCode(req, res, next) {
    try {
        const { identifier, code } = req.body;
        if (!identifier || !code) {
            return res.status(400).json({
                success: false,
                error: { message: "Identifier and recovery code are required." },
            });
        }
        const result = await verifyPasswordResetCode(identifier.trim(), code.trim());
        return res.status(200).json({
            success: true,
            message: result.message,
            data: result,
        });
    }
    catch (error) {
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                error: { message: error.message },
            });
        }
        return next(error);
    }
}
/**
 * POST /api/auth/reset-password
 */
export async function handleResetPassword(req, res, next) {
    try {
        const { identifier, code, resetToken, newPassword } = req.body;
        if (!identifier || (!code && !resetToken) || !newPassword) {
            return res.status(400).json({
                success: false,
                error: { message: "Identifier, verification code or reset token, and new password are required." },
            });
        }
        const result = await resetPasswordWithCode(identifier.trim(), typeof code === "string" ? code.trim() : "", newPassword, typeof resetToken === "string" ? resetToken.trim() : undefined);
        // Clear session cookies since all sessions are revoked on password change
        clearAuthCookies(res, req);
        return res.status(200).json({
            success: true,
            message: result.message,
            data: result,
        });
    }
    catch (error) {
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                error: {
                    field: error.field,
                    message: error.message,
                },
            });
        }
        return next(error);
    }
}
/**
 * GET /api/auth/me
 * Returns current authenticated user profile
 */
export async function handleGetMe(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { message: "Authentication required." },
            });
        }
        const user = await getUserById(userId);
        return res.status(200).json({
            success: true,
            data: { user },
        });
    }
    catch (error) {
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                error: { message: error.message },
            });
        }
        return next(error);
    }
}
/**
 * POST /api/auth/google
 * Handles Google Sign-In and Google Sign-Up using verified ID token or OAuth code.
 */
export async function handleGoogleAuth(req, res, next) {
    try {
        const credential = req.body.credential || req.body.idToken || req.body.code;
        const redirectUri = req.body.redirectUri;
        if (!credential || typeof credential !== "string") {
            return res.status(400).json({
                success: false,
                error: {
                    field: "credential",
                    message: "Google credential token or authorization code is required.",
                },
            });
        }
        const meta = extractRequestMeta(req);
        const result = await authenticateWithGoogle(credential.trim(), meta, redirectUri);
        // Set secure HttpOnly cookies for refresh token and access token
        if (result.refreshToken) {
            res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions(result.expiresAt, true, req));
        }
        if (result.accessToken) {
            res.cookie("accessToken", result.accessToken, getAccessCookieOptions(undefined, req));
        }
        const redirectUrl = result.isNewUser
            ? "/onboarding/select-role"
            : (result.user.onboardingStatus === "COMPLETED" ? "/dashboard" : "/onboarding/select-role");
        return res.status(result.isNewUser ? 201 : 200).json({
            success: true,
            message: result.isNewUser ? "Welcome to AgriMarket! Account created with Google." : "Signed in with Google successfully.",
            isNewUser: result.isNewUser,
            data: {
                ...buildAuthTokenPayload(req, result),
                rememberMe: true,
                user: result.user,
                redirectUrl,
            },
        });
    }
    catch (error) {
        if (error.status === 409 && error.requiresLinkVerification) {
            return res.status(409).json({
                success: false,
                requiresLinkVerification: true,
                email: error.email,
                googleSub: error.googleSub,
                linkCredential: error.linkCredential || undefined,
                message: error.message,
            });
        }
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                error: {
                    field: error.field,
                    message: error.message,
                },
            });
        }
        return next(error);
    }
}
/**
 * POST /api/auth/google/link
 * Securely links a Google identity to an existing account after verifying account password.
 */
export async function handleGoogleLink(req, res, next) {
    try {
        const credential = req.body.credential || req.body.idToken;
        const password = req.body.password;
        const redirectUri = req.body.redirectUri;
        if (!credential) {
            return res.status(400).json({
                success: false,
                error: { field: "credential", message: "Google credential is required." },
            });
        }
        if (!password) {
            return res.status(400).json({
                success: false,
                error: { field: "password", message: "Account password is required to link identity." },
            });
        }
        const meta = extractRequestMeta(req);
        const result = await linkGoogleAccount(credential.trim(), password, meta, redirectUri);
        if (result.refreshToken) {
            res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions(result.expiresAt, true, req));
        }
        if (result.accessToken) {
            res.cookie("accessToken", result.accessToken, getAccessCookieOptions(undefined, req));
        }
        return res.status(200).json({
            success: true,
            message: result.message,
            data: {
                ...buildAuthTokenPayload(req, result),
                rememberMe: true,
                user: result.user,
                redirectUrl: result.user.onboardingStatus === "COMPLETED" ? "/dashboard" : "/onboarding/select-role",
            },
        });
    }
    catch (error) {
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                error: {
                    field: error.field,
                    message: error.message,
                },
            });
        }
        return next(error);
    }
}
/**
 * GET /api/auth/google/mobile-callback
 * OAuth redirect target for the AgriMarket mobile app. Google redirects here with
 * `code`/`state` (or `error`). The `state` param is a JSON payload produced by the
 * app containing a nonce and the app's own deep-link return URL. This endpoint only
 * bounces the result back into the app via a 302 — it never exchanges tokens itself.
 */
export async function handleGoogleMobileCallback(req, res, next) {
    try {
        const { code, state, error, error_description } = req.query;
        let payload = null;
        try {
            payload = state ? JSON.parse(state) : null;
        }
        catch {
            payload = null;
        }
        const returnUrl = payload?.r;
        const isAllowedReturnUrl = (url) => {
            if (!url)
                return false;
            try {
                const parsed = new URL(url);
                if (parsed.protocol === "agrimarket:" || parsed.protocol === "exp:")
                    return true;
                return ((parsed.protocol === "http:" || parsed.protocol === "https:") &&
                    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1"));
            }
            catch {
                return false;
            }
        };
        if (!payload?.n || !isAllowedReturnUrl(returnUrl)) {
            return res.status(400).type("html").send("<!doctype html><html><body style=\"font-family:sans-serif;text-align:center;padding:3rem\">" +
                "<h2>Invalid Google sign-in request</h2>" +
                "<p>The mobile app did not provide a valid return URL. Please try signing in again.</p>" +
                "</body></html>");
        }
        const separator = returnUrl.includes("?") ? "&" : "?";
        const params = new URLSearchParams();
        params.set("state", state);
        if (error) {
            params.set("error", error);
            if (error_description)
                params.set("error_description", error_description);
        }
        else if (code) {
            params.set("code", code);
        }
        else {
            params.set("error", "missing_code");
        }
        return res.redirect(302, `${returnUrl}${separator}${params.toString()}`);
    }
    catch (err) {
        return next(err);
    }
}
/**
 * POST /api/auth/profile/avatar
 * Uploads/replaces user profile avatar in Cloudinary directly from memory buffer.
 */
export async function handleUploadAvatar(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { field: "auth", message: "Authentication required to update avatar." },
            });
        }
        if (!req.file || !req.file.buffer) {
            return res.status(400).json({
                success: false,
                error: { field: "avatar", message: "Please select an image file to upload as your avatar." },
            });
        }
        const detectedMime = validateFileBuffer(req.file.buffer, req.file.originalname, req.file.mimetype, {
            allowedMimes: ["image/jpeg", "image/png", "image/webp"],
            maxSizeBytes: 3 * 1024 * 1024,
            fieldName: "avatar",
        });
        const user = await prisma.user.findUnique({
            where: { id: userId },
            include: { userProfile: true },
        });
        if (!user) {
            return res.status(404).json({
                success: false,
                error: { field: "user", message: "User account could not be found." },
            });
        }
        // Replace old avatar in Cloudinary (uploads new first, deletes old afterwards)
        const uploaded = await replaceCloudinaryAsset(user.userProfile?.avatarPublicId, req.file.buffer, {
            folder: "agrimarket/avatars",
            resourceType: "image",
            tags: ["avatar", `user_${userId}`],
        });
        const updatedProfile = await prisma.userProfile.upsert({
            where: { userId },
            create: {
                userId,
                avatarUrl: uploaded.secureUrl,
                avatarPublicId: uploaded.publicId,
            },
            update: {
                avatarUrl: uploaded.secureUrl,
                avatarPublicId: uploaded.publicId,
            },
        });
        return res.status(200).json({
            success: true,
            message: "Avatar updated successfully.",
            data: {
                avatarUrl: updatedProfile.avatarUrl,
                avatarPublicId: updatedProfile.avatarPublicId,
            },
        });
    }
    catch (error) {
        return next(error);
    }
}
/**
 * DELETE /api/auth/profile/avatar
 * Deletes user profile avatar from Cloudinary and clears database fields.
 */
export async function handleDeleteAvatar(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { field: "auth", message: "Authentication required." },
            });
        }
        const user = await prisma.user.findUnique({
            where: { id: userId },
            include: { userProfile: true },
        });
        if (!user || !user.userProfile) {
            return res.status(200).json({
                success: true,
                message: "No avatar to remove.",
            });
        }
        if (user.userProfile.avatarPublicId) {
            await deleteFromCloudinary(user.userProfile.avatarPublicId, "image");
        }
        await prisma.userProfile.update({
            where: { userId },
            data: {
                avatarUrl: null,
                avatarPublicId: null,
            },
        });
        return res.status(200).json({
            success: true,
            message: "Avatar removed successfully.",
        });
    }
    catch (error) {
        return next(error);
    }
}
/**
 * PUT /api/auth/profile
 * Updates authenticated user's self-service profile fields (fullName, email, phone).
 */
export async function handleUpdateProfile(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { field: "auth", message: "Authentication required." },
            });
        }
        const { fullName, email, phone, preferredLanguage, orderSmsUpdates } = req.body || {};
        if (fullName === undefined &&
            email === undefined &&
            phone === undefined &&
            preferredLanguage === undefined &&
            orderSmsUpdates === undefined) {
            return res.status(400).json({
                success: false,
                error: { message: "Provide at least one profile or preference field to update." },
            });
        }
        const meta = extractRequestMeta(req);
        const updatedUser = await updateUserProfile(userId, { fullName, email, phone, preferredLanguage, orderSmsUpdates }, meta);
        return res.status(200).json({
            success: true,
            message: "Profile updated successfully.",
            data: { user: updatedUser },
        });
    }
    catch (error) {
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                error: {
                    field: error.field,
                    message: error.message,
                },
            });
        }
        return next(error);
    }
}
/**
 * PUT /api/auth/password
 * Changes authenticated user's password, revokes prior sessions, and rotates current session tokens.
 */
export async function handleChangePassword(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { field: "auth", message: "Authentication required." },
            });
        }
        const { currentPassword, newPassword } = req.body || {};
        if (!newPassword || typeof newPassword !== "string") {
            return res.status(400).json({
                success: false,
                error: { field: "newPassword", message: "New password is required." },
            });
        }
        const meta = extractRequestMeta(req);
        const result = await changeUserPassword(userId, { currentPassword, newPassword }, meta);
        if (result.refreshToken) {
            res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions(result.expiresAt, true, req));
        }
        if (result.accessToken) {
            res.cookie("accessToken", result.accessToken, getAccessCookieOptions(undefined, req));
        }
        return res.status(200).json({
            success: true,
            message: result.message,
            data: {
                ...buildAuthTokenPayload(req, result),
                rememberMe: true,
            },
        });
    }
    catch (error) {
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                error: {
                    field: error.field,
                    message: error.message,
                },
            });
        }
        return next(error);
    }
}
/**
 * GET /api/auth/preferences
 * Returns persisted user language and order SMS notification preferences.
 */
export async function handleGetPreferences(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { field: "auth", message: "Authentication required." },
            });
        }
        const user = await getUserById(userId);
        return res.status(200).json({
            success: true,
            data: {
                preferredLanguage: user.preferredLanguage,
                orderSmsUpdates: user.orderSmsUpdates,
            },
        });
    }
    catch (error) {
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                error: { message: error.message },
            });
        }
        return next(error);
    }
}
/**
 * PUT / PATCH /api/auth/preferences
 * Updates persisted user language & order SMS preferences on UserProfile.
 */
export async function handleUpdatePreferences(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { field: "auth", message: "Authentication required." },
            });
        }
        const { preferredLanguage, orderSmsUpdates } = req.body || {};
        if (preferredLanguage === undefined && orderSmsUpdates === undefined) {
            return res.status(400).json({
                success: false,
                error: { message: "Provide preferredLanguage or orderSmsUpdates to update." },
            });
        }
        const meta = extractRequestMeta(req);
        const updatedUser = await updateUserProfile(userId, { preferredLanguage, orderSmsUpdates }, meta);
        return res.status(200).json({
            success: true,
            message: "Preferences saved successfully.",
            data: {
                preferredLanguage: updatedUser.preferredLanguage,
                orderSmsUpdates: updatedUser.orderSmsUpdates,
                user: updatedUser,
            },
        });
    }
    catch (error) {
        if (error.status) {
            return res.status(error.status).json({
                success: false,
                error: {
                    field: error.field,
                    message: error.message,
                },
            });
        }
        return next(error);
    }
}
/**
 * POST /api/auth/push-token
 * Registers or refreshes an Expo push notification token for the authenticated user.
 */
export async function handleRegisterPushToken(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({ success: false, error: { message: "Authentication required." } });
        }
        const { token, platform } = req.body || {};
        const cleanToken = typeof token === "string" ? token.trim() : "";
        if (!cleanToken || cleanToken.length < 16 || cleanToken.length > 256) {
            return res.status(400).json({
                success: false,
                error: { field: "token", message: "Valid push notification token is required." },
            });
        }
        const cleanPlatform = typeof platform === "string" && ["ios", "android", "web"].includes(platform.trim().toLowerCase())
            ? platform.trim().toLowerCase()
            : "android";
        const saved = await prisma.devicePushToken.upsert({
            where: { token: cleanToken },
            create: {
                userId,
                token: cleanToken,
                platform: cleanPlatform,
                isActive: true,
                lastSeenAt: new Date(),
            },
            update: {
                userId,
                platform: cleanPlatform,
                isActive: true,
                lastSeenAt: new Date(),
            },
        });
        return res.status(200).json({
            success: true,
            data: { id: saved.id, platform: saved.platform, isActive: saved.isActive },
        });
    }
    catch (error) {
        return next(error);
    }
}
/**
 * DELETE /api/auth/push-token
 * Deactivates the device's Expo push token on sign-out.
 */
export async function handleUnregisterPushToken(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({ success: false, error: { message: "Authentication required." } });
        }
        const rawToken = req.body?.token || req.query?.token;
        const cleanToken = typeof rawToken === "string" ? rawToken.trim() : "";
        if (cleanToken) {
            await prisma.devicePushToken.updateMany({
                where: { userId, token: cleanToken },
                data: { isActive: false },
            });
        }
        return res.status(200).json({ success: true });
    }
    catch (error) {
        return next(error);
    }
}
//# sourceMappingURL=auth.controller.js.map