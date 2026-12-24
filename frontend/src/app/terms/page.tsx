"use client";

import React from "react";
import { LegalDocumentPage } from "@/components/legal/LegalDocumentPage";
import { TERMS_OF_SERVICE_SECTIONS } from "@/lib/legal/terms";

export default function TermsOfServicePage() {
  return (
    <LegalDocumentPage
      eyebrowIcon="terms"
      titleKey="terms.title"
      eyebrowKey="terms.eyebrow"
      sections={TERMS_OF_SERVICE_SECTIONS}
      counterpartHref="/privacy"
      counterpartLabelKey="footer.privacyPolicy"
    />
  );
}
