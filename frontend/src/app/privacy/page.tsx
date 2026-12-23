"use client";

import React from "react";
import { LegalDocumentPage } from "@/components/legal/LegalDocumentPage";
import { PRIVACY_POLICY_SECTIONS } from "@/lib/legal/privacy";

export default function PrivacyPolicyPage() {
  return (
    <LegalDocumentPage
      eyebrowIcon="privacy"
      titleKey="privacy.title"
      eyebrowKey="privacy.eyebrow"
      sections={PRIVACY_POLICY_SECTIONS}
      counterpartHref="/terms"
      counterpartLabelKey="footer.termsOfService"
    />
  );
}
