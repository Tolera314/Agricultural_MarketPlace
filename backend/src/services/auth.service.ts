import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { AuditAction } from "@prisma/client";
import { OAuth2Client } from "google-auth-library";
import prisma from "../config/prisma.js";
import { NotificationService } from "./notification.service.js";
import { getCleanEnv, getFrontendUrl } from "../config/env.js";
import { getJwtSecret } from "../middleware/requireAuth.js";
import { getEffectivePermissions } from "../config/permissions.js";
import { getRequestMeta } from "../utils/requestMeta.js";

async function recordAuthAuditEvent(params: {
  actorId?: string | null;
  action: AuditAction;
  entityType: string;
  entityId: string;
  reason: string;
  newValue?: Record<string, unknown>;
  meta?: RequestMetadata;
}) {
  try {
    const reqMeta = getRequestMeta();
    const auditLogRepo = (prisma as any)?.auditLog;
    if (!auditLogRepo || typeof auditLogRepo.create !== "function") return;

    await auditLogRepo.create({
      data: {
        actorId: params.actorId ?? null,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        reason: params.reason,
        newValue: params.newValue ? JSON.parse(JSON.stringify(params.newValue)) : undefined,
        ipAddress: params.meta?.ipAddress ?? reqMeta.ipAddress ?? null,
        userAgent: params.meta?.userAgent ?? reqMeta.userAgent ?? null,
      },
    });
  } catch {
    // Audit telemetry must never break authentication flows
  }
}

const SALT_ROUNDS = 12;
const MAX_OTP_ATTEMPTS = 5;
const OTP_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const PASSWORD_RESET_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const ACCESS_TOKEN_EXPIRES_IN = process.env.ACCESS_TOKEN_EXPIRES_IN || "15m";

function assertOtpNotLocked(user: { otpLockedUntil?: Date | null }) {
  if (user.otpLockedUntil && user.otpLockedUntil > new Date()) {
    const err = new Error(
      "Too many invalid verification attempts. Please wait 15 minutes before requesting or trying another code."
    );
    (err as any).status = 429;
    (err as any).code = "OTP_LOCKED";
    (err as any).field = "otpCode";
    throw err;
  }
}

async function recordFailedOtpAttempt(userId: string, currentAttempts: number) {
  const nextAttempts = currentAttempts + 1;
  const lockedUntil = nextAttempts >= MAX_OTP_ATTEMPTS ? new Date(Date.now() + OTP_LOCKOUT_MS) : null;
  await prisma.user.update({
    where: { id: userId },
    data: {
      otpFailedAttempts: nextAttempts,
      ...(lockedUntil ? { otpLockedUntil: lockedUntil } : {}),
    },
  });
  if (lockedUntil) {
    const err = new Error(
      "Too many invalid verification attempts. Verification has been locked for 15 minutes."
    );
    (err as any).status = 429;
    (err as any).code = "OTP_LOCKED";
    (err as any).field = "otpCode";
    throw err;
  }
}

export function generateSecureOtpCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function hashOtpCode(rawCode: string): string {
  return crypto.createHash("sha256").update(String(rawCode || "").trim()).digest("hex");
}

export function verifyOtpDigest(candidateCode: string, storedValue: string): boolean {
  const cleanCandidate = String(candidateCode || "").trim();
  const cleanStored = String(storedValue || "").trim();
  if (!cleanCandidate || !cleanStored) return false;

  const candidateDigest = hashOtpCode(cleanCandidate);
  const storedDigest = /^[a-f0-9]{64}$/i.test(cleanStored)
    ? cleanStored.toLowerCase()
    : hashOtpCode(cleanStored);

  const a = Buffer.from(candidateDigest, "utf8");
  const b = Buffer.from(storedDigest, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function hashResetToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}
export const STANDARD_SESSION_HOURS = Math.max(1, Number(process.env.STANDARD_SESSION_HOURS) || 24);
export const REMEMBER_ME_REFRESH_DAYS = Math.max(1, Number(process.env.REFRESH_TOKEN_DAYS) || 30);

export const SUPPORTED_LANGUAGES = ["en", "am", "om"] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

const USER_PROFILE_PUBLIC_SELECT = {
  avatarUrl: true,
  preferredLanguage: true,
  orderSmsUpdates: true,
} as const;

/**
 * Shared serializer ensuring every auth response consistently exposes profile avatar & user preferences.
 */
export function serializeAuthUser(user: {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  role: string;
  isActive?: boolean;
  isVerified: boolean;
  onboardingStatus?: string | null;
  adminPermissions?: unknown;
  createdAt?: Date;
  userProfile?: {
    avatarUrl?: string | null;
    preferredLanguage?: string | null;
    orderSmsUpdates?: boolean | null;
  } | null;
}) {
  const rawLang = user.userProfile?.preferredLanguage;
  const preferredLanguage: SupportedLanguage = SUPPORTED_LANGUAGES.includes(rawLang as SupportedLanguage)
    ? (rawLang as SupportedLanguage)
    : "en";
  const orderSmsUpdates =
    typeof user.userProfile?.orderSmsUpdates === "boolean" ? user.userProfile.orderSmsUpdates : true;

  return {
    id: user.id,
    fullName: user.fullName,
    phone: user.phone,
    email: user.email,
    role: user.role,
    permissions: getEffectivePermissions(user.role, user.adminPermissions),
    ...(user.isActive !== undefined ? { isActive: user.isActive } : {}),
    isVerified: user.isVerified,
    onboardingStatus: user.onboardingStatus || "PENDING_ROLE",
    ...(user.createdAt !== undefined ? { createdAt: user.createdAt } : {}),
    avatarUrl: user.userProfile?.avatarUrl ?? null,
    preferredLanguage,
    orderSmsUpdates,
    preferences: {
      preferredLanguage,
      orderSmsUpdates,
    },
  };
}

/**
 * Issue a short-lived, cryptographically signed JWT carrying role & revocation version.
 */
export function signAccessToken(user: { id: string; role: string; tokenVersion: number }): string {
  return jwt.sign(
    { sub: user.id, role: user.role, tokenVersion: user.tokenVersion },
    getJwtSecret(),
    { expiresIn: ACCESS_TOKEN_EXPIRES_IN } as jwt.SignOptions
  );
}

/**
 * Password Policy Enforcement:
 * Minimum 8 characters, at least 1 uppercase, at least 1 digit, at least 1 symbol.
 * Never trimmed, never silently modified.
 */
export function validatePasswordStrength(password: string): { valid: boolean; message?: string } {
  if (!password || typeof password !== "string") {
    return { valid: false, message: "Password is required." };
  }
  if (password.length < 8) {
    return { valid: false, message: "Password must be at least 8 characters long." };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, message: "Password must contain at least one uppercase letter." };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, message: "Password must contain at least one digit." };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { valid: false, message: "Password must contain at least one special symbol." };
  }
  return { valid: true };
}

/**
 * Normalise an Ethiopian phone number to canonical E.164 (+251XXXXXXXXX).
 */
export function normalizeEthiopianPhone(raw: string): string {
  const digits = raw.replace(/[\s\-().]/g, "");
  if (/^\+251\d{9}$/.test(digits)) return digits;
  if (/^251\d{9}$/.test(digits)) return `+${digits}`;
  if (/^0[97]\d{8}$/.test(digits)) return `+251${digits.slice(1)}`;
  if (/^[97]\d{8}$/.test(digits)) return `+251${digits}`;
  throw new Error("Invalid Ethiopian phone number format. Please use +251 9XX XXX XXX or +251 7XX XXX XXX.");
}

/**
 * Resolve whether an identifier is an email address or Ethiopian phone number.
 */
export function resolveUserIdentifier(identifier: string): { isEmail: boolean; value: string } {
  const trimmed = (identifier || "").trim();
  if (!trimmed) {
    throw new Error("Please enter your phone number or email address.");
  }

  if (trimmed.includes("@")) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmed)) {
      throw new Error("Please enter a valid email address.");
    }
    return { isEmail: true, value: trimmed.toLowerCase() };
  }

  const phone = normalizeEthiopianPhone(trimmed);
  return { isEmail: false, value: phone };
}

/**
 * Hash a raw refresh token using SHA-256 for secure database storage.
 */
function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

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
export async function createSession(
  user: { id: string; role: string; tokenVersion: number },
  meta: RequestMetadata = {},
  familyOrOptions?: string | { family?: string; rememberMe?: boolean }
) {
  const opts =
    typeof familyOrOptions === "string"
      ? { family: familyOrOptions, rememberMe: true }
      : {
          family: familyOrOptions?.family,
          rememberMe: familyOrOptions?.rememberMe !== undefined ? familyOrOptions.rememberMe : true,
        };

  // 1. Short-lived Access Token
  const accessToken = signAccessToken(user);

  // 2. Cryptographically secure 64-character Refresh Token
  const rawRefreshToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawRefreshToken);
  const tokenFamily = opts.family || crypto.randomUUID();
  const isPersistent = Boolean(opts.rememberMe);
  const ttlMs = isPersistent
    ? REMEMBER_ME_REFRESH_DAYS * 24 * 60 * 60 * 1000
    : STANDARD_SESSION_HOURS * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);

  // 3. Store refresh token in database
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash,
      family: tokenFamily,
      expiresAt,
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
    },
  });

  return {
    accessToken,
    refreshToken: rawRefreshToken,
    expiresAt,
    isPersistent,
  };
}

/**
 * Rotate Refresh Token with Reuse Detection
 */
export async function rotateRefreshToken(rawRefreshToken: string, meta: RequestMetadata = {}) {
  const tokenHash = hashToken(rawRefreshToken);

  const existingToken = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: { include: { userProfile: { select: USER_PROFILE_PUBLIC_SELECT } } } },
  });

  if (!existingToken) {
    const err = new Error("Invalid or unrecognized refresh session. Please sign in again.");
    (err as any).status = 401;
    throw err;
  }

  // REUSE DETECTION: If an already-revoked token is presented, compromise is suspected.
  // Immediately revoke all tokens in the family to protect the user account!
  if (existingToken.isRevoked) {
    await prisma.refreshToken.updateMany({
      where: { family: existingToken.family },
      data: { isRevoked: true },
    });

    await recordAuthAuditEvent({
      actorId: existingToken.userId,
      action: AuditAction.SECURITY_EVENT,
      entityType: "RefreshToken",
      entityId: existingToken.userId,
      reason: "Refresh token reuse detected; entire session family revoked",
      newValue: { family: existingToken.family, outcome: "TOKEN_REUSE_REVOKED" },
      meta,
    });

    const err = new Error("Suspicious session reuse detected. For security, all sessions have been signed out.");
    (err as any).status = 401;
    throw err;
  }

  // Expiration check
  if (existingToken.expiresAt < new Date()) {
    await prisma.refreshToken.update({
      where: { id: existingToken.id },
      data: { isRevoked: true },
    });
    const err = new Error("Session has expired. Please sign in again.");
    (err as any).status = 401;
    throw err;
  }

  const user = existingToken.user;
  if (!user.isActive) {
    const err = new Error("Account has been deactivated. Please contact support.");
    (err as any).status = 403;
    throw err;
  }

  // Preserve original persistence policy (rememberMe vs session-only) across rotations
  const originalSpanMs = existingToken.expiresAt.getTime() - existingToken.createdAt.getTime();
  const isPersistent = originalSpanMs > 25 * 60 * 60 * 1000;

  // Invalidate consumed token
  await prisma.refreshToken.update({
    where: { id: existingToken.id },
    data: { isRevoked: true },
  });

  // Issue new rotated pair maintaining the same family & persistence mode
  const session = await createSession(
    { id: user.id, role: user.role, tokenVersion: user.tokenVersion },
    meta,
    { family: existingToken.family, rememberMe: isPersistent }
  );

  return {
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    expiresAt: session.expiresAt,
    isPersistent: session.isPersistent,
    user: serializeAuthUser(user),
  };
}

/**
 * Revoke specific refresh token on logout
 */
export async function revokeRefreshToken(rawRefreshToken: string) {
  if (!rawRefreshToken) return;
  const tokenHash = hashToken(rawRefreshToken);
  try {
    await prisma.refreshToken.updateMany({
      where: { tokenHash },
      data: { isRevoked: true },
    });
  } catch (err) {
    // Graceful no-op if token does not exist
  }
}

/**
 * Revoke all active sessions for a user (e.g., password change or global logout)
 */
export async function revokeAllUserSessions(userId: string) {
  await prisma.$transaction([
    prisma.refreshToken.updateMany({
      where: { userId, isRevoked: false },
      data: { isRevoked: true },
    }),
    prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    }),
  ]);
}

/**
 * Register a new user
 */
export async function registerUser(input: RegisterInput, meta: RequestMetadata = {}) {
  const { fullName, email, password } = input;

  // Validate password strength
  const passCheck = validatePasswordStrength(password);
  if (!passCheck.valid) {
    const err = new Error(passCheck.message);
    (err as any).status = 400;
    (err as any).field = "password";
    throw err;
  }

  // Normalise phone
  const phone = normalizeEthiopianPhone(input.phone);

  // Duplicate phone check
  const existingPhone = await prisma.user.findUnique({ where: { phone } });
  if (existingPhone) {
    const err = new Error("An account with this phone number already exists.");
    (err as any).status = 409;
    (err as any).field = "phone";
    throw err;
  }

  // Duplicate email check (only if supplied)
  if (email && email.trim() !== "") {
    const existingEmail = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });
    if (existingEmail) {
      const err = new Error("An account with this email address already exists.");
      (err as any).status = 409;
      (err as any).field = "email";
      throw err;
    }
  }

  // Hash password
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  // Generate cryptographically random 6-digit OTP; store SHA-256 hash only (never plaintext on User)
  const otpCode = generateSecureOtpCode();
  const otpCodeHash = hashOtpCode(otpCode);
  const otpExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

  // Create user
  const user = await prisma.user.create({
    data: {
      fullName: fullName.trim(),
      phone,
      email: email && email.trim() !== "" ? email.toLowerCase().trim() : null,
      passwordHash,
      role: "BUYER",
      onboardingStatus: "PENDING_ROLE",
      isVerified: false,
      isActive: true,
      otpCode: null,
      otpExpiresAt,
      tokenVersion: 1,
    },
  });

  // Persist hashed OTPVerification audit record
  await prisma.oTPVerification.create({
    data: {
      userId: user.id,
      code: otpCodeHash,
      purpose: "REGISTER",
      expiresAt: otpExpiresAt,
    },
  });

  // Verification delivery (Email if filled, otherwise SMS)
  const delivery = await NotificationService.sendOTPVerification({
    phone: user.phone || "",
    email: user.email,
    fullName: user.fullName,
    otpCode,
  });

  const session = await createSession(user, meta);

  return {
    requiresVerification: true,
    verificationChannel: delivery.channel,
    recipient: delivery.recipient,
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    expiresAt: session.expiresAt,
    token: session.accessToken,
    user: serializeAuthUser(user),
  };
}

/**
 * Verify 6-digit OTP code submitted by user
 */
export async function verifyOTPUser(identifier: string, otpCode: string, meta: RequestMetadata = {}) {
  const cleanCode = (otpCode || "").trim();

  let user = await prisma.user.findFirst({
    where: {
      OR: [
        { phone: identifier },
        { phone: identifier.replace(/[\s\-().]/g, "") },
        { email: identifier.toLowerCase().trim() },
        { id: identifier },
      ],
    },
    include: {
      userProfile: { select: USER_PROFILE_PUBLIC_SELECT },
    },
  });

  if (!user) {
    const err = new Error("Invalid or expired verification code. Please check your message or email and try again.");
    (err as any).status = 400;
    (err as any).field = "otpCode";
    throw err;
  }

  if (user.isVerified) {
    const session = await createSession(user, meta);
    await recordAuthAuditEvent({
      actorId: user.id,
      action: AuditAction.LOGIN,
      entityType: "AuthSession",
      entityId: user.id,
      reason: "Authenticated via Google OAuth",
      newValue: { outcome: "SUCCESS", method: "GOOGLE", role: user.role },
      meta,
    });
    return {
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      expiresAt: session.expiresAt,
      token: session.accessToken,
      user: serializeAuthUser(user),
      message: "Account already verified.",
    };
  }

  assertOtpNotLocked(user);

  const activeRegisterOtps = await prisma.oTPVerification.findMany({
    where: {
      userId: user.id,
      purpose: "REGISTER",
      isUsed: false,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
    take: 3,
  });

  const matchedOtpRecord = activeRegisterOtps.find((rec) => verifyOtpDigest(cleanCode, rec.code));
  const legacyDirectMatch =
    !matchedOtpRecord &&
    Boolean(user.otpCode) &&
    (!user.otpExpiresAt || user.otpExpiresAt > new Date()) &&
    verifyOtpDigest(cleanCode, user.otpCode!);

  if (!matchedOtpRecord && !legacyDirectMatch) {
    await recordFailedOtpAttempt(user.id, user.otpFailedAttempts ?? 0);
    const err = new Error("Invalid or expired verification code. Please check your message or email and try again.");
    (err as any).status = 400;
    (err as any).field = "otpCode";
    throw err;
  }

  // Activate user & consume all active REGISTER OTPs atomically
  const [updated] = await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        isVerified: true,
        otpCode: null,
        otpExpiresAt: null,
        otpFailedAttempts: 0,
        otpLockedUntil: null,
      },
      include: {
        userProfile: { select: USER_PROFILE_PUBLIC_SELECT },
      },
    }),
    prisma.oTPVerification.updateMany({
      where: { userId: user.id, purpose: "REGISTER", isUsed: false },
      data: { isUsed: true },
    }),
  ]);

  // Send Welcome Notification
  await NotificationService.sendWelcomeNotification({
    phone: updated.phone || "",
    email: updated.email,
    fullName: updated.fullName,
  });

  const session = await createSession(updated, meta);

  await recordAuthAuditEvent({
    actorId: updated.id,
    action: AuditAction.LOGIN,
    entityType: "OTPVerification",
    entityId: updated.id,
    reason: "Account verified via OTP and initial session issued",
    newValue: { method: "OTP", role: updated.role },
    meta,
  });

  return {
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    expiresAt: session.expiresAt,
    token: session.accessToken,
    user: serializeAuthUser(updated),
    message: "Account verified successfully! Welcome to AgriMarket.",
  };
}

/**
 * Resend OTP verification code
 */
export async function resendOTPUser(identifier: string) {
  let user = await prisma.user.findFirst({
    where: {
      OR: [
        { phone: identifier },
        { phone: identifier.replace(/[\s\-().]/g, "") },
        { email: identifier.toLowerCase().trim() },
        { id: identifier },
      ],
    },
  });

  if (!user || !user.isActive || user.isVerified) {
    return {
      success: true,
      message: "If an unverified account exists for this phone or email, a new 6-digit verification code has been sent.",
    };
  }

  assertOtpNotLocked(user);

  const otpCode = generateSecureOtpCode();
  const otpCodeHash = hashOtpCode(otpCode);
  const otpExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { otpCode: null, otpExpiresAt, otpFailedAttempts: 0, otpLockedUntil: null },
    }),
    prisma.oTPVerification.updateMany({
      where: { userId: user.id, purpose: "REGISTER", isUsed: false },
      data: { isUsed: true },
    }),
    prisma.oTPVerification.create({
      data: {
        userId: user.id,
        code: otpCodeHash,
        purpose: "REGISTER",
        expiresAt: otpExpiresAt,
      },
    }),
  ]);

  await NotificationService.sendOTPVerification({
    phone: user.phone || "",
    email: user.email,
    fullName: user.fullName,
    otpCode,
  });

  return {
    success: true,
    message: "If an unverified account exists for this phone or email, a new 6-digit verification code has been sent.",
  };
}

/**
 * Sign in using Phone Number OR Email Address
 */
export async function loginUser(
  identifier: string,
  password: string,
  meta: RequestMetadata = {},
  rememberMe = false
) {
  const resolved = resolveUserIdentifier(identifier);

  const user = await prisma.user.findFirst({
    where: resolved.isEmail
      ? { email: resolved.value }
      : { phone: resolved.value },
    include: {
      userProfile: { select: USER_PROFILE_PUBLIC_SELECT },
    },
  });

  // Constant-time comparison prevention of timing attacks
  if (!user || !user.isActive) {
    await recordAuthAuditEvent({
      actorId: user?.id ?? null,
      action: AuditAction.SECURITY_EVENT,
      entityType: "AuthSession",
      entityId: user?.id ?? resolved.value,
      reason: user ? "Password login blocked for deactivated account" : "Failed login attempt for unrecognized account",
      newValue: { outcome: "FAILED", method: "PASSWORD", identifier: resolved.value },
      meta,
    });
    const err = new Error("Invalid phone/email or password.");
    (err as any).status = 401;
    throw err;
  }

  if (!user.passwordHash) {
    const err = new Error("This account was created with Google Sign-In. Please sign in with Google or reset your password.");
    (err as any).status = 400;
    throw err;
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    await recordAuthAuditEvent({
      actorId: user.id,
      action: AuditAction.SECURITY_EVENT,
      entityType: "AuthSession",
      entityId: user.id,
      reason: "Failed password verification attempt",
      newValue: { outcome: "FAILED", method: "PASSWORD", role: user.role },
      meta,
    });
    const err = new Error("Invalid phone/email or password.");
    (err as any).status = 401;
    throw err;
  }

  const session = await createSession(user, meta, { rememberMe });

  await recordAuthAuditEvent({
    actorId: user.id,
    action: AuditAction.LOGIN,
    entityType: "AuthSession",
    entityId: user.id,
    reason: "Authenticated via password credentials",
    newValue: { outcome: "SUCCESS", method: "PASSWORD", role: user.role, rememberMe },
    meta,
  });

  return {
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    expiresAt: session.expiresAt,
    isPersistent: session.isPersistent,
    token: session.accessToken,
    user: serializeAuthUser(user),
  };
}

/**
 * Forgot Password - Send Single-Use OTP (Prevents Account Enumeration)
 */
export async function forgotPassword(identifier: string) {
  let resolved: { isEmail: boolean; value: string };
  try {
    resolved = resolveUserIdentifier(identifier);
  } catch {
    // Return generic message even for malformed to avoid oracle attacks
    return {
      success: true,
      message: "If an account exists with this phone or email, a recovery code has been sent.",
    };
  }

  const user = await prisma.user.findFirst({
    where: resolved.isEmail
      ? { email: resolved.value }
      : { phone: resolved.value },
    include: {
      userProfile: { select: USER_PROFILE_PUBLIC_SELECT },
    },
  });

  if (!user || !user.isActive || (user.otpLockedUntil && user.otpLockedUntil > new Date())) {
    return {
      success: true,
      message: "If an account exists with this phone or email, a recovery code has been sent.",
    };
  }

  // Generate cryptographically random 6-digit recovery OTP and store SHA-256 hash
  const otpCode = generateSecureOtpCode();
  const otpCodeHash = hashOtpCode(otpCode);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  // Invalidate previous password reset OTPs and clear expired lockout counter
  await prisma.user.update({
    where: { id: user.id },
    data: { otpFailedAttempts: 0, otpLockedUntil: null },
  });
  await prisma.oTPVerification.updateMany({
    where: { userId: user.id, purpose: "PASSWORD_RESET", isUsed: false },
    data: { isUsed: true },
  });

  // Record hashed OTP in database
  await prisma.oTPVerification.create({
    data: {
      userId: user.id,
      code: otpCodeHash,
      purpose: "PASSWORD_RESET",
      expiresAt,
    },
  });

  // Dispatch OTP notification
  await NotificationService.sendPasswordResetOTP({
    phone: user.phone || "",
    email: user.email,
    fullName: user.fullName,
    otpCode,
  });

  return {
    success: true,
    message: "If an account exists with this phone or email, a recovery code has been sent.",
  };
}

/**
 * Verify Recovery Code
 */
export async function verifyPasswordResetCode(identifier: string, code: string) {
  const cleanCode = (code || "").trim();
  const resolved = resolveUserIdentifier(identifier);

  const user = await prisma.user.findFirst({
    where: resolved.isEmail
      ? { email: resolved.value }
      : { phone: resolved.value },
    include: {
      userProfile: { select: USER_PROFILE_PUBLIC_SELECT },
    },
  });

  if (!user) {
    const err = new Error("Invalid or expired password reset code.");
    (err as any).status = 400;
    throw err;
  }

  assertOtpNotLocked(user);

  const resetOtps = await prisma.oTPVerification.findMany({
    where: {
      userId: user.id,
      purpose: "PASSWORD_RESET",
      isUsed: false,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
    take: 3,
  });
  const otpRecord = resetOtps.find((rec) => verifyOtpDigest(cleanCode, rec.code));

  if (!otpRecord) {
    await recordFailedOtpAttempt(user.id, user.otpFailedAttempts ?? 0);
    const err = new Error("Invalid or expired password reset code. Please request a new code.");
    (err as any).status = 400;
    throw err;
  }

  // Consume the 6-digit OTP immediately and issue a single-use short-lived resetToken
  const resetToken = crypto.randomBytes(32).toString("hex");
  const resetTokenHash = hashResetToken(resetToken);
  const resetTokenExpiresAt = new Date(Date.now() + PASSWORD_RESET_TOKEN_TTL_MS);

  await prisma.$transaction([
    prisma.oTPVerification.update({
      where: { id: otpRecord.id },
      data: { isUsed: true },
    }),
    prisma.oTPVerification.updateMany({
      where: { userId: user.id, purpose: "PASSWORD_RESET_TOKEN", isUsed: false },
      data: { isUsed: true },
    }),
    prisma.oTPVerification.create({
      data: {
        userId: user.id,
        code: resetTokenHash,
        purpose: "PASSWORD_RESET_TOKEN",
        expiresAt: resetTokenExpiresAt,
      },
    }),
    prisma.user.update({
      where: { id: user.id },
      data: { otpFailedAttempts: 0, otpLockedUntil: null },
    }),
  ]);

  return {
    valid: true,
    resetToken,
    expiresInMinutes: 10,
    message: "Code verified. Please choose a new password.",
  };
}

/**
 * Reset Password with Verified Reset Token (or unverified 6-digit OTP for direct single-step reset)
 */
export async function resetPasswordWithCode(
  identifier: string,
  codeOrToken: string,
  newPassword: string,
  explicitResetToken?: string
) {
  const rawToken = (explicitResetToken || "").trim();
  const cleanCode = (codeOrToken || "").trim();

  // Validate new password against policy
  const passCheck = validatePasswordStrength(newPassword);
  if (!passCheck.valid) {
    const err = new Error(passCheck.message);
    (err as any).status = 400;
    (err as any).field = "newPassword";
    throw err;
  }

  const resolved = resolveUserIdentifier(identifier);
  const user = await prisma.user.findFirst({
    where: resolved.isEmail
      ? { email: resolved.value }
      : { phone: resolved.value },
    include: {
      userProfile: { select: USER_PROFILE_PUBLIC_SELECT },
    },
  });

  if (!user) {
    const err = new Error("Invalid recovery request.");
    (err as any).status = 400;
    throw err;
  }

  assertOtpNotLocked(user);

  const candidateToken = rawToken || (/^[a-f0-9]{64}$/i.test(cleanCode) ? cleanCode : "");
  const otpRecord = candidateToken
    ? await prisma.oTPVerification.findFirst({
        where: {
          userId: user.id,
          code: hashResetToken(candidateToken),
          purpose: "PASSWORD_RESET_TOKEN",
          isUsed: false,
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: "desc" },
      })
    : (
        await prisma.oTPVerification.findMany({
          where: {
            userId: user.id,
            purpose: "PASSWORD_RESET",
            isUsed: false,
            expiresAt: { gt: new Date() },
          },
          orderBy: { createdAt: "desc" },
          take: 3,
        })
      ).find((rec) => verifyOtpDigest(cleanCode, rec.code));

  if (!otpRecord) {
    if (!candidateToken) {
      await recordFailedOtpAttempt(user.id, user.otpFailedAttempts ?? 0);
    }
    const err = new Error("Invalid or expired verification code.");
    (err as any).status = 400;
    throw err;
  }

  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);

  // Atomically update password, consume token/OTP, clear lockout state, revoke active sessions, increment tokenVersion
  await prisma.$transaction([
    prisma.oTPVerification.update({
      where: { id: otpRecord.id },
      data: { isUsed: true },
    }),
    prisma.oTPVerification.updateMany({
      where: {
        userId: user.id,
        purpose: { in: ["PASSWORD_RESET", "PASSWORD_RESET_TOKEN"] },
        isUsed: false,
      },
      data: { isUsed: true },
    }),
    prisma.refreshToken.updateMany({
      where: { userId: user.id, isRevoked: false },
      data: { isRevoked: true, revokedAt: new Date() },
    }),
    prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        otpFailedAttempts: 0,
        otpLockedUntil: null,
        tokenVersion: { increment: 1 },
      },
    }),
  ]);

  // Dispatch confirmation alert
  await NotificationService.sendPasswordResetSuccessNotification({
    phone: user.phone || "",
    email: user.email,
    fullName: user.fullName,
  });

  await recordAuthAuditEvent({
    actorId: user.id,
    action: AuditAction.SECURITY_EVENT,
    entityType: "User",
    entityId: user.id,
    reason: "Password reset completed and active sessions revoked",
    newValue: { sessionsRevoked: true },
  });

  return {
    success: true,
    message: "Password reset successful. All active sessions have been signed out. Please log in with your new password.",
  };
}

/**
 * Get current authenticated user details
 */
export async function getUserById(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      role: true,
      isActive: true,
      isVerified: true,
      onboardingStatus: true,
      adminPermissions: true,
      createdAt: true,
      userProfile: { select: USER_PROFILE_PUBLIC_SELECT },
    },
  });

  if (!user || !user.isActive) {
    const err = new Error("User not found or account deactivated.");
    (err as any).status = 404;
    throw err;
  }

  return serializeAuthUser(user);
}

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
export async function updateUserProfile(
  userId: string,
  input: UpdateProfileInput,
  meta: RequestMetadata = {}
) {
  const existingUser = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      role: true,
      isActive: true,
      isVerified: true,
      onboardingStatus: true,
      userProfile: { select: USER_PROFILE_PUBLIC_SELECT },
    },
  });

  if (!existingUser || !existingUser.isActive) {
    const err = new Error("User not found or account deactivated.");
    (err as any).status = 404;
    throw err;
  }

  let nextFullName = existingUser.fullName;
  if (input.fullName !== undefined) {
    if (typeof input.fullName !== "string") {
      const err = new Error("Full name must be a valid string.");
      (err as any).status = 400;
      (err as any).field = "fullName";
      throw err;
    }
    const trimmed = input.fullName.trim();
    if (trimmed.length < 2 || trimmed.length > 120) {
      const err = new Error("Full name must be between 2 and 120 characters.");
      (err as any).status = 400;
      (err as any).field = "fullName";
      throw err;
    }
    nextFullName = trimmed;
  }

  let nextEmail = existingUser.email;
  if (input.email !== undefined) {
    if (input.email === null || (typeof input.email === "string" && input.email.trim() === "")) {
      nextEmail = null;
    } else if (typeof input.email === "string") {
      const normalizedEmail = input.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        const err = new Error("Please enter a valid email address.");
        (err as any).status = 400;
        (err as any).field = "email";
        throw err;
      }
      if (normalizedEmail !== existingUser.email) {
        const collision = await prisma.user.findUnique({
          where: { email: normalizedEmail },
          select: { id: true },
        });
        if (collision && collision.id !== userId) {
          const err = new Error("An account with this email address already exists.");
          (err as any).status = 409;
          (err as any).field = "email";
          throw err;
        }
      }
      nextEmail = normalizedEmail;
    } else {
      const err = new Error("Invalid email format.");
      (err as any).status = 400;
      (err as any).field = "email";
      throw err;
    }
  }

  let nextPhone = existingUser.phone;
  if (input.phone !== undefined) {
    if (input.phone === null || (typeof input.phone === "string" && input.phone.trim() === "")) {
      nextPhone = null;
    } else if (typeof input.phone === "string") {
      let normalizedPhone: string;
      try {
        normalizedPhone = normalizeEthiopianPhone(input.phone.trim());
      } catch (phoneErr: any) {
        const err = new Error(phoneErr.message || "Invalid phone number format.");
        (err as any).status = 400;
        (err as any).field = "phone";
        throw err;
      }
      if (normalizedPhone !== existingUser.phone) {
        const collision = await prisma.user.findUnique({
          where: { phone: normalizedPhone },
          select: { id: true },
        });
        if (collision && collision.id !== userId) {
          const err = new Error("An account with this phone number already exists.");
          (err as any).status = 409;
          (err as any).field = "phone";
          throw err;
        }
      }
      nextPhone = normalizedPhone;
    } else {
      const err = new Error("Invalid phone format.");
      (err as any).status = 400;
      (err as any).field = "phone";
      throw err;
    }
  }

  if (!nextPhone && !nextEmail) {
    const err = new Error("Account must retain at least one email address or phone number.");
    (err as any).status = 400;
    (err as any).field = "phone";
    throw err;
  }

  let nextLanguage = existingUser.userProfile?.preferredLanguage || "en";
  if (input.preferredLanguage !== undefined) {
    if (
      typeof input.preferredLanguage !== "string" ||
      !SUPPORTED_LANGUAGES.includes(input.preferredLanguage.trim().toLowerCase() as SupportedLanguage)
    ) {
      const err = new Error("Unsupported language selection. Supported languages: en, am, om.");
      (err as any).status = 400;
      (err as any).field = "preferredLanguage";
      throw err;
    }
    nextLanguage = input.preferredLanguage.trim().toLowerCase();
  }

  let nextSmsUpdates =
    typeof existingUser.userProfile?.orderSmsUpdates === "boolean"
      ? existingUser.userProfile.orderSmsUpdates
      : true;
  if (input.orderSmsUpdates !== undefined) {
    if (typeof input.orderSmsUpdates !== "boolean") {
      const err = new Error("orderSmsUpdates preference must be a boolean.");
      (err as any).status = 400;
      (err as any).field = "orderSmsUpdates";
      throw err;
    }
    nextSmsUpdates = input.orderSmsUpdates;
  }

  const updated = await prisma.$transaction(async (tx) => {
    const hasPreferenceUpdate =
      input.preferredLanguage !== undefined || input.orderSmsUpdates !== undefined;
    if (hasPreferenceUpdate) {
      await tx.userProfile.upsert({
        where: { userId },
        create: {
          userId,
          preferredLanguage: nextLanguage,
          orderSmsUpdates: nextSmsUpdates,
        },
        update: {
          ...(input.preferredLanguage !== undefined ? { preferredLanguage: nextLanguage } : {}),
          ...(input.orderSmsUpdates !== undefined ? { orderSmsUpdates: nextSmsUpdates } : {}),
        },
      });
    }

    const saved = await tx.user.update({
      where: { id: userId },
      data: {
        fullName: nextFullName,
        email: nextEmail,
        phone: nextPhone,
      },
      select: {
        id: true,
        fullName: true,
        phone: true,
        email: true,
        role: true,
        isActive: true,
        isVerified: true,
        onboardingStatus: true,
        userProfile: { select: USER_PROFILE_PUBLIC_SELECT },
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: userId,
        action: "UPDATE",
        entityType: "USER_PROFILE",
        entityId: userId,
        previousValue: {
          fullName: existingUser.fullName,
          email: existingUser.email,
          phone: existingUser.phone,
          preferredLanguage: existingUser.userProfile?.preferredLanguage ?? "en",
          orderSmsUpdates: existingUser.userProfile?.orderSmsUpdates ?? true,
        },
        newValue: {
          fullName: saved.fullName,
          email: saved.email,
          phone: saved.phone,
          preferredLanguage: saved.userProfile?.preferredLanguage ?? "en",
          orderSmsUpdates: saved.userProfile?.orderSmsUpdates ?? true,
        },
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
    });

    return saved;
  });

  return serializeAuthUser(updated);
}

/**
 * Change authenticated user's password.
 * Verifies currentPassword (unless Google-only user with null passwordHash),
 * enforces strong password rules, atomically revokes all prior refresh tokens,
 * increments tokenVersion, records AuditLog, and returns a fresh session for this device.
 */
export async function changeUserPassword(
  userId: string,
  input: { currentPassword?: string; newPassword: string },
  meta: RequestMetadata = {}
) {
  const passCheck = validatePasswordStrength(input.newPassword);
  if (!passCheck.valid) {
    const err = new Error(passCheck.message);
    (err as any).status = 400;
    (err as any).field = "newPassword";
    throw err;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      role: true,
      isActive: true,
      passwordHash: true,
      tokenVersion: true,
    },
  });

  if (!user || !user.isActive) {
    const err = new Error("User not found or account deactivated.");
    (err as any).status = 404;
    throw err;
  }

  if (user.passwordHash) {
    if (!input.currentPassword || typeof input.currentPassword !== "string") {
      const err = new Error("Current password is required.");
      (err as any).status = 400;
      (err as any).field = "currentPassword";
      throw err;
    }

    const currentMatches = await bcrypt.compare(input.currentPassword, user.passwordHash);
    if (!currentMatches) {
      const err = new Error("Current password is incorrect.");
      (err as any).status = 401;
      (err as any).field = "currentPassword";
      throw err;
    }

    const sameAsOld = await bcrypt.compare(input.newPassword, user.passwordHash);
    if (sameAsOld) {
      const err = new Error("New password must be different from your current password.");
      (err as any).status = 400;
      (err as any).field = "newPassword";
      throw err;
    }
  }

  const newHash = await bcrypt.hash(input.newPassword, SALT_ROUNDS);

  const updatedUser = await prisma.$transaction(async (tx) => {
    await tx.refreshToken.updateMany({
      where: { userId, isRevoked: false },
      data: { isRevoked: true },
    });

    const saved = await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash: newHash,
        tokenVersion: { increment: 1 },
      },
      select: { id: true, role: true, tokenVersion: true },
    });

    await tx.auditLog.create({
      data: {
        actorId: userId,
        action: "UPDATE",
        entityType: "USER_PASSWORD",
        entityId: userId,
        reason: "User-initiated password change",
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
    });

    return saved;
  });

  const session = await createSession(updatedUser, meta, { rememberMe: true });

  return {
    success: true,
    message: "Password updated successfully. Other active sessions have been signed out.",
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    expiresAt: session.expiresAt,
  };
}

let googleOAuthClient: OAuth2Client | null = null;

function getGoogleClient(): OAuth2Client {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    const err = new Error("Google authentication is not configured on the server. Missing GOOGLE_CLIENT_ID.");
    (err as any).status = 500;
    throw err;
  }
  if (!googleOAuthClient) {
    googleOAuthClient = new OAuth2Client(
      clientId,
      process.env.GOOGLE_CLIENT_SECRET || ""
    );
  }
  return googleOAuthClient;
}

let googleCredentialVerifierOverride: ((token: string) => Promise<any>) | null = null;

export function __setGoogleVerifierForTesting(verifier: ((token: string) => Promise<any>) | null) {
  googleCredentialVerifierOverride = verifier;
}

/**
 * Verify a Google ID token or exchange an OAuth authorization code.
 * Validates issuer, audience, signature, expiration, and extracts verified sub and email.
 */
export async function verifyGoogleCredential(credentialOrCode: string, explicitRedirectUri?: string) {
  if (googleCredentialVerifierOverride) {
    return await googleCredentialVerifierOverride(credentialOrCode);
  }

  if (!credentialOrCode || typeof credentialOrCode !== "string") {
    const err = new Error("Google credential or authorization code is required.");
    (err as any).status = 400;
    throw err;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const client = getGoogleClient();

  let idToken = credentialOrCode;

  // Check if credentialOrCode is an authorization code (OAuth 2.0 redirect flow or GIS popup code)
  // Google ID tokens are JWTs with 3 period-separated parts (header.payload.signature)
  const isJwt = credentialOrCode.split(".").length === 3;
  if (!isJwt) {
    const defaultCallbackUri =
      getCleanEnv(process.env.GOOGLE_REDIRECT_URI) ||
      `${getFrontendUrl()}/auth/google/callback`;

    // GIS popup code flows require 'postmessage', whereas standard redirect flows require callback URL
    const devFallback =
      process.env.NODE_ENV !== "production" ? ["http://localhost:3000/auth/google/callback"] : [];
    const candidateUris = explicitRedirectUri
      ? [explicitRedirectUri, "postmessage", defaultCallbackUri, ...devFallback]
      : ["postmessage", defaultCallbackUri, ...devFallback];

    const uniqueUris = Array.from(new Set(candidateUris.filter(Boolean) as string[]));
    let tokens: any = null;
    let lastError: any = null;

    for (const uri of uniqueUris) {
      try {
        const res = await client.getToken({
          code: credentialOrCode,
          redirect_uri: uri,
        });
        tokens = res.tokens;
        if (tokens?.id_token) break;
      } catch (err: any) {
        lastError = err;
        // Continue trying next candidate if it's a redirect_uri mismatch
        if (err.message && err.message.toLowerCase().includes("redirect_uri_mismatch")) {
          continue;
        }
        // If code has expired or is invalid, stop trying
        break;
      }
    }

    if (!tokens || !tokens.id_token) {
      const error = new Error(`Google authorization code exchange failed: ${lastError?.message || "Invalid code"}`);
      (error as any).status = 401;
      throw error;
    }
    idToken = tokens.id_token;
  }

  try {
    const ticket: any = await client.verifyIdToken({
      idToken,
      audience: clientId,
    } as any);

    const payload = typeof ticket.getPayload === "function" ? ticket.getPayload() : ticket?.payload;
    if (!payload || !payload.sub) {
      const err = new Error("Invalid Google identity token payload.");
      (err as any).status = 401;
      throw err;
    }

    const validIssuers = ["accounts.google.com", "https://accounts.google.com"];
    if (!payload.iss || !validIssuers.includes(payload.iss)) {
      const err = new Error("Invalid Google token issuer.");
      (err as any).status = 401;
      throw err;
    }

    if (!payload.email) {
      const err = new Error("Google account does not provide an email address.");
      (err as any).status = 400;
      throw err;
    }

    return {
      sub: payload.sub,
      email: payload.email.toLowerCase().trim(),
      emailVerified: Boolean(payload.email_verified),
      name: payload.name ? payload.name.trim() : payload.email.split("@")[0],
      picture: payload.picture || null,
      idToken,
    };
  } catch (error: any) {
    if (error.status) throw error;
    const err = new Error(`Google token verification failed: ${error.message || "Invalid credential"}`);
    (err as any).status = 401;
    throw err;
  }
}

/**
 * Main Google Authentication Service
 * Supports:
 * - Returning linked Google accounts
 * - Registration of new accounts with Google
 * - Detection of unlinked accounts with identical email (requires password to prevent takeover)
 */
export async function authenticateWithGoogle(credential: string, meta: RequestMetadata = {}, redirectUri?: string) {
  const profile = await verifyGoogleCredential(credential, redirectUri);
  const { sub, email, emailVerified, name, picture } = profile;

  // 1. Check if this Google identity is already linked
  const existingIdentity = await prisma.linkedIdentity.findUnique({
    where: {
      provider_providerSub: {
        provider: "google",
        providerSub: sub,
      },
    },
    include: {
      user: {
        include: {
          userProfile: { select: USER_PROFILE_PUBLIC_SELECT },
        },
      },
    },
  });

  if (existingIdentity) {
    const user = existingIdentity.user;

    // Check account status
    if (!user.isActive) {
      await recordAuthAuditEvent({
        actorId: user.id,
        action: AuditAction.SECURITY_EVENT,
        entityType: "AuthSession",
        entityId: user.id,
        reason: "Google sign-in blocked for deactivated account",
        newValue: { outcome: "FAILED", method: "GOOGLE" },
        meta,
      });
      const err = new Error("Your account has been deactivated or suspended. Please contact support.");
      (err as any).status = 403;
      throw err;
    }

    // Update avatar if provided
    let freshProfile = user.userProfile;
    if (picture) {
      freshProfile = await prisma.userProfile.upsert({
        where: { userId: user.id },
        create: { userId: user.id, avatarUrl: picture },
        update: { avatarUrl: picture },
        select: USER_PROFILE_PUBLIC_SELECT,
      }).catch(() => user.userProfile);
    }

    const session = await createSession(user, meta);
    await recordAuthAuditEvent({
      actorId: user.id,
      action: AuditAction.LOGIN,
      entityType: "AuthSession",
      entityId: user.id,
      reason: "Authenticated via Google OAuth",
      newValue: { outcome: "SUCCESS", method: "GOOGLE", role: user.role },
      meta,
    });
    return {
      success: true,
      isNewUser: false,
      user: serializeAuthUser({ ...user, userProfile: freshProfile }),
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      expiresAt: session.expiresAt,
    };
  }

  // 2. Check if an account with this email already exists
  const existingUser = await prisma.user.findUnique({
    where: { email },
  });

  if (existingUser) {
    // SECURITY POLICY: Do not silently link the Google identity without verification!
    // The user must prove control of the existing account by providing their password.
    const err = new Error(
      "An account with this email address already exists. To securely link your Google account and prevent unauthorized access, please enter your existing account password."
    );
    (err as any).status = 409;
    (err as any).requiresLinkVerification = true;
    (err as any).email = email;
    (err as any).googleSub = sub;
    // Return the verified Google ID token so clients that authenticated via an
    // authorization code (single-use) can still complete the link flow.
    (err as any).linkCredential = profile.idToken || null;
    throw err;
  }

  // 3. New User Registration with Google
  const newUser = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        fullName: name || email.split("@")[0],
        email,
        phone: null,
        passwordHash: null,
        role: "BUYER",
        onboardingStatus: "PENDING_ROLE",
        isVerified: emailVerified,
        isActive: true,
        tokenVersion: 1,
      },
    });

    await tx.linkedIdentity.create({
      data: {
        userId: user.id,
        provider: "google",
        providerSub: sub,
        email,
      },
    });

    if (picture) {
      await tx.userProfile.create({
        data: {
          userId: user.id,
          avatarUrl: picture,
        },
      });
    }

    return user;
  });

  // Send Welcome notification asynchronously
  NotificationService.sendWelcomeNotification({
    phone: newUser.phone || "",
    email: newUser.email,
    fullName: newUser.fullName,
  }).catch((e) => console.warn("[Welcome Notification Failed]", e));

  const session = await createSession(newUser, meta);
  await recordAuthAuditEvent({
    actorId: newUser.id,
    action: AuditAction.CREATE,
    entityType: "User",
    entityId: newUser.id,
    reason: "New account registered via Google OAuth",
    newValue: { method: "GOOGLE", role: newUser.role },
    meta,
  });
  return {
    success: true,
    isNewUser: true,
    user: serializeAuthUser({
      ...newUser,
      userProfile: picture ? { avatarUrl: picture, preferredLanguage: "en", orderSmsUpdates: true } : null,
    }),
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    expiresAt: session.expiresAt,
  };
}

/**
 * Secure Account Linking
 * Requires user to submit their existing account password alongside the Google credential.
 */
export async function linkGoogleAccount(credential: string, password: string, meta: RequestMetadata = {}, redirectUri?: string) {
  const profile = await verifyGoogleCredential(credential, redirectUri);
  const { sub, email, picture } = profile;

  if (!password || typeof password !== "string") {
    const err = new Error("Current account password is required to verify account linking.");
    (err as any).status = 400;
    (err as any).field = "password";
    throw err;
  }

  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user) {
    const err = new Error("No account found matching this email address.");
    (err as any).status = 404;
    throw err;
  }

  if (!user.isActive) {
    const err = new Error("This account is deactivated or suspended.");
    (err as any).status = 403;
    throw err;
  }

  if (user.passwordHash) {
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      const err = new Error("Incorrect account password. Account linking denied.");
      (err as any).status = 401;
      (err as any).field = "password";
      throw err;
    }
  }

  // Atomically create LinkedIdentity
  await prisma.$transaction(async (tx) => {
    const existingIdentity = await tx.linkedIdentity.findUnique({
      where: {
        provider_providerSub: {
          provider: "google",
          providerSub: sub,
        },
      },
    });

    if (existingIdentity) {
      if (existingIdentity.userId !== user.id) {
        const err = new Error("This Google identity is already linked to another AgriMarket user.");
        (err as any).status = 409;
        throw err;
      }
      return;
    }

    await tx.linkedIdentity.create({
      data: {
        userId: user.id,
        provider: "google",
        providerSub: sub,
        email,
      },
    });

    if (picture) {
      await tx.userProfile.upsert({
        where: { userId: user.id },
        create: { userId: user.id, avatarUrl: picture },
        update: { avatarUrl: picture },
      });
    }
  });

  const linkedUser = await prisma.user.findUnique({
    where: { id: user.id },
    include: { userProfile: { select: USER_PROFILE_PUBLIC_SELECT } },
  });

  const session = await createSession(user, meta);
  return {
    success: true,
    message: "Google account linked successfully.",
    user: serializeAuthUser(linkedUser || user),
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    expiresAt: session.expiresAt,
  };
}
