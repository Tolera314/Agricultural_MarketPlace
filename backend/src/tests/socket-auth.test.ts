/**
 * Socket.IO Authentication Transport Test Suite
 * Verifies that JWTs are accepted via handshake `auth` payload, Authorization
 * header, and cookies — while query-string tokens are rejected to prevent
 * credential leakage through access logs and proxies.
 */

import { io, type Socket, type ManagerOptions, type SocketOptions } from 'socket.io-client';
import http from 'http';
import jwt from 'jsonwebtoken';
import app from '../app.js';
import prisma from '../config/prisma.js';
import { initSocketServer, shutdownSocketServer } from '../socket.js';

const JWT_SECRET = process.env.JWT_SECRET || 'changeme_dev_secret';

let passed = 0;
let failed = 0;

function assert(condition: boolean, desc: string) {
  if (condition) {
    console.log(`  ✅ PASS: ${desc}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${desc}`);
    failed++;
  }
}

function connectWith(
  url: string,
  options: { auth?: any; extraHeaders?: Record<string, string>; query?: Record<string, string> }
): Promise<{ connected: boolean; error?: string }> {
  return new Promise((resolve) => {
    const socketOptions: Partial<ManagerOptions & SocketOptions> = {
      transports: ['websocket'],
      reconnection: false,
      timeout: 8000,
    };
    if (options.auth !== undefined) socketOptions.auth = options.auth;
    if (options.extraHeaders !== undefined) socketOptions.extraHeaders = options.extraHeaders;
    if (options.query !== undefined) socketOptions.query = options.query;
    const socket: Socket = io(url, socketOptions);

    const done = (connected: boolean, error?: string) => {
      socket.removeAllListeners();
      socket.disconnect();
      resolve(error === undefined ? { connected } : { connected, error });
    };

    socket.on('connect', () => done(true));
    socket.on('connect_error', (err) => done(false, err?.message));
  });
}

async function runSocketAuthTests() {
  console.log('\n🧪 Starting Socket.IO Authentication Transport Tests...\n');

  const testPhone = `+251916${Math.floor(100000 + Math.random() * 900000)}`;
  const user = await prisma.user.create({
    data: {
      fullName: 'Socket Auth Test User',
      phone: testPhone,
      passwordHash: 'dummy_hash',
      role: 'BUYER',
      isActive: true,
    },
  });

  const validToken = jwt.sign(
    { sub: user.id, role: user.role, tokenVersion: user.tokenVersion },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
  const expiredToken = jwt.sign(
    { sub: user.id, role: user.role, tokenVersion: user.tokenVersion },
    JWT_SECRET,
    { expiresIn: '-1h' }
  );

  const httpServer = http.createServer(app);
  await initSocketServer(httpServer);
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const address = httpServer.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Query-string token must be rejected
    const queryRes = await connectWith(baseUrl, {
      query: { token: validToken },
    });
    assert(
      !queryRes.connected && /AUTH_REQUIRED|INVALID_TOKEN|TOKEN_EXPIRED/.test(queryRes.error || ''),
      `1. Query-string token rejected (${queryRes.error || 'connected!'})`
    );

    // 2. Handshake auth payload accepted
    const authRes = await connectWith(baseUrl, {
      auth: { token: validToken },
    });
    assert(authRes.connected, '2. Handshake auth.token connects successfully');

    // 3. Authorization header accepted
    const headerRes = await connectWith(baseUrl, {
      extraHeaders: { authorization: `Bearer ${validToken}` },
    });
    assert(headerRes.connected, '3. Authorization Bearer header connects successfully');

    // 4. Garbage token rejected
    const garbageRes = await connectWith(baseUrl, {
      auth: { token: 'not-a-jwt' },
    });
    assert(!garbageRes.connected, '4. Malformed token rejected');

    // 5. Expired token rejected
    const expiredRes = await connectWith(baseUrl, {
      auth: { token: expiredToken },
    });
    assert(!expiredRes.connected, '5. Expired token rejected');

    // 6. Revoked session (tokenVersion mismatch) rejected
    await prisma.user.update({
      where: { id: user.id },
      data: { tokenVersion: { increment: 1 } },
    });
    const revokedRes = await connectWith(baseUrl, {
      auth: { token: validToken },
    });
    assert(!revokedRes.connected, '6. tokenVersion-revoked session rejected');

    // 7. No token at all rejected
    const anonRes = await connectWith(baseUrl, {});
    assert(!anonRes.connected, '7. Missing credentials rejected');
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await shutdownSocketServer();
    await prisma.user.delete({ where: { id: user.id } }).catch(() => {});
    await prisma.$disconnect();
  }

  console.log(`\n📋 Socket Auth Results: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) process.exit(1);
}

runSocketAuthTests().catch((err) => {
  console.error('Socket auth test failed:', err);
  process.exit(1);
});
