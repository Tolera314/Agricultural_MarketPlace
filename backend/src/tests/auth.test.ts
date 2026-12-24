/**
 * Comprehensive Integration & Security Test Suite: Authentication & Session Management
 * Tests:
 * 1. Password Policy & Complexity Validation
 * 2. Ethiopian Phone Number & Email Identifier Resolution
 * 3. User Registration with In-Memory Access Token & Refresh Session
 * 4. Dual Login via Phone Number and Email
 * 5. Refresh Token Family Rotation & Reuse Detection
 * 6. Account Enumeration Prevention (Generic Forgot Password Responses)
 * 7. Single-Use Password Reset Code Verification
 * 8. Password Reset with Atomic Invalidation, Session Revocation & Token Version Increment
 */

import jwt from 'jsonwebtoken';
import prisma from '../config/prisma.js';
import {
  validatePasswordStrength,
  normalizeEthiopianPhone,
  resolveUserIdentifier,
  registerUser,
  loginUser,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllUserSessions,
  forgotPassword,
  verifyPasswordResetCode,
  resetPasswordWithCode,
  updateUserProfile,
  changeUserPassword,
} from '../services/auth.service.js';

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

async function runAuthTests() {
  console.log('\n🧪 Starting Production Auth, Autofill, Security & Session Test Suite...\n');

  // =========================================================================
  // 1. Password Policy Enforcement
  // =========================================================================
  console.log('--- 1. Password Policy Enforcement ---');
  const shortPass = validatePasswordStrength('Ab1!');
  assert(!shortPass.valid, 'Rejects short password (< 8 chars)');

  const noUpper = validatePasswordStrength('weakpass123!');
  assert(!noUpper.valid, 'Rejects password without uppercase letter');

  const noDigit = validatePasswordStrength('WeakPassword!');
  assert(!noDigit.valid, 'Rejects password without digit');

  const noSymbol = validatePasswordStrength('WeakPassword123');
  assert(!noSymbol.valid, 'Rejects password without special symbol');

  const strongPass = validatePasswordStrength('StrongAgri2026!@#');
  assert(strongPass.valid, 'Accepts compliant password meeting all 4 requirements');

  // =========================================================================
  // 2. Ethiopian Phone Normalization & Identifier Resolution
  // =========================================================================
  console.log('\n--- 2. Phone Normalization & Identifier Resolution ---');
  assert(normalizeEthiopianPhone('0911223344') === '+251911223344', 'Normalizes local Ethio Telecom phone (09...)');
  assert(normalizeEthiopianPhone('0711223344') === '+251711223344', 'Normalizes local Safaricom phone (07...)');
  assert(normalizeEthiopianPhone('+251 91 122 3344') === '+251911223344', 'Strips spaces and symbols to canonical E.164');

  const resolvedPhone = resolveUserIdentifier('0911223344');
  assert(!resolvedPhone.isEmail && resolvedPhone.value === '+251911223344', 'Resolves phone identifier correctly');

  const resolvedEmail = resolveUserIdentifier('  Farmer.Abebe@AgriMarket.ET  ');
  assert(resolvedEmail.isEmail && resolvedEmail.value === 'farmer.abebe@agrimarket.et', 'Resolves email case-insensitively and trimmed');

  // =========================================================================
  // 3. User Registration with Cryptographic Session
  // =========================================================================
  console.log('\n--- 3. Registration & Cryptographic Refresh Session ---');
  const testPhone = `+251911${Math.floor(100000 + Math.random() * 900000)}`;
  const testEmail = `test.farmer.${Date.now()}@agrimarket.et`;
  const initialPassword = 'AgriSecurePassword2026!';

  const regResult = await registerUser(
    {
      fullName: 'Abebe Bikila',
      phone: testPhone,
      email: testEmail,
      password: initialPassword,
    },
    { ipAddress: '127.0.0.1', userAgent: 'Mozilla/5.0 Test Suite' }
  );

  assert(Boolean(regResult.accessToken), 'Registration generates short-lived access token');
  assert(Boolean(regResult.refreshToken), 'Registration issues secure refresh token');
  assert(regResult.requiresVerification === true, 'New registration requires OTP verification');

  const dbUser = await prisma.user.findUnique({ where: { phone: testPhone } });
  assert(dbUser !== null && dbUser.tokenVersion === 1, 'Database record created with tokenVersion = 1');

  // Verify user
  await prisma.user.update({
    where: { id: dbUser!.id },
    data: { isVerified: true },
  });

  // Dual Login via Phone & Email + Remember Me session duration policy
  console.log('\n--- 4. Dual Sign In & Remember Me Session Lifetime ---');
  // Login with Phone (rememberMe = false -> 24h non-persistent session)
  const phoneLogin = await loginUser(testPhone, initialPassword, { ipAddress: '127.0.0.1' }, false);
  assert(phoneLogin.user.id === dbUser!.id, 'Authenticates successfully via phone number');
  assert(Boolean(phoneLogin.accessToken), 'Issues access token for phone login');
  assert(phoneLogin.isPersistent === false, 'Standard login marks session as non-persistent (session cookie)');
  const stdHours = (phoneLogin.expiresAt.getTime() - Date.now()) / (1000 * 60 * 60);
  assert(stdHours > 23 && stdHours <= 24.1, `Standard session refresh expires in ~24h (got ${stdHours.toFixed(1)}h)`);

  const decodedJwt = jwt.decode(phoneLogin.accessToken) as { sub: string; role: string; tokenVersion: number; exp: number; iat: number };
  assert(decodedJwt?.tokenVersion === 1, 'Access JWT includes authoritative tokenVersion claim');
  assert(decodedJwt?.exp - decodedJwt?.iat === 900, 'Access JWT expires in strictly 15 minutes (900s)');

  // Login with Email (rememberMe = true -> 30d persistent session)
  const emailLogin = await loginUser(testEmail.toUpperCase(), initialPassword, { ipAddress: '127.0.0.1' }, true);
  assert(emailLogin.user.id === dbUser!.id, 'Authenticates successfully via case-insensitive email');
  assert(emailLogin.isPersistent === true, 'Remember-Me login marks session as persistent');
  const remDays = (emailLogin.expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
  assert(remDays >= 29 && remDays <= 30.1, `Remember-Me refresh expires in ~30 days (got ${remDays.toFixed(1)}d)`);

  // Bad password rejection
  let badPassRejected = false;
  try {
    await loginUser(testPhone, 'WrongPassword123!');
  } catch (err: any) {
    badPassRejected = err.status === 401;
  }
  assert(badPassRejected, 'Rejects invalid password with 401 Unauthorized');

  // =========================================================================
  // 5. Refresh Token Family Rotation & Reuse Detection
  // =========================================================================
  console.log('\n--- 5. Refresh Token Family Rotation & Reuse Detection ---');
  const session1 = phoneLogin.refreshToken;

  // Rotate Session 1 (non-persistent) -> Session 2 preserves isPersistent=false
  const session2 = await rotateRefreshToken(session1, { ipAddress: '127.0.0.1' });
  assert(Boolean(session2.accessToken), 'Rotates refresh token and issues new access token');
  assert(session2.refreshToken !== session1, 'Rotated token is cryptographically distinct from parent');
  assert(session2.isPersistent === false, 'Rotated standard session preserves non-persistent policy');

  // Rotate Remember-Me session -> preserves isPersistent=true
  const persistentSession2 = await rotateRefreshToken(emailLogin.refreshToken, { ipAddress: '127.0.0.1' });
  assert(persistentSession2.isPersistent === true, 'Rotated Remember-Me session preserves persistent policy');

  // REUSE DETECTION: Presenting the already-consumed session1 MUST trigger theft detection!
  let reuseDetected = false;
  try {
    await rotateRefreshToken(session1);
  } catch (err: any) {
    reuseDetected = err.status === 401 && err.message.includes('reuse');
  }
  assert(reuseDetected, 'Detects suspicious session reuse and revokes token family');

  // =========================================================================
  // 6. Account Recovery & Anti-Enumeration
  // =========================================================================
  console.log('\n--- 6. Account Recovery & Anti-Enumeration ---');
  const nonExistentRecovery = await forgotPassword('0999999999');
  assert(
    nonExistentRecovery.success === true,
    'Returns generic success message for non-existent account (prevents user enumeration)'
  );

  let capturedResetOtp = '';
  const origSendResetOtp = (await import('../services/notification.service.js')).NotificationService.sendPasswordResetOTP;
  const { NotificationService } = await import('../services/notification.service.js');
  NotificationService.sendPasswordResetOTP = async (params) => {
    capturedResetOtp = params.otpCode;
    return { channel: 'SMS', recipient: params.phone };
  };
  try {
    const existingRecovery = await forgotPassword(testPhone);
    assert(existingRecovery.success === true, 'Generates recovery OTP for registered account');
  } finally {
    NotificationService.sendPasswordResetOTP = origSendResetOtp;
  }

  const activeOtp = await prisma.oTPVerification.findFirst({
    where: { userId: dbUser!.id, purpose: 'PASSWORD_RESET', isUsed: false },
    orderBy: { createdAt: 'desc' },
  });
  assert(
    activeOtp !== null &&
      /^[a-f0-9]{64}$/.test(activeOtp.code) &&
      activeOtp.code !== capturedResetOtp &&
      capturedResetOtp.length === 6,
    'Stores SHA-256 hash of 6-digit recovery OTP in database (never plaintext)'
  );

  // Code verification consumes OTP and issues single-use resetToken
  const validCheck = await verifyPasswordResetCode(testPhone, capturedResetOtp);
  assert(validCheck.valid === true && Boolean(validCheck.resetToken), 'Verifies recovery code and issues single-use resetToken');

  // Reusing the already-consumed 6-digit code fails cleanly
  let consumedOtpReusedRejected = false;
  try {
    await resetPasswordWithCode(testPhone, capturedResetOtp, 'TemporaryUnusedPass123!');
  } catch (err: any) {
    consumedOtpReusedRejected = err.status === 400;
  }
  assert(consumedOtpReusedRejected, 'Consumed 6-digit recovery OTP cannot be replayed on resetPasswordWithCode');

  let badCodeRejected = false;
  try {
    await verifyPasswordResetCode(testPhone, '000000');
  } catch (err: any) {
    badCodeRejected = err.status === 400;
  }
  assert(badCodeRejected, 'Rejects incorrect recovery code with 400');

  // =========================================================================
  // 7. Password Reset, Atomic Invalidation & Session Revocation
  // =========================================================================
  console.log('\n--- 7. Password Reset, Session Revocation & Token Version Increment ---');
  const newPassword = 'BrandNewAgriPassword2026!@#';

  const resetResult = await resetPasswordWithCode(testPhone, validCheck.resetToken!, newPassword, validCheck.resetToken);
  assert(resetResult.success === true, 'Successfully resets password with single-use resetToken');

  // Verify OTP is consumed
  const consumedOtp = await prisma.oTPVerification.findUnique({ where: { id: activeOtp!.id } });
  assert(consumedOtp!.isUsed === true, 'Recovery code marked isUsed=true atomically');

  // Verify tokenVersion incremented
  const refreshedUser = await prisma.user.findUnique({ where: { id: dbUser!.id } });
  assert(refreshedUser!.tokenVersion === 2, 'user.tokenVersion incremented from 1 to 2');

  // Verify all refresh tokens revoked
  const activeSessions = await prisma.refreshToken.findMany({
    where: { userId: dbUser!.id, isRevoked: false },
  });
  assert(activeSessions.length === 0, 'All existing refresh sessions revoked on password reset');

  // Verify login with new password
  const newLogin = await loginUser(testEmail, newPassword);
  assert(newLogin.user.id === dbUser!.id, 'Signs in successfully with new password');

  // Verify old password fails
  let oldPassFailed = false;
  try {
    await loginUser(testPhone, initialPassword);
  } catch (err: any) {
    oldPassFailed = err.status === 401;
  }
  assert(oldPassFailed, 'Old password fails authentication');

  // =========================================================================
  // 8. Self-Service Profile Update & Authenticated Password Change
  // =========================================================================
  console.log('\n--- 8. Self-Service Profile Update & Authenticated Password Change ---');
  const updatedProfile = await updateUserProfile(dbUser!.id, {
    fullName: 'Abebe Updated Farmer',
    phone: '0987654321',
  });
  assert(
    updatedProfile.fullName === 'Abebe Updated Farmer' && updatedProfile.phone === '+251987654321',
    'updateUserProfile updates fullName and normalizes Ethiopian phone number'
  );

  let wrongCurrentRejected = false;
  try {
    await changeUserPassword(dbUser!.id, {
      currentPassword: 'WrongCurrentPassword1!',
      newPassword: 'EvenNewerPassword2026!',
    });
  } catch (err: any) {
    wrongCurrentRejected = err.status === 401;
  }
  assert(wrongCurrentRejected, 'changeUserPassword rejects incorrect current password with 401');

  const changedPass = await changeUserPassword(dbUser!.id, {
    currentPassword: newPassword,
    newPassword: 'EvenNewerPassword2026!',
  });
  assert(
    changedPass.success === true && Boolean(changedPass.accessToken) && Boolean(changedPass.refreshToken),
    'changeUserPassword rotates active tokens and returns fresh session tokens'
  );

  const postChangeUser = await prisma.user.findUnique({ where: { id: dbUser!.id } });
  assert(postChangeUser!.tokenVersion === 3, 'user.tokenVersion incremented to 3 after changeUserPassword');

  const postChangeLogin = await loginUser('+251987654321', 'EvenNewerPassword2026!');
  assert(postChangeLogin.user.id === dbUser!.id, 'Signs in with updated normalized phone & changed password');

  // Cleanup test user
  await prisma.auditLog.deleteMany({ where: { actorId: dbUser!.id } });
  await prisma.refreshToken.deleteMany({ where: { userId: dbUser!.id } });
  await prisma.oTPVerification.deleteMany({ where: { userId: dbUser!.id } });
  await prisma.user.delete({ where: { id: dbUser!.id } });

  // Summary
  console.log(`\n📋 Production Auth Suite Results: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

runAuthTests().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});

