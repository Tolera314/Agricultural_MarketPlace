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
  handleChangePassword,
  handleGoogleAuth,
  handleGoogleLink,
  handleGoogleMobileCallback,
  handleUploadAvatar,
  handleDeleteAvatar,
} from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { handleSingleUpload, uploadMemoryImage } from "../middleware/upload.js";
import {
  authRateLimiter,
  refreshRateLimiter,
  passwordRecoveryLimiter,
  otpVerificationLimiter,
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
router.post("/logout-all", requireAuth, handleLogoutAll);
router.get("/me", requireAuth, handleGetMe);
router.put("/profile", requireAuth, handleUpdateProfile);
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

export default router;
