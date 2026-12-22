'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Lock, Eye, EyeOff, ArrowRight, AlertCircle, User } from 'lucide-react';
import { loginWithCredentials, getDashboardRouteForUser, sanitizeRedirectPath } from '@/lib/auth';
import { useAuth } from '@/context/AuthContext';
import { AuthSplitLayout } from '@/components/auth/AuthSplitLayout';
import { GoogleAuthButton } from '@/components/auth/GoogleAuthButton';
import { AuthRedirectSkeleton } from '@/components/ui/Skeleton';

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user: activeUser, isAuthenticated, isLoading: authLoading } = useAuth();
  const rawRedirect = searchParams.get('redirect');
  const sessionParam = searchParams.get('session');

  // Validate internal destination (reject external or protocol-relative URLs)
  const safeRedirect = sanitizeRedirectPath(rawRedirect);

  const [formData, setFormData] = useState({
    identifier: '',
    password: '',
    rememberMe: false,
  });

  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [redirectTarget, setRedirectTarget] = useState<string | null>(null);

  const autoRedirectTarget =
    !authLoading && isAuthenticated && activeUser && sessionParam !== 'expired'
      ? getDashboardRouteForUser(activeUser, safeRedirect)
      : null;

  // If user is already verified as authenticated on the client, forward directly to their dashboard
  useEffect(() => {
    if (redirectTarget || !autoRedirectTarget) return;
    setRedirectTarget(autoRedirectTarget);
    router.replace(autoRedirectTarget);
  }, [redirectTarget, autoRedirectTarget, router]);

  const [errors, setErrors] = useState<{
    identifier?: string;
    password?: string;
    general?: string;
  }>({});

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
    if (errors[name as keyof typeof errors]) {
      setErrors((prev) => ({ ...prev, [name]: undefined, general: undefined }));
    }
  };

  const validateForm = () => {
    const newErrors: typeof errors = {};

    if (!formData.identifier.trim()) {
      newErrors.identifier = 'Please enter your phone number or email address.';
    } else {
      const trimmed = formData.identifier.trim();
      const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
      const cleanPhone = trimmed.replace(/[\s\-().]/g, '');
      const ethioPhoneRegex = /^(\+251|251|0)?[97]\d{8}$/;
      if (!isEmail && !ethioPhoneRegex.test(cleanPhone)) {
        newErrors.identifier = 'Enter a valid Ethiopian phone number (e.g. 0911 234 567) or email address.';
      }
    }

    if (!formData.password) {
      newErrors.password = 'Please enter your account password.';
    } else if (formData.password.length < 8) {
      newErrors.password = 'Password must be at least 8 characters long.';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setIsLoading(true);
    setErrors({});

    const result = await loginWithCredentials(
      formData.identifier.trim(),
      formData.password,
      formData.rememberMe
    );

    if (!result.success || !result.user) {
      setIsLoading(false);
      if (result.field) {
        setErrors({ [result.field]: result.error });
      } else {
        setErrors({
          general:
            result.error ||
            'The phone number, email, or password you entered is incorrect. Please try again.',
        });
      }
      return;
    }

    const destination = getDashboardRouteForUser(result.user, safeRedirect);
    setRedirectTarget(destination);
    setIsLoading(false);
    router.replace(destination);
  };

  const effectiveRedirect = redirectTarget || autoRedirectTarget;
  if (effectiveRedirect) {
    return <AuthRedirectSkeleton destination={effectiveRedirect} />;
  }

  return (
    <AuthSplitLayout
      imageSide="left"
      headlineTop="Welcome back to"
      headlineBottomPrefix="your "
      headlineHighlight="marketplace."
      tagline="Fresh produce. Trusted farmers. Smarter delivery."
    >
      <div className="mb-7">
        <h1 className="text-[32px] font-extrabold text-[#0B3B24] dark:text-[#EEFAF3] tracking-tight leading-tight">
          Sign in
        </h1>
        <p className="mt-1.5 text-sm text-[#587264] dark:text-[#90B8A3] font-medium">
          Access your account to continue.
        </p>
      </div>

      {sessionParam === 'expired' && !errors.general && (
        <div className="mb-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Your previous session has ended or expired. Please sign in to continue.</span>
        </div>
      )}

      {errors.general && (
        <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errors.general}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {/* Phone number or email */}
        <div>
          <label
            htmlFor="identifier"
            className="block text-xs font-bold text-[#143B27] dark:text-[#D5EADF] mb-1.5"
          >
            Phone number or email
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#789184] dark:text-[#5B806E]">
              <User className="w-4 h-4" />
            </div>
            <input
              id="identifier"
              name="identifier"
              type="text"
              autoComplete="username"
              value={formData.identifier}
              onChange={handleChange}
              placeholder="Enter phone number or email"
              className={`w-full pl-10 pr-4 py-3 text-sm rounded-xl bg-white dark:bg-[#102219] border ${
                errors.identifier
                  ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
                  : 'border-[#DCE5DF] dark:border-[#224A37] focus:border-[#0B5D38] focus:ring-[#0B5D38]/15'
              } text-[#113123] dark:text-white placeholder-[#8BA094] dark:placeholder-[#4E7361] focus:outline-none focus:ring-3 transition-colors`}
            />
          </div>
          {errors.identifier && (
            <p className="mt-1 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1">
              <AlertCircle className="w-3 h-3 shrink-0" />
              {errors.identifier}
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
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={formData.password}
              onChange={handleChange}
              placeholder="Enter your password"
              className={`w-full pl-10 pr-11 py-3 text-sm rounded-xl bg-white dark:bg-[#102219] border ${
                errors.password
                  ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
                  : 'border-[#DCE5DF] dark:border-[#224A37] focus:border-[#0B5D38] focus:ring-[#0B5D38]/15'
              } text-[#113123] dark:text-white placeholder-[#8BA094] dark:placeholder-[#4E7361] focus:outline-none focus:ring-3 transition-colors`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#789184] dark:text-[#648F7A] hover:text-[#0B5D38] dark:hover:text-[#34D399] transition-colors focus:outline-none cursor-pointer"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {errors.password && (
            <p className="mt-1 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1">
              <AlertCircle className="w-3 h-3 shrink-0" />
              {errors.password}
            </p>
          )}
        </div>

        {/* Remember Me + Forgot Password */}
        <div className="flex items-center justify-between pt-0.5">
          <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-[#344E40] dark:text-[#97C2AC]">
            <input
              type="checkbox"
              name="rememberMe"
              checked={formData.rememberMe}
              onChange={handleChange}
              className="w-4 h-4 rounded text-[#0B5D38] border-[#C7D5CD] dark:border-[#224A37] focus:ring-[#0B5D38] dark:bg-[#102219] cursor-pointer"
            />
            <span>Remember me</span>
          </label>
          <Link
            href="/forgot-password"
            className="text-xs font-semibold text-[#126941] dark:text-[#34D399] hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        {/* Primary Sign in Button */}
        <button
          type="submit"
          disabled={isLoading}
          id="signin-btn"
          className="w-full py-3 px-6 rounded-xl bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] disabled:opacity-70 disabled:cursor-not-allowed transition-all cursor-pointer"
        >
          {isLoading ? (
            <>
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              <span>Signing in...</span>
            </>
          ) : (
            <>
              <span>Sign in</span>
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

        {/* Google Button */}
        <GoogleAuthButton
          mode="signin"
          onSuccess={(user) => {
            const destination = getDashboardRouteForUser(user, safeRedirect);
            setRedirectTarget(destination);
            router.replace(destination);
          }}
        />

        {/* Footer Link */}
        <div className="pt-3 text-center text-xs sm:text-[13px] text-[#52695C] dark:text-[#8BB39D]">
          New to AgriMarket?{' '}
          <Link
            href={safeRedirect ? `/signup?redirect=${encodeURIComponent(safeRedirect)}` : '/signup'}
            className="font-bold text-[#0B5D38] dark:text-[#34D399] hover:underline"
          >
            Create an account
          </Link>
        </div>
      </form>
    </AuthSplitLayout>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-white dark:bg-[#08150F] flex items-center justify-center">
          <div className="w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
