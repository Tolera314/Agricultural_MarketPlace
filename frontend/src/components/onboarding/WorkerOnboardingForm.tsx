"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Truck,
  ShieldCheck,
  MapPin,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Upload,
  AlertCircle,
  Loader2,
  Save,
  Radio,
  FileText,
} from "lucide-react";
import { onboardingApi } from "@/lib/onboardingApi";
import { compressDocumentImage } from "@/lib/imageCompressor";
import { getHumanReadableErrorMessage } from "@/lib/errorHandler";
import { getCurrentUser, setCurrentUser } from "@/lib/auth";
import { useT } from "@/context/LanguageContext";

export function WorkerOnboardingForm() {
  const router = useRouter();
  const t = useT();

  // Multi-step: 1: Personal, 2: Identity, 3: Vehicle & License, 4: Coverage & Dispatch, 5: Review & Submit
  const [currentStep, setCurrentStep] = useState(1);
  const totalSteps = 5;

  const [formData, setFormData] = useState({
    // Step 1: Personal
    fullName: "",
    phone: "",
    email: "",
    language: "English",

    // Step 2: Identity
    identityType: "Kebele ID",
    identityNumber: "",
    identityDocUrl: "",
    faydaNumber: "",
    faydaDocUrl: "",

    // Step 3: Vehicle & Transport
    vehicleType: "MOTORCYCLE",
    vehiclePlate: "",
    driverLicenseNumber: "",
    driverLicenseDocUrl: "",
    vehicleCapacityKg: "150",
    usableCargoVolumeM3: "",
    hasRefrigeration: false,

    // Step 4: Coverage & Availability
    operatingCity: "Addis Ababa",
    deliveryZoneId: "zone-addis-central",
    availabilityPreference: "FULL_TIME",
    locationConsent: true,

    // Step 5: Terms
    consentedToTerms: false,
  });

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  // Load user data & saved draft
  useEffect(() => {
    async function loadInitial() {
      try {
        const status = await onboardingApi.getStatus();

        // If user already submitted their application, lead directly to dashboard
        if (
          status.onboardingStatus === "PENDING_VERIFICATION" ||
          status.onboardingStatus === "COMPLETED"
        ) {
          router.replace("/dashboard/worker");
          return;
        }

        setFormData((prev) => ({
          ...prev,
          fullName: status.fullName || prev.fullName,
          phone: status.phone || prev.phone,
          email: status.email || prev.email,
        }));

        if (
          status.onboardingDraft &&
          typeof status.onboardingDraft === "object"
        ) {
          setFormData((prev) => ({
            ...prev,
            ...status.onboardingDraft,
          }));
          setDraftNotice(t("onboarding.draftResumed"));
          setTimeout(() => setDraftNotice(null), 4000);
        }
      } catch (err) {
        console.warn("Could not load status/draft:", err);
      } finally {
        setIsLoading(false);
      }
    }

    loadInitial();
  }, []);

  const handleSaveDraft = async () => {
    setIsSavingDraft(true);
    setDraftNotice(null);
    try {
      await onboardingApi.saveDraft(formData);
      setDraftNotice(t("onboarding.draftSavedWorker"));
      setTimeout(() => setDraftNotice(null), 3500);
    } catch (err: any) {
      setDraftNotice(getHumanReadableErrorMessage(err));
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    fieldName: string,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingField(fieldName);
    setErrors((prev) => ({ ...prev, [fieldName]: "" }));

    try {
      // Compress document images client-side before network upload (handles 8-15 MB photos)
      const {
        file: processedFile,
        savingsPercentage,
        isCompressed,
      } = await compressDocumentImage(file);
      if (isCompressed) {
        console.info(
          `[Image Compressor] Reduced ${file.name} by ${savingsPercentage}% for fast rural upload.`,
        );
      }

      if (processedFile.size > 5 * 1024 * 1024) {
        setErrors((prev) => ({
          ...prev,
          [fieldName]: t("onboarding.errDocSize"),
        }));
        setUploadingField(null);
        return;
      }

      const uploadRes = await onboardingApi.uploadDocument(processedFile);
      setFormData((prev) => ({
        ...prev,
        [fieldName]: uploadRes.documentUrl,
      }));
    } catch (err: any) {
      setErrors((prev) => ({
        ...prev,
        [fieldName]: getHumanReadableErrorMessage(err),
      }));
    } finally {
      setUploadingField(null);
    }
  };

  const isMotorized = [
    "MOTORCYCLE",
    "THREE_WHEELER",
    "PICKUP_TRUCK",
    "TRUCK",
  ].includes(formData.vehicleType);

  const validateCurrentStep = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (currentStep === 1) {
      if (!formData.fullName.trim() || formData.fullName.trim().length < 2) {
        newErrors.fullName = t("onboarding.errName");
      }
      if (!formData.phone.trim()) {
        newErrors.phone = t("onboarding.errPhone");
      }
    } else if (currentStep === 2) {
      if (!formData.identityType) {
        newErrors.identityType = t("onboarding.errIdTypeDoc");
      }
      if (!formData.identityNumber.trim()) {
        newErrors.identityNumber = t("onboarding.errIdNumber");
      }
    } else if (currentStep === 3) {
      if (!formData.vehicleType) {
        newErrors.vehicleType = t("onboarding.worker.errVehicleType");
      }
      if (isMotorized) {
        if (
          !formData.vehiclePlate.trim() ||
          formData.vehiclePlate.trim().length < 3
        ) {
          newErrors.vehiclePlate = t("onboarding.worker.errPlate");
        }
        if (!formData.driverLicenseNumber.trim()) {
          newErrors.driverLicenseNumber = t("onboarding.worker.errLicenseNum");
        }
      }
    } else if (currentStep === 4) {
      if (!formData.operatingCity) {
        newErrors.operatingCity = t("onboarding.worker.errCity");
      }
      if (!formData.locationConsent) {
        newErrors.locationConsent = t("onboarding.worker.errLocationConsent");
      }
    } else if (currentStep === 5) {
      if (!formData.consentedToTerms) {
        newErrors.consentedToTerms = t("onboarding.errTerms");
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNext = () => {
    if (validateCurrentStep()) {
      setCurrentStep((prev) => Math.min(prev + 1, totalSteps));
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleBack = () => {
    setCurrentStep((prev) => Math.max(prev - 1, 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmitApplication = async () => {
    // Comprehensive prerequisite validation
    if (!formData.identityType || !formData.identityNumber.trim()) {
      setErrors({
        identityNumber: t("onboarding.errIdNumber"),
        submit: t("onboarding.farmer.errSubmitId"),
      });
      setCurrentStep(2);
      return;
    }
    const isMotorizedVehicle = [
      "MOTORCYCLE",
      "THREE_WHEELER",
      "PICKUP_TRUCK",
      "TRUCK",
    ].includes(formData.vehicleType);
    if (
      isMotorizedVehicle &&
      (!formData.vehiclePlate.trim() || formData.vehiclePlate.trim().length < 3)
    ) {
      setErrors({
        vehiclePlate: t("onboarding.worker.errSubmitPlate"),
        submit: t("onboarding.worker.errSubmitPlateReview"),
      });
      setCurrentStep(3);
      return;
    }
    if (isMotorizedVehicle && !formData.driverLicenseNumber.trim()) {
      setErrors({
        driverLicenseNumber: t("onboarding.worker.errSubmitLicense"),
        submit: t("onboarding.worker.errSubmitLicenseReview"),
      });
      setCurrentStep(3);
      return;
    }
    if (!formData.locationConsent) {
      setErrors({
        locationConsent: t("onboarding.worker.errSubmitConsent"),
        submit: t("onboarding.worker.errSubmitConsentReview"),
      });
      setCurrentStep(4);
      return;
    }
    if (!formData.consentedToTerms) {
      setErrors({
        consentedToTerms: t("onboarding.worker.errTerms"),
        submit: t("onboarding.worker.errTermsReview"),
      });
      return;
    }

    setIsSubmitting(true);
    setErrors({});

    try {
      const isTruckIntercity = ["PICKUP_TRUCK", "TRUCK"].includes(
        formData.vehicleType,
      );
      const parsedVol = parseFloat(formData.usableCargoVolumeM3);
      const submitRes: any = await onboardingApi.submitWorkerApplication({
        vehicleType: formData.vehicleType,
        vehiclePlate: formData.vehiclePlate.trim() || undefined,
        vehicleCapacityKg: formData.vehicleCapacityKg,
        usableCargoVolumeM3:
          isTruckIntercity && !isNaN(parsedVol) && parsedVol > 0
            ? parsedVol
            : undefined,
        hasRefrigeration: isTruckIntercity ? formData.hasRefrigeration : false,
        operatingCity: formData.operatingCity,
        operatingCities: isTruckIntercity
          ? [formData.operatingCity, "Addis Ababa"].filter(
              (v, i, a) => a.indexOf(v) === i,
            )
          : [formData.operatingCity],
        deliveryZoneId: formData.deliveryZoneId,
        identityType: formData.identityType,
        identityNumber: formData.identityNumber.trim(),
        identityDocUrl: formData.identityDocUrl || undefined,
        faydaNumber: formData.faydaNumber.trim() || undefined,
        faydaDocUrl: formData.faydaDocUrl || undefined,
        driverLicenseNumber: formData.driverLicenseNumber.trim() || undefined,
        driverLicenseDocUrl: formData.driverLicenseDocUrl || undefined,
        locationConsent: formData.locationConsent,
        consentedToTerms: formData.consentedToTerms,
      });

      // Synchronously update local user cache so RouteGuard recognizes the role and status immediately
      const current = getCurrentUser();
      const updatedUser =
        submitRes?.user ||
        (current
          ? {
              ...current,
              role: "DELIVERY_WORKER" as const,
              onboardingStatus: "PENDING_VERIFICATION",
            }
          : null);
      if (updatedUser) {
        setCurrentUser(updatedUser);
      }

      // Redirect to intended worker dashboard with success flag
      router.push("/dashboard/worker?onboardingSuccess=true");
    } catch (err: any) {
      const field = err?.field;
      const message = getHumanReadableErrorMessage(err);
      if (field) {
        setErrors({ [field]: message, submit: message });
      } else {
        setErrors({ submit: message });
      }
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[400px] flex flex-col items-center justify-center space-y-3">
        <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
        <p className="text-sm font-semibold text-gray-500">
          {t("onboarding.loadingWorker")}
        </p>
      </div>
    );
  }

  const stepTitles = [
    t("onboarding.worker.step1"),
    t("onboarding.worker.step2"),
    t("onboarding.worker.step3"),
    t("onboarding.worker.step4"),
    t("onboarding.worker.step5"),
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16">
      {/* Top Header Card */}
      <div className="bg-white dark:bg-[#0A1A12] border border-[#E3EAE5] dark:border-[#163D2F] rounded-3xl p-6 sm:p-8 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl flex items-center justify-center bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800">
              <Truck className="w-6 h-6 text-teal-600" />
            </div>
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                {t("onboarding.worker.wizardTitle")}
              </span>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#11261D] dark:text-[#E8F5EF] tracking-tight">
                {stepTitles[currentStep - 1]}
              </h1>
            </div>
          </div>

          <button
            onClick={handleSaveDraft}
            disabled={isSavingDraft}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 text-gray-700 dark:text-gray-300 hover:bg-gray-100 transition-colors self-start sm:self-auto"
          >
            {isSavingDraft ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>
              {isSavingDraft
                ? t("onboarding.saving")
                : t("onboarding.saveDraft")}
            </span>
          </button>
        </div>

        {/* Progress Bar */}
        <div className="space-y-2 pt-2">
          <div className="flex items-center justify-between text-xs font-semibold text-gray-500 dark:text-gray-400">
            <span>
              {t("onboarding.stepOf", {
                current: currentStep,
                total: totalSteps,
              })}
            </span>
            <span>
              {t("onboarding.pctCompleted", {
                pct: Math.round((currentStep / totalSteps) * 100),
              })}
            </span>
          </div>
          <div className="w-full h-2.5 bg-gray-100 dark:bg-white/10 rounded-full overflow-hidden">
            <div
              className="h-full bg-teal-600 transition-all duration-300 rounded-full"
              style={{ width: `${(currentStep / totalSteps) * 100}%` }}
            />
          </div>
        </div>

        {draftNotice && (
          <div className="p-3 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-xl text-xs font-semibold text-teal-800 dark:text-teal-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-teal-600" />
            <span>{draftNotice}</span>
          </div>
        )}

        {errors.submit && (
          <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl text-xs font-semibold text-rose-800 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{errors.submit}</span>
          </div>
        )}
      </div>

      {/* Step Form Body */}
      <div className="bg-white dark:bg-[#0A1A12] border border-[#E3EAE5] dark:border-[#163D2F] rounded-3xl p-6 sm:p-8 shadow-sm">
        {/* ================= STEP 1: Personal Information ================= */}
        {currentStep === 1 && (
          <div className="space-y-5 animate-in fade-in duration-150">
            <div>
              <h2 className="text-base font-bold text-[#11261D] dark:text-[#E8F5EF]">
                {t("onboarding.worker.step1Title")}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {t("onboarding.worker.step1Desc")}
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                  {t("onboarding.farmer.fullName")}{" "}
                  <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={formData.fullName}
                  onChange={(e) =>
                    setFormData({ ...formData, fullName: e.target.value })
                  }
                  placeholder={t("onboarding.worker.namePlaceholder")}
                  className={`w-full px-4 py-2.5 text-xs sm:text-sm rounded-xl border bg-gray-50/50 dark:bg-white/5 text-[#11261D] dark:text-[#E8F5EF] focus:outline-none focus:ring-2 focus:ring-teal-500/20 ${
                    errors.fullName
                      ? "border-rose-500"
                      : "border-gray-200 dark:border-white/10"
                  }`}
                />
                {errors.fullName && (
                  <p className="text-[11px] text-rose-600 font-semibold mt-1">
                    {errors.fullName}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                    {t("onboarding.farmer.phone")}{" "}
                    <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.phone}
                    disabled
                    className="w-full px-4 py-2.5 text-xs sm:text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-gray-100 dark:bg-white/5 text-gray-500 cursor-not-allowed"
                  />
                  <p className="text-[10px] text-gray-400 mt-1">
                    {t("onboarding.verifiedContact")}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                    {t("onboarding.emailOptional")}
                  </label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) =>
                      setFormData({ ...formData, email: e.target.value })
                    }
                    placeholder="worker@example.com"
                    className="w-full px-4 py-2.5 text-xs sm:text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50/50 dark:bg-white/5 text-[#11261D] dark:text-[#E8F5EF]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                  {t("onboarding.preferredLanguage")}
                </label>
                <select
                  value={formData.language}
                  onChange={(e) =>
                    setFormData({ ...formData, language: e.target.value })
                  }
                  className="w-full px-4 py-2.5 text-xs sm:text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50/50 dark:bg-white/5 text-[#11261D] dark:text-[#E8F5EF]"
                >
                  <option value="English">English</option>
                  <option value="Amharic">Amharic (አማርኛ)</option>
                  <option value="Afaan Oromo">Afaan Oromoo</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* ================= STEP 2: Identity Verification ================= */}
        {currentStep === 2 && (
          <div className="space-y-5 animate-in fade-in duration-150">
            <div>
              <h2 className="text-base font-bold text-[#11261D] dark:text-[#E8F5EF]">
                {t("onboarding.worker.step2Title")}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {t("onboarding.worker.step2Desc")}
              </p>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                    {t("onboarding.farmer.idDocType")}{" "}
                    <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={formData.identityType}
                    onChange={(e) =>
                      setFormData({ ...formData, identityType: e.target.value })
                    }
                    className="w-full px-4 py-2.5 text-xs sm:text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50/50 dark:bg-white/5 text-[#11261D] dark:text-[#E8F5EF]"
                  >
                    <option value="Kebele ID">
                      {t("onboarding.idTypeKebele")}
                    </option>
                    <option value="National Fayda ID">
                      {t("onboarding.idTypeFayda")}
                    </option>
                    <option value="Ethiopian Passport">
                      {t("onboarding.idTypePassport")}
                    </option>
                    <option value="Driver License">
                      {t("onboarding.idTypeLicense")}
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                    {t("onboarding.idNumberLabel")}{" "}
                    <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.identityNumber}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        identityNumber: e.target.value,
                      })
                    }
                    placeholder={t("onboarding.worker.idPlaceholder")}
                    className={`w-full px-4 py-2.5 text-xs sm:text-sm rounded-xl border bg-gray-50/50 dark:bg-white/5 text-[#11261D] dark:text-[#E8F5EF] ${
                      errors.identityNumber
                        ? "border-rose-500"
                        : "border-gray-200 dark:border-white/10"
                    }`}
                  />
                  {errors.identityNumber && (
                    <p className="text-[11px] text-rose-600 font-semibold mt-1">
                      {errors.identityNumber}
                    </p>
                  )}
                </div>
              </div>

              {/* Fayda ID Card */}
              <div className="p-4 rounded-2xl bg-teal-50/60 dark:bg-teal-950/20 border border-teal-200 dark:border-teal-800 space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-teal-600" />
                  <span className="text-xs font-bold text-teal-900 dark:text-teal-300">
                    {t("onboarding.faydaTitle")}
                  </span>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    {t("onboarding.faydaFinLabel")}
                  </label>
                  <input
                    type="text"
                    value={formData.faydaNumber}
                    onChange={(e) =>
                      setFormData({ ...formData, faydaNumber: e.target.value })
                    }
                    placeholder={t("onboarding.faydaPlaceholder")}
                    className="w-full px-4 py-2 text-xs rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#07130D]"
                  />
                </div>
              </div>

              {/* Upload ID */}
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                  {t("onboarding.uploadIdTitle")}
                </label>
                <div className="border-2 border-dashed border-gray-300 dark:border-white/10 rounded-2xl p-5 text-center bg-gray-50/50 dark:bg-white/5 space-y-2">
                  <Upload className="w-6 h-6 text-gray-400 mx-auto" />
                  <div className="text-xs text-gray-600 dark:text-gray-300">
                    <label className="font-bold text-teal-600 hover:underline cursor-pointer">
                      <span>{t("onboarding.clickUploadId")}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        onChange={(e) => handleFileUpload(e, "identityDocUrl")}
                        className="hidden"
                      />
                    </label>
                  </div>
                  {uploadingField === "identityDocUrl" && (
                    <div className="flex items-center justify-center gap-1.5 text-xs text-teal-600 font-semibold">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{t("onboarding.uploading")}</span>
                    </div>
                  )}
                  {formData.identityDocUrl && (
                    <div className="flex items-center justify-center gap-1.5 text-xs text-teal-700 font-bold">
                      <CheckCircle2 className="w-4 h-4 text-teal-600" />
                      <span>{t("onboarding.idAttached")}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= STEP 3: Vehicle & Transport ================= */}
        {currentStep === 3 && (
          <div className="space-y-5 animate-in fade-in duration-150">
            <div>
              <h2 className="text-base font-bold text-[#11261D] dark:text-[#E8F5EF]">
                {t("onboarding.worker.step3Title")}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {t("onboarding.worker.step3Desc")}
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                  {t("onboarding.worker.vehicleType")}{" "}
                  <span className="text-rose-500">*</span>
                </label>
                <select
                  value={formData.vehicleType}
                  onChange={(e) => {
                    const vt = e.target.value;
                    let cap = "150";
                    let vol = "";
                    if (vt === "BICYCLE") cap = "25";
                    else if (vt === "MOTORCYCLE") cap = "150";
                    else if (vt === "THREE_WHEELER") cap = "400";
                    else if (vt === "PICKUP_TRUCK") {
                      cap = "1200";
                      vol = "8";
                    } else if (vt === "TRUCK") {
                      cap = "5000";
                      vol = "24";
                    }
                    setFormData({
                      ...formData,
                      vehicleType: vt,
                      vehicleCapacityKg: cap,
                      usableCargoVolumeM3: vol,
                      hasRefrigeration: ["PICKUP_TRUCK", "TRUCK"].includes(vt)
                        ? formData.hasRefrigeration
                        : false,
                    });
                  }}
                  className="w-full px-4 py-2.5 text-xs sm:text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50/50 dark:bg-white/5 text-[#11261D] dark:text-[#E8F5EF]"
                >
                  <option value="MOTORCYCLE">
                    {t("onboarding.worker.vtMotorcycle")}
                  </option>
                  <option value="THREE_WHEELER">
                    {t("onboarding.worker.vtThreeWheeler")}
                  </option>
                  <option value="PICKUP_TRUCK">
                    {t("onboarding.worker.vtPickup")}
                  </option>
                  <option value="TRUCK">
                    {t("onboarding.worker.vtTruck")}
                  </option>
                  <option value="BICYCLE">
                    {t("onboarding.worker.vtBicycle")}
                  </option>
                  <option value="OTHER">
                    {t("onboarding.worker.vtOther")}
                  </option>
                </select>
              </div>

              {/* Conditional Motorized Fields */}
              {isMotorized && (
                <div className="p-4 rounded-2xl bg-gray-50/60 dark:bg-white/5 border border-gray-200 dark:border-white/10 space-y-4 animate-in fade-in">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-teal-600" />
                    <span className="text-xs font-bold text-[#11261D] dark:text-[#E8F5EF]">
                      {t("onboarding.worker.motorizedTitle")}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                        {t("onboarding.worker.plateLabel")}{" "}
                        <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={formData.vehiclePlate}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            vehiclePlate: e.target.value.toUpperCase(),
                          })
                        }
                        placeholder={t("onboarding.worker.platePlaceholder")}
                        className={`w-full px-4 py-2.5 text-xs sm:text-sm rounded-xl border bg-white dark:bg-[#07130D] ${
                          errors.vehiclePlate
                            ? "border-rose-500"
                            : "border-gray-200 dark:border-white/10"
                        }`}
                      />
                      {errors.vehiclePlate && (
                        <p className="text-[11px] text-rose-600 font-semibold mt-1">
                          {errors.vehiclePlate}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                        {t("onboarding.worker.licenseNumLabel")}{" "}
                        <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={formData.driverLicenseNumber}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            driverLicenseNumber: e.target.value,
                          })
                        }
                        placeholder={t("onboarding.worker.licensePlaceholder")}
                        className={`w-full px-4 py-2.5 text-xs sm:text-sm rounded-xl border bg-white dark:bg-[#07130D] ${
                          errors.driverLicenseNumber
                            ? "border-rose-500"
                            : "border-gray-200 dark:border-white/10"
                        }`}
                      />
                      {errors.driverLicenseNumber && (
                        <p className="text-[11px] text-rose-600 font-semibold mt-1">
                          {errors.driverLicenseNumber}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                      {t("onboarding.uploadLicenseTitle")}
                    </label>
                    <div className="border border-dashed border-gray-300 dark:border-white/10 rounded-xl p-3 text-center bg-white dark:bg-[#07130D] space-y-1">
                      <div className="text-xs text-gray-600 dark:text-gray-300">
                        <label className="font-bold text-teal-600 hover:underline cursor-pointer">
                          <span>{t("onboarding.clickUploadLicense")}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            onChange={(e) =>
                              handleFileUpload(e, "driverLicenseDocUrl")
                            }
                            className="hidden"
                          />
                        </label>
                      </div>
                      {uploadingField === "driverLicenseDocUrl" && (
                        <div className="flex items-center justify-center gap-1 text-xs text-teal-600 font-semibold">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>{t("onboarding.uploadingShort")}</span>
                        </div>
                      )}
                      {formData.driverLicenseDocUrl && (
                        <div className="flex items-center justify-center gap-1 text-xs text-teal-700 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                          <span>{t("onboarding.licenseAttached")}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                    {t("onboarding.worker.maxCapacity")}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={formData.vehicleCapacityKg}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        vehicleCapacityKg: e.target.value,
                      })
                    }
                    className="w-full px-4 py-2.5 text-xs sm:text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50/50 dark:bg-white/5 text-[#11261D] dark:text-[#E8F5EF]"
                  />
                </div>

                {["PICKUP_TRUCK", "TRUCK"].includes(formData.vehicleType) && (
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                      {t("onboarding.worker.cargoVolume")}
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="0.5"
                      value={formData.usableCargoVolumeM3}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          usableCargoVolumeM3: e.target.value,
                        })
                      }
                      placeholder={t("onboarding.worker.capacityPlaceholder")}
                      className="w-full px-4 py-2.5 text-xs sm:text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50/50 dark:bg-white/5 text-[#11261D] dark:text-[#E8F5EF]"
                    />
                  </div>
                )}
              </div>

              {["PICKUP_TRUCK", "TRUCK"].includes(formData.vehicleType) && (
                <div className="p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 space-y-3">
                  <div className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                    {t("onboarding.worker.intercityTitle")}
                  </div>
                  <p className="text-[11px] text-indigo-800/80 dark:text-indigo-300 leading-relaxed">
                    {t("onboarding.worker.intercityDesc", {
                      kg: formData.vehicleCapacityKg || 0,
                    })}
                  </p>
                  <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-indigo-950 dark:text-indigo-100">
                    <input
                      type="checkbox"
                      checked={formData.hasRefrigeration}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          hasRefrigeration: e.target.checked,
                        })
                      }
                      className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>{t("onboarding.worker.refrigerated")}</span>
                  </label>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= STEP 4: Coverage & Dispatch ================= */}
        {currentStep === 4 && (
          <div className="space-y-5 animate-in fade-in duration-150">
            <div>
              <h2 className="text-base font-bold text-[#11261D] dark:text-[#E8F5EF]">
                {t("onboarding.worker.step4Title")}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {t("onboarding.worker.step4Desc")}
              </p>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                    {t("onboarding.worker.operatingCity")}{" "}
                    <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={formData.operatingCity}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        operatingCity: e.target.value,
                      })
                    }
                    className="w-full px-4 py-2.5 text-xs sm:text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50/50 dark:bg-white/5 text-[#11261D] dark:text-[#E8F5EF]"
                  >
                    <option value="Addis Ababa">
                      {t("onboarding.worker.cityAddis")}
                    </option>
                    <option value="Adama">
                      {t("onboarding.worker.cityAdama")}
                    </option>
                    <option value="Hawassa">
                      {t("onboarding.worker.cityHawassa")}
                    </option>
                    <option value="Bahir Dar">
                      {t("onboarding.worker.cityBahirDar")}
                    </option>
                    <option value="Dire Dawa">
                      {t("onboarding.worker.cityDireDawa")}
                    </option>
                    <option value="Jimma">
                      {t("onboarding.worker.cityJimma")}
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                    {t("onboarding.worker.availability")}
                  </label>
                  <select
                    value={formData.availabilityPreference}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        availabilityPreference: e.target.value,
                      })
                    }
                    className="w-full px-4 py-2.5 text-xs sm:text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50/50 dark:bg-white/5 text-[#11261D] dark:text-[#E8F5EF]"
                  >
                    <option value="FULL_TIME">
                      {t("onboarding.worker.availFull")}
                    </option>
                    <option value="PART_TIME">
                      {t("onboarding.worker.availPart")}
                    </option>
                    <option value="WEEKEND">
                      {t("onboarding.worker.availWeekend")}
                    </option>
                    <option value="ON_DEMAND">
                      {t("onboarding.worker.availOnDemand")}
                    </option>
                  </select>
                </div>
              </div>

              {/* Location Consent Checkbox */}
              <div className="p-4 rounded-2xl bg-teal-50/60 dark:bg-teal-950/20 border border-teal-200 dark:border-teal-800 space-y-2">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.locationConsent}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        locationConsent: e.target.checked,
                      })
                    }
                    className="mt-0.5 w-4 h-4 rounded text-teal-600 focus:ring-teal-500"
                  />
                  <div className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
                    <span className="font-bold text-[#11261D] dark:text-[#E8F5EF]">
                      {t("onboarding.worker.consentTitle")}{" "}
                      <span className="text-rose-500">*</span>
                    </span>
                    <p className="mt-0.5 text-gray-500 dark:text-gray-400">
                      {t("onboarding.worker.consentBody")}
                    </p>
                    <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                      {t("legal.readDocs")}{" "}
                      <Link
                        href="/terms"
                        target="_blank"
                        className="text-teal-600 dark:text-teal-400 font-bold hover:underline"
                      >
                        {t("footer.termsOfService")}
                      </Link>{" "}
                      {t("legal.and")}{" "}
                      <Link
                        href="/privacy"
                        target="_blank"
                        className="text-teal-600 dark:text-teal-400 font-bold hover:underline"
                      >
                        {t("footer.privacyPolicy")}
                      </Link>
                    </p>
                  </div>
                </label>
                {errors.locationConsent && (
                  <p className="text-[11px] text-rose-600 font-semibold pl-7">
                    {errors.locationConsent}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= STEP 5: Review & Submit ================= */}
        {currentStep === 5 && (
          <div className="space-y-6 animate-in fade-in duration-150">
            <div>
              <h2 className="text-base font-bold text-[#11261D] dark:text-[#E8F5EF]">
                {t("onboarding.worker.step5Title")}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {t("onboarding.worker.step5Desc")}
              </p>
            </div>

            <div className="space-y-4 text-xs sm:text-sm">
              <div className="p-4 rounded-2xl bg-gray-50 dark:bg-white/5 border border-gray-100 dark:border-white/5 flex items-start justify-between">
                <div className="space-y-1">
                  <span className="text-[11px] font-bold text-gray-400 uppercase">
                    {t("onboarding.worker.reviewCourier")}
                  </span>
                  <div className="font-bold text-[#11261D] dark:text-[#E8F5EF]">
                    {formData.fullName}
                  </div>
                  <div className="text-gray-600 dark:text-gray-400">
                    {formData.phone}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCurrentStep(1)}
                  className="text-xs font-bold text-teal-600 hover:underline"
                >
                  {t("onboarding.edit")}
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-gray-50 dark:bg-white/5 border border-gray-100 dark:border-white/5 flex items-start justify-between">
                <div className="space-y-1">
                  <span className="text-[11px] font-bold text-gray-400 uppercase">
                    {t("onboarding.worker.reviewVehicle")}
                  </span>
                  <div className="font-bold text-[#11261D] dark:text-[#E8F5EF]">
                    {formData.vehicleType}
                  </div>
                  {isMotorized && (
                    <div className="text-gray-600 dark:text-gray-400">
                      {t("onboarding.worker.plateShort")}{" "}
                      {formData.vehiclePlate} ·{" "}
                      {t("onboarding.worker.licenseShort")}{" "}
                      {formData.driverLicenseNumber}
                    </div>
                  )}
                  <div className="text-gray-500 text-[11px]">
                    {t("onboarding.worker.operatingIn")}{" "}
                    {formData.operatingCity} ·{" "}
                    {t("onboarding.worker.capacityShort")}{" "}
                    {formData.vehicleCapacityKg} kg
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCurrentStep(3)}
                  className="text-xs font-bold text-teal-600 hover:underline"
                >
                  {t("onboarding.edit")}
                </button>
              </div>

              {/* Legal Confirmation */}
              <div className="p-4 rounded-2xl bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 space-y-2">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.consentedToTerms}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        consentedToTerms: e.target.checked,
                      })
                    }
                    className="mt-0.5 w-4 h-4 rounded text-teal-600 focus:ring-teal-500"
                  />
                  <div className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
                    <span className="font-bold text-[#11261D] dark:text-[#E8F5EF]">
                      {t("onboarding.worker.fleetTitle")}{" "}
                      <span className="text-rose-500">*</span>
                    </span>
                    <p className="mt-0.5 text-gray-500 dark:text-gray-400">
                      {t("onboarding.worker.fleetBody")}
                    </p>
                    <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                      {t("legal.readDocs")}{" "}
                      <Link
                        href="/terms"
                        target="_blank"
                        className="text-teal-600 dark:text-teal-400 font-bold hover:underline"
                      >
                        {t("footer.termsOfService")}
                      </Link>{" "}
                      {t("legal.and")}{" "}
                      <Link
                        href="/privacy"
                        target="_blank"
                        className="text-teal-600 dark:text-teal-400 font-bold hover:underline"
                      >
                        {t("footer.privacyPolicy")}
                      </Link>
                    </p>
                  </div>
                </label>
                {errors.consentedToTerms && (
                  <p className="text-[11px] text-rose-600 font-semibold pl-7">
                    {errors.consentedToTerms}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Wizard Footer Navigation */}
        <div className="mt-8 pt-6 border-t border-gray-100 dark:border-white/5 flex items-center justify-between gap-4">
          {currentStep > 1 ? (
            <button
              type="button"
              onClick={handleBack}
              disabled={isSubmitting}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-white/10 hover:bg-gray-200 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t("onboarding.previous")}</span>
            </button>
          ) : (
            <div />
          )}

          {currentStep < totalSteps ? (
            <button
              type="button"
              onClick={handleNext}
              className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl font-bold text-xs sm:text-sm text-white bg-teal-600 hover:bg-teal-700 transition-colors shadow-sm"
            >
              <span>{t("onboarding.nextStep")}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmitApplication}
              disabled={isSubmitting}
              className="flex items-center gap-2 px-8 py-3 rounded-xl font-bold text-xs sm:text-sm text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 transition-all shadow-md"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t("onboarding.submitting")}</span>
                </>
              ) : (
                <>
                  <span>{t("onboarding.submit")}</span>
                  <CheckCircle2 className="w-4 h-4" />
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
