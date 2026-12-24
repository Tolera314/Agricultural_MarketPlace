import { Router } from "express";
import {
  handleRegister,
  handleLogin,
  handleRefreshToken,
  handleLogout,
  handleLogoutAll,
  handleVerifyOTP,
  handleResendOTP,
  handleForgotPassword,
  handleVerifyResetCode,
  handleResetPassword,
  handleGetMe,
  handleUpdateProfile,
  handleGetPreferences,
  handleUpdatePreferences,
  handleChangePassword,
  handleGoogleAuth,
  handleGoogleLink,
  handleGoogleMobileCallback,
  handleUploadAvatar,
  handleDeleteAvatar,
  handleRegisterPushToken,
  handleUnregisterPushToken,
} from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { handleSingleUpload, uploadMemoryImage } from "../middleware/upload.js";
import {
  authRateLimiter,
  refreshRateLimiter,
  passwordRecoveryLimiter,
  otpVerificationLimiter,
  apiRateLimiter,
} from "../middleware/rateLimiter.js";

const router = Router();

// Standard registration and OTP authentication
router.post("/register", authRateLimiter, handleRegister);
router.post("/verify-otp", otpVerificationLimiter, handleVerifyOTP);
router.post("/resend-otp", otpVerificationLimiter, handleResendOTP);

// Session authentication and management
router.post("/login", authRateLimiter, handleLogin);
router.post("/refresh", refreshRateLimiter, handleRefreshToken);
router.post("/logout", handleLogout);
router.post("/logout-all", apiRateLimiter, requireAuth, handleLogoutAll);
router.get("/me", requireAuth, handleGetMe);
router.put("/profile", apiRateLimiter, requireAuth, handleUpdateProfile);
router.get("/preferences", apiRateLimiter, requireAuth, handleGetPreferences);
router.put("/preferences", apiRateLimiter, requireAuth, handleUpdatePreferences);
router.patch("/preferences", apiRateLimiter, requireAuth, handleUpdatePreferences);
router.put("/password", requireAuth, passwordRecoveryLimiter, handleChangePassword);

// Password recovery and reset
router.post("/forgot-password", passwordRecoveryLimiter, handleForgotPassword);
router.post("/verify-reset-code", otpVerificationLimiter, handleVerifyResetCode);
router.post("/reset-password", passwordRecoveryLimiter, handleResetPassword);

// Google OAuth authentication & account linking
router.post("/google", authRateLimiter, handleGoogleAuth);
router.post("/google/link", authRateLimiter, handleGoogleLink);
// Public OAuth redirect hop for the mobile app — only bounces Google back into the app.
router.get("/google/mobile-callback", handleGoogleMobileCallback);

// Cloudinary Avatar Profile Management
router.post("/profile/avatar", requireAuth, handleSingleUpload("avatar", uploadMemoryImage), handleUploadAvatar);
router.delete("/profile/avatar", requireAuth, handleDeleteAvatar);

// Mobile Push Notification Device Registry
router.post("/push-token", apiRateLimiter, requireAuth, handleRegisterPushToken);
router.delete("/push-token", apiRateLimiter, requireAuth, handleUnregisterPushToken);

export default router;
