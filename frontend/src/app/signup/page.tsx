"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  User,
  Phone,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import { RoleSelectionModal } from "@/components/onboarding/RoleSelectionModal";
import { AuthSplitLayout } from "@/components/auth/AuthSplitLayout";
import {
  getDashboardRouteForUser,
  refreshSession,
  setAccessToken,
  setCurrentUser,
  validatePasswordStrength,
} from "@/lib/auth";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";
import { resolveAuthUrl } from "@/lib/apiConfig";
import {
  safeParseApiResponse,
  getHumanReadableErrorMessage,
} from "@/lib/errorHandler";
import { useT } from "@/context/LanguageContext";
import { LEGAL_DOC_VERSION, LEGAL_EFFECTIVE_DATE } from "@/lib/legal/common";
import { AuthRedirectSkeleton } from "@/components/ui/Skeleton";

function SignupFormContent() {
  const router = useRouter();
  const t = useT();
  const searchParams = useSearchParams();
  const rawRedirect = searchParams.get("redirect");

  // Validate internal destination
  const safeRedirect =
    rawRedirect && rawRedirect.startsWith("/") && !rawRedirect.startsWith("//")
      ? rawRedirect
      : null;

  // Form State
  const [formData, setFormData] = useState({
    fullName: "",
    phone: "",
    email: "",
    password: "",
    agreedToTerms: false,
  });

  const [showRoleModal, setShowRoleModal] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [redirectTarget, setRedirectTarget] = useState<string | null>(null);

  // OTP Verification state
  const [verificationState, setVerificationState] = useState<{
    required: boolean;
    channel: "email" | "sms";
    channels?: ("email" | "sms")[];
    recipient: string;
    emailRecipient?: string | null;
    identifier: string;
  } | null>(null);
  const [otpDigits, setOtpDigits] = useState<string[]>([
    "",
    "",
    "",
    "",
    "",
    "",
  ]);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendNotice, setResendNotice] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const otpInputRefs = React.useRef<(HTMLInputElement | null)[]>([]);

  // Cooldown countdown timer
  React.useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // Focus first input when entering verification mode
  React.useEffect(() => {
    if (verificationState?.required && otpInputRefs.current[0]) {
      setTimeout(() => otpInputRefs.current[0]?.focus(), 150);
    }
  }, [verificationState?.required]);

  const [errors, setErrors] = useState<{
    fullName?: string;
    phone?: string;
    email?: string;
    password?: string;
    terms?: string;
    general?: string;
  }>({});

  // Password strength calculation
  const getPasswordStrength = (pwd: string) => {
    if (!pwd) return { score: 0, label: "", color: "bg-transparent" };
    let score = 0;
    if (pwd.length >= 8) score += 1;
    if (/[A-Z]/.test(pwd)) score += 1;
    if (/[0-9]/.test(pwd)) score += 1;
    if (/[^A-Za-z0-9]/.test(pwd)) score += 1;

    switch (score) {
      case 1:
        return { score: 25, label: "Weak", color: "bg-rose-500" };
      case 2:
        return { score: 50, label: "Fair", color: "bg-amber-500" };
      case 3:
        return { score: 75, label: "Good", color: "bg-emerald-500" };
      case 4:
        return { score: 100, label: "Strong", color: "bg-emerald-600" };
      default:
        return { score: 0, label: "", color: "bg-transparent" };
    }
  };

  const strength = getPasswordStrength(formData.password);

  // Field change handler
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));

    if (errors[name as keyof typeof errors]) {
      setErrors((prev) => ({ ...prev, [name]: undefined, general: undefined }));
    }
  };

  // Validation
  const validateForm = () => {
    const newErrors: typeof errors = {};

    if (!formData.fullName.trim()) {
      newErrors.fullName = "Please enter your full legal name.";
    } else if (formData.fullName.trim().length < 2) {
      newErrors.fullName = "Full name must contain at least 2 characters.";
    }

    const cleanPhone = formData.phone.replace(/[\s\-().]/g, "");
    const ethioPhoneRegex = /^(\+251|251|0)?[97]\d{8}$/;
    if (!cleanPhone) {
      newErrors.phone = "Please enter your mobile phone number.";
    } else if (!ethioPhoneRegex.test(cleanPhone)) {
      newErrors.phone =
        "Please enter a valid Ethiopian phone number (e.g. 0911 234 567).";
    }

    if (formData.email.trim()) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(formData.email.trim())) {
        newErrors.email =
          "Enter a valid email address, such as name@example.com.";
      }
    }

    const passCheck = validatePasswordStrength(formData.password);
    if (!formData.password) {
      newErrors.password = "Please choose a secure account password.";
    } else if (!passCheck.valid) {
      newErrors.password =
        "Your password must contain at least 8 characters, including 1 uppercase letter, 1 digit, and 1 symbol.";
    }

    if (!formData.agreedToTerms) {
      newErrors.terms = t("legal.errTermsAccept");
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setIsLoading(true);
    setErrors({});

    try {
      const res = await fetch(resolveAuthUrl("/api/auth/register"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          fullName: formData.fullName.trim(),
          phone: formData.phone.trim(),
          email: formData.email.trim() || undefined,
          password: formData.password,
        }),
      });

      const parsed = await safeParseApiResponse<any>(res);

      if (!parsed.ok) {
        const errorInfo = parsed.error;
        if (errorInfo?.field) {
          setErrors({ [errorInfo.field]: errorInfo.message });
        } else {
          setErrors({
            general:
              errorInfo?.message ||
              "Registration could not be completed. Please check your entries and try again.",
          });
        }
        setIsLoading(false);
        return;
      }

      const data = parsed.data;
      const payload = data?.data !== undefined ? data.data : data;

      setIsLoading(false);

      // Handle verification flow (OTP Verification UI activation)
      if (payload?.requiresVerification) {
        const resolvedChannel =
          String(
            payload.verificationChannel ||
              (formData.phone.trim() ? "sms" : "email"),
          ).toLowerCase() === "email"
            ? "email"
            : "sms";
        const resolvedChannels: ("email" | "sms")[] = Array.isArray(
          payload.verificationChannels,
        )
          ? payload.verificationChannels
              .map((ch: unknown) =>
                String(ch).toLowerCase() === "email"
                  ? ("email" as const)
                  : ("sms" as const),
              )
              .filter(
                (v: "email" | "sms", i: number, a: ("email" | "sms")[]) =>
                  a.indexOf(v) === i,
              )
          : [resolvedChannel];
        setVerificationState({
          required: true,
          channel: resolvedChannel,
          channels: resolvedChannels,
          recipient:
            payload.recipient || formData.phone.trim() || formData.email.trim(),
          emailRecipient: formData.email.trim() || null,
          identifier: payload.user?.phone || formData.phone.trim(),
        });
        if (payload.otpDelivered === false) {
          setOtpError(
            "We could not deliver your verification code automatically. Please verify your contact details or click Resend Code.",
          );
        }
        setResendCooldown(30); // 30s initial resend cooldown
        return;
      }

      // If already verified or no verification required
      if (payload?.user) {
        setCurrentUser(payload.user, { rememberMe: true, silent: true });
      }
      if (payload?.accessToken || payload?.token) {
        setAccessToken(payload.accessToken || payload.token, 15 * 60, {
          rememberMe: true,
        });
      }

      const nextUrl = payload?.user
        ? getDashboardRouteForUser(payload.user, safeRedirect)
        : safeRedirect
          ? `/onboarding/select-role?redirect=${encodeURIComponent(safeRedirect)}`
          : "/onboarding/select-role";
      setRedirectTarget(nextUrl);
      router.replace(nextUrl);
    } catch (err: any) {
      setIsLoading(false);
      setErrors({
        general:
          "Could not connect to the server. Please check your internet connection and try again.",
      });
    }
  };

  // Handle OTP digit changes
  const handleDigitChange = (index: number, val: string) => {
    if (!/^\d*$/.test(val)) return;
    const newDigits = [...otpDigits];
    newDigits[index] = val.slice(-1);
    setOtpDigits(newDigits);
    setOtpError(null);

    // Auto-advance
    if (val && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }

    // Auto-verify if all 6 digits entered
    if (val && index === 5) {
      const fullCode = newDigits.join("");
      if (fullCode.length === 6) {
        handleVerifyCode(fullCode);
      }
    }
  };

  // Handle Backspace navigation
  const handleDigitKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (e.key === "Backspace" && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  // Handle Paste
  const handleDigitPaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pasted = e.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, 6);
    if (!pasted) return;

    const newDigits = [...otpDigits];
    for (let i = 0; i < 6; i++) {
      newDigits[i] = pasted[i] || "";
    }
    setOtpDigits(newDigits);
    setOtpError(null);

    if (pasted.length === 6) {
      handleVerifyCode(pasted);
    } else {
      otpInputRefs.current[Math.min(pasted.length, 5)]?.focus();
    }
  };

  // Execute OTP verification
  const handleVerifyCode = async (codeToVerify?: string) => {
    const code = codeToVerify || otpDigits.join("");
    if (code.length !== 6) {
      setOtpError("Please enter all 6 digits of the verification code.");
      return;
    }

    if (!verificationState?.identifier) return;

    setIsVerifying(true);
    setOtpError(null);

    try {
      const res = await fetch(resolveAuthUrl("/api/auth/verify-otp"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          identifier: verificationState.identifier,
          otpCode: code,
        }),
      });

      const parsed = await safeParseApiResponse<any>(res);

      if (!parsed.ok) {
        setOtpError(
          parsed.error?.message ||
            "Invalid or expired verification code. Please check your entries.",
        );
        setIsVerifying(false);
        return;
      }

      const data = parsed.data;
      const payload = data?.data !== undefined ? data.data : data;

      // Store in memory & ensure first-party session state
      if (payload?.user) {
        setCurrentUser(payload.user, { rememberMe: true, silent: true });
      }
      if (payload?.accessToken || payload?.token) {
        setAccessToken(payload.accessToken || payload.token, 15 * 60, {
          rememberMe: true,
        });
      } else {
        await refreshSession();
      }

      const nextUrl = payload?.user
        ? getDashboardRouteForUser(payload.user, safeRedirect)
        : safeRedirect
          ? `/onboarding/select-role?redirect=${encodeURIComponent(safeRedirect)}`
          : "/onboarding/select-role";

      setIsVerifying(false);
      setRedirectTarget(nextUrl);
      router.replace(nextUrl);
    } catch (err) {
      setIsVerifying(false);
      setOtpError("Connection error while verifying code. Please try again.");
    }
  };

  // Resend OTP code
  const handleResend = async () => {
    if (resendCooldown > 0 || isResending || !verificationState?.identifier)
      return;

    setIsResending(true);
    setResendNotice(null);
    setOtpError(null);

    try {
      const res = await fetch(resolveAuthUrl("/api/auth/resend-otp"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: verificationState.identifier,
        }),
      });

      const parsed = await safeParseApiResponse<any>(res);

      if (!parsed.ok) {
        setOtpError(
          parsed.error?.message ||
            "Unable to resend verification code right now. Please wait a moment.",
        );
        setIsResending(false);
        return;
      }

      const hasDualChannels =
        (verificationState.channels?.includes("sms") &&
          verificationState.channels?.includes("email")) ||
        Boolean(verificationState.emailRecipient && verificationState.identifier);
      setResendNotice(
        hasDualChannels
          ? "A new 6-digit code has been sent via SMS and email!"
          : `A new 6-digit code has been sent via ${
              verificationState.channel === "email" ? "email" : "SMS"
            }!`,
      );
      setResendCooldown(45);
      setOtpDigits(["", "", "", "", "", ""]);
      otpInputRefs.current[0]?.focus();
    } catch (err) {
      setOtpError("Connection error while resending code. Please try again.");
    } finally {
      setIsResending(false);
    }
  };

  if (redirectTarget) {
    return <AuthRedirectSkeleton destination={redirectTarget} />;
  }

  return (
    <AuthSplitLayout
      imageSide="right"
      headlineTop="Join your trusted"
      headlineBottomPrefix="farm "
      headlineHighlight="marketplace."
      tagline="Fresh produce. Trusted farmers. Smarter delivery."
    >
      {verificationState?.required ? (
        /* 2. 6-Digit OTP Verification View */
        <div className="py-1 space-y-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EAF5EE] dark:bg-[#143224] border border-[#B8D8C5] dark:border-[#204735] text-[#0B5D38] dark:text-[#34D399] text-xs font-bold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Step 2 of 2: Identity Verification</span>
            </div>

            <h1 className="text-[28px] font-extrabold text-[#0B3B24] dark:text-[#EEFAF3] tracking-tight leading-snug">
              Enter verification code
            </h1>

            <p className="text-sm text-[#587264] dark:text-[#90B8A3] font-medium leading-relaxed">
              {verificationState.channels?.includes("sms") &&
              verificationState.channels?.includes("email")
                ? "We sent a 6-digit security code via Ethio Telecom SMS and email to:"
                : verificationState.channel === "email"
                  ? "We sent a 6-digit security code via transactional email to:"
                  : "We sent an automated 6-digit code via Ethio Telecom SMS to:"}
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#EAF5EE] dark:bg-[#122A1E] border border-[#C6DFD0] dark:border-[#1E4331] text-xs font-mono font-bold text-[#0B5D38] dark:text-[#34D399]">
                {verificationState.channel === "email" ? (
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{verificationState.recipient}</span>
              </div>
              {verificationState.channels?.includes("email") &&
                verificationState.emailRecipient &&
                verificationState.emailRecipient !==
                  verificationState.recipient && (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#EAF5EE] dark:bg-[#122A1E] border border-[#C6DFD0] dark:border-[#1E4331] text-xs font-mono font-bold text-[#0B5D38] dark:text-[#34D399]">
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    <span>{verificationState.emailRecipient}</span>
                  </div>
                )}
            </div>
          </div>

          {otpError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{otpError}</span>
            </div>
          )}

          {resendNotice && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 flex items-start gap-2 text-xs text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{resendNotice}</span>
            </div>
          )}

          <div className="py-2">
            <label className="block text-xs font-bold text-[#143B27] dark:text-[#D5EADF] mb-2 text-center">
              6-Digit Security Code
            </label>
            <div
              className="grid grid-cols-6 gap-2 sm:gap-2.5 max-w-sm mx-auto"
              onPaste={handleDigitPaste}
            >
              {otpDigits.map((digit, index) => (
                <input
                  key={index}
                  ref={(el) => {
                    otpInputRefs.current[index] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleDigitChange(index, e.target.value)}
                  onKeyDown={(e) => handleDigitKeyDown(index, e)}
                  className="w-full h-12 sm:h-14 text-center text-xl sm:text-2xl font-black rounded-xl bg-white dark:bg-[#102219] border border-[#DCE5DF] dark:border-[#224A37] focus:border-[#0B5D38] dark:focus:border-[#34D399] focus:ring-3 focus:ring-[#0B5D38]/15 text-[#093522] dark:text-white outline-none transition-all"
                  autoComplete={index === 0 ? "one-time-code" : "off"}
                />
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleVerifyCode()}
            disabled={isVerifying || otpDigits.join("").length !== 6}
            className="w-full py-3 px-6 rounded-xl bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            {isVerifying ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Verifying Code...</span>
              </>
            ) : (
              <>
                <span>Verify & Proceed</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <div className="pt-2 space-y-3 text-center">
            <div className="text-xs text-[#587264] dark:text-[#8BB39D]">
              {resendCooldown > 0 ? (
                <span>
                  Resend code in{" "}
                  <strong className="text-[#0B5D38] dark:text-[#34D399]">
                    {resendCooldown}s
                  </strong>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={isResending}
                  className="font-bold text-[#0B5D38] dark:text-[#34D399] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isResending ? "animate-spin" : ""}`}
                  />
                  <span>Didn&apos;t receive code? Resend Code</span>
                </button>
              )}
            </div>

            <div>
              <button
                type="button"
                onClick={() => {
                  setVerificationState(null);
                  setOtpError(null);
                }}
                className="text-xs text-[#587264] dark:text-[#8BB39D] hover:text-[#0B5D38] dark:hover:text-[#34D399] hover:underline transition-colors cursor-pointer"
              >
                ← Change phone number or email
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="mb-6">
            <h1 className="text-[32px] font-extrabold text-[#0B3B24] dark:text-[#EEFAF3] tracking-tight leading-tight">
              Create account
            </h1>
            <p className="mt-1.5 text-sm text-[#587264] dark:text-[#90B8A3] font-medium">
              Enter your details to get started.
            </p>
          </div>

          {errors.general && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errors.general}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            {/* Full Name */}
            <div>
              <label
                htmlFor="fullName"
                className="block text-xs font-bold text-[#143B27] dark:text-[#D5EADF] mb-1.5"
              >
                Full name
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#789184] dark:text-[#5B806E]">
                  <User className="w-4 h-4" />
                </div>
                <input
                  id="fullName"
                  name="fullName"
                  type="text"
                  autoComplete="name"
                  value={formData.fullName}
                  onChange={handleChange}
                  placeholder="Enter your full name"
                  className={`w-full pl-10 pr-4 py-2.5 text-sm rounded-xl bg-white dark:bg-[#102219] border ${
                    errors.fullName
                      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-200"
                      : "border-[#DCE5DF] dark:border-[#224A37] focus:border-[#0B5D38] focus:ring-[#0B5D38]/15"
                  } text-[#113123] dark:text-white placeholder-[#8BA094] dark:placeholder-[#4E7361] focus:outline-none focus:ring-3 transition-colors`}
                />
              </div>
              {errors.fullName && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {errors.fullName}
                </p>
              )}
            </div>

            {/* Phone Number */}
            <div>
              <label
                htmlFor="phone"
                className="block text-xs font-bold text-[#143B27] dark:text-[#D5EADF] mb-1.5"
              >
                Phone number
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#789184] dark:text-[#5B806E]">
                  <Phone className="w-4 h-4" />
                </div>
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  value={formData.phone}
                  onChange={handleChange}
                  placeholder="+251 9XX XXX XXX"
                  className={`w-full pl-10 pr-4 py-2.5 text-sm rounded-xl bg-white dark:bg-[#102219] border ${
                    errors.phone
                      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-200"
                      : "border-[#DCE5DF] dark:border-[#224A37] focus:border-[#0B5D38] focus:ring-[#0B5D38]/15"
                  } text-[#113123] dark:text-white placeholder-[#8BA094] dark:placeholder-[#4E7361] focus:outline-none focus:ring-3 transition-colors`}
                />
              </div>
              {errors.phone ? (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {errors.phone}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-[#789184] dark:text-[#648F7A]">
                  Supports Ethio Telecom (+251 9...) & Safaricom (+251 7...)
                </p>
              )}
            </div>

            {/* Email (Optional) */}
            <div>
              <label
                htmlFor="email"
                className="block text-xs font-bold text-[#143B27] dark:text-[#D5EADF] mb-1.5"
              >
                Email{" "}
                <span className="text-[#88A395] font-normal">(Optional)</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#789184] dark:text-[#5B806E]">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="name@example.com"
                  className={`w-full pl-10 pr-4 py-2.5 text-sm rounded-xl bg-white dark:bg-[#102219] border ${
                    errors.email
                      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-200"
                      : "border-[#DCE5DF] dark:border-[#224A37] focus:border-[#0B5D38] focus:ring-[#0B5D38]/15"
                  } text-[#113123] dark:text-white placeholder-[#8BA094] dark:placeholder-[#4E7361] focus:outline-none focus:ring-3 transition-colors`}
                />
              </div>
              {errors.email && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {errors.email}
                </p>
              )}
            </div>

            {/* Password */}
            <div>
              <label
                htmlFor="password"
                className="block text-xs font-bold text-[#143B27] dark:text-[#D5EADF] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#789184] dark:text-[#5B806E]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Create a strong password"
                  className={`w-full pl-10 pr-11 py-2.5 text-sm rounded-xl bg-white dark:bg-[#102219] border ${
                    errors.password
                      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-200"
                      : "border-[#DCE5DF] dark:border-[#224A37] focus:border-[#0B5D38] focus:ring-[#0B5D38]/15"
                  } text-[#113123] dark:text-white placeholder-[#8BA094] dark:placeholder-[#4E7361] focus:outline-none focus:ring-3 transition-colors`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#789184] dark:text-[#648F7A] hover:text-[#0B5D38] dark:hover:text-[#34D399] transition-colors focus:outline-none cursor-pointer"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>

              {formData.password && (
                <div className="mt-1.5 space-y-1">
                  <div className="h-1.5 w-full bg-[#E5ECE7] dark:bg-[#1C362A] rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${strength.color}`}
                      style={{ width: `${strength.score}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-[#6A8B7B] dark:text-[#88B8A0]">
                    <span>Min. 8 characters</span>
                    <span className="font-semibold">{strength.label}</span>
                  </div>
                </div>
              )}

              {errors.password && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {errors.password}
                </p>
              )}
            </div>

            {/* Terms and Conditions */}
            <div className="pt-0.5">
              <label className="flex items-start gap-2 cursor-pointer text-xs text-[#344E40] dark:text-[#97C2AC]">
                <input
                  type="checkbox"
                  name="agreedToTerms"
                  checked={formData.agreedToTerms}
                  onChange={handleChange}
                  className="mt-0.5 w-4 h-4 rounded text-[#0B5D38] border-[#C7D5CD] dark:border-[#224A37] focus:ring-[#0B5D38] dark:bg-[#102219] cursor-pointer"
                />
                <span className="leading-snug">
                  {t("legal.consentPrefix")}{" "}
                  <Link
                    href="/terms"
                    target="_blank"
                    className="text-[#0B5D38] dark:text-[#34D399] font-bold hover:underline"
                  >
                    {t("footer.termsOfService")}
                  </Link>{" "}
                  {t("legal.and")}{" "}
                  <Link
                    href="/privacy"
                    target="_blank"
                    className="text-[#0B5D38] dark:text-[#34D399] font-bold hover:underline"
                  >
                    {t("footer.privacyPolicy")}
                  </Link>
                  <span className="block mt-1 text-[11px] text-[#52695C] dark:text-[#8BB39D]">
                    {t("legal.consentVersion", {
                      version: LEGAL_DOC_VERSION,
                      date: LEGAL_EFFECTIVE_DATE,
                    })}
                  </span>
                </span>
              </label>
              {errors.terms && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {errors.terms}
                </p>
              )}
            </div>

            {/* Primary Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 px-6 rounded-xl bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] disabled:opacity-70 disabled:cursor-not-allowed transition-all cursor-pointer"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Creating account...</span>
                </>
              ) : (
                <>
                  <span>Create account</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            {/* Divider */}
            <div className="relative py-2 flex items-center justify-center">
              <div className="border-t border-[#E6EDE9] dark:border-[#1E4130] w-full" />
              <span className="bg-white dark:bg-[#08150F] px-3 text-xs text-[#6F8277] dark:text-[#6E9581] font-medium relative">
                or continue with
              </span>
            </div>

            {/* Google Continue */}
            <GoogleAuthButton
              mode="signup"
              onSuccess={(user) => {
                const destination = getDashboardRouteForUser(
                  user,
                  safeRedirect,
                );
                setRedirectTarget(destination);
                router.replace(destination);
              }}
            />

            {/* Footer Switch Link */}
            <div className="pt-2 text-center text-xs sm:text-[13px] text-[#52695C] dark:text-[#8BB39D]">
              Already have an account?{" "}
              <Link
                href={
                  safeRedirect
                    ? `/login?redirect=${encodeURIComponent(safeRedirect)}`
                    : "/login"
                }
                className="font-bold text-[#0B5D38] dark:text-[#34D399] hover:underline"
              >
                Sign in
              </Link>
            </div>
          </form>
        </>
      )}

      {/* Role Selection Modal displayed post-signup */}
      <RoleSelectionModal
        isOpen={showRoleModal}
        onSuccess={() => setShowRoleModal(false)}
      />
    </AuthSplitLayout>
  );
}

export default function SignupPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FDF8F0] dark:bg-[#111A15] flex items-center justify-center">
          <div className="w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <SignupFormContent />
    </Suspense>
  );
}
