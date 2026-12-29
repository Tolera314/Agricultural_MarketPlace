import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Routes that strictly require authentication
 */
const PROTECTED_PREFIXES = ['/dashboard', '/onboarding'];

/**
 * Validate redirect paths to eliminate Open Redirect vulnerabilities
 */
function getSafeRedirectUrl(pathname: string, search: string): string {
  // Must start with a single slash, not double slash or backslash
  if (pathname.startsWith('/') && !pathname.startsWith('//') && !pathname.startsWith('/\\')) {
    return pathname + (search || '');
  }
  return '/dashboard';
}

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // 1. Skip static assets, internal Next.js routes, and webmanifest/service workers
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname.startsWith('/icons') ||
    pathname.startsWith('/images') ||
    pathname.startsWith('/fonts') ||
    pathname.startsWith('/workers') ||
    pathname === '/favicon.ico' ||
    pathname === '/icon.svg' ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/sw.js'
  ) {
    return NextResponse.next();
  }

  // 2. Check for authentication tokens / session flags in cookies
  const strictCookieOnly = process.env.COOKIE_ONLY_WEB_AUTH === 'true';
  const hasRefreshCookie = Boolean(request.cookies.get('agrimarket_refresh')?.value);
  const hasAccessCookie = Boolean(request.cookies.get('accessToken')?.value);
  const hasClientSession = !strictCookieOnly && Boolean(request.cookies.get('agrimarket_session')?.value);

  const isAuthenticated = hasRefreshCookie || hasAccessCookie || hasClientSession;

  // 3. Route Protection: Block unauthenticated users from protected dashboard & onboarding pages
  const isProtected = PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  if (isProtected && !isAuthenticated) {
    const safeTarget = getSafeRedirectUrl(pathname, search);
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirect', safeTarget);

    const response = NextResponse.redirect(loginUrl);
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    response.headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    return response;
  }

  // 4. Reverse Protection: Redirect authenticated users away from login/signup to their dashboard
  // Skip when returning from a failed/expired session (?session=expired or ?redirect=...) to avoid bounce loops.
  const isAuthPage = pathname === '/login' || pathname === '/signup';
  if (isAuthPage && isAuthenticated) {
    const sessionExpired = request.nextUrl.searchParams.get('session') === 'expired';
    const requestedRedirect = request.nextUrl.searchParams.get('redirect');
    if (!sessionExpired && !requestedRedirect) {
      const redirectResponse = NextResponse.redirect(new URL('/dashboard', request.url));
      redirectResponse.headers.set('X-Frame-Options', 'DENY');
      redirectResponse.headers.set('X-Content-Type-Options', 'nosniff');
      redirectResponse.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
      redirectResponse.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
      redirectResponse.headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
      return redirectResponse;
    }
  }

  // 5. Append standard security headers
  const response = NextResponse.next();
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except static/internal Next.js and media paths:
     * - _next/ (static chunks, css, image optimizer, hmr)
     * - api/ (rewritten API proxy)
     * - icons/, images/, fonts/, favicon.ico, icon.svg, manifest.webmanifest, sw.js
     */
    '/((?!_next/|api/|icons/|images/|fonts/|workers/|favicon\\.ico|icon\\.svg|manifest\\.webmanifest|sw\\.js).*)',
  ],
};

