import { NextRequest, NextResponse } from 'next/server';
import { extractSetCookies, rewriteSetCookieForFirstParty } from '@/lib/authCookieProxy';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const DEFAULT_BACKEND_URL = 'https://agricultural-marketplace-hthx.onrender.com';

const ALLOWED_AUTH_SUBPATHS = new Set([
  'register',
  'verify-otp',
  'resend-otp',
  'login',
  'logout',
  'logout-all',
  'refresh',
  'me',
  'google',
  'google/link',
  'password',
  'forgot-password',
  'verify-reset-code',
  'reset-password',
]);

function resolveUpstreamBackendBase(reqOrigin: string): string {
  const candidates = [process.env.BACKEND_URL, process.env.NEXT_PUBLIC_API_URL];
  for (const raw of candidates) {
    const cleaned = raw ? raw.split('#')[0].trim().replace(/\/+$/, '') : '';
    if (!cleaned) continue;
    try {
      const parsed = new URL(cleaned);
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        parsed.origin !== reqOrigin
      ) {
        return cleaned;
      }
    } catch {
      // ignore invalid URL
    }
  }
  return DEFAULT_BACKEND_URL;
}

async function handleProxy(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const subpath = Array.isArray(path) ? path.join('/') : '';

  if (!ALLOWED_AUTH_SUBPATHS.has(subpath)) {
    return NextResponse.json(
      { success: false, error: { message: 'Unsupported authentication endpoint.' } },
      { status: 404 }
    );
  }

  const backendBase = resolveUpstreamBackendBase(req.nextUrl.origin);
  const targetUrl = `${backendBase}/api/auth/${subpath}${req.nextUrl.search}`;

  const forwardHeaders = new Headers();
  for (const headerName of [
    'content-type',
    'accept',
    'authorization',
    'cookie',
    'user-agent',
    'x-forwarded-for',
    'x-request-id',
  ]) {
    const val = req.headers.get(headerName);
    if (val) forwardHeaders.set(headerName, val);
  }
  forwardHeaders.set('x-forwarded-host', req.headers.get('host') || '');

  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const bodyBuffer = hasBody ? await req.arrayBuffer() : undefined;

  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(targetUrl, {
      method: req.method,
      headers: forwardHeaders,
      ...(bodyBuffer && bodyBuffer.byteLength > 0 ? { body: bodyBuffer } : {}),
      redirect: 'manual',
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'AUTH_UPSTREAM_UNAVAILABLE',
          message: 'Unable to reach AgriMarket authentication service. Please try again in a moment.',
        },
      },
      { status: 502 }
    );
  }

  const resBody = await upstreamRes.arrayBuffer();
  const outHeaders = new Headers();

  const contentType = upstreamRes.headers.get('content-type');
  if (contentType) outHeaders.set('content-type', contentType);
  outHeaders.set('cache-control', 'no-store');

  const isHttps =
    req.nextUrl.protocol === 'https:' ||
    String(req.headers.get('x-forwarded-proto') || '').includes('https');

  for (const cookieStr of extractSetCookies(upstreamRes.headers)) {
    outHeaders.append('set-cookie', rewriteSetCookieForFirstParty(cookieStr, isHttps));
  }

  return new NextResponse(resBody.byteLength > 0 ? resBody : null, {
    status: upstreamRes.status,
    headers: outHeaders,
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(req, context);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(req, context);
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(req, context);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(req, context);
}
