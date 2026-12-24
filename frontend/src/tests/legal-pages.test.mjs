import test from "node:test";
import assert from "node:assert/strict";

test("legal document content exposes complete, anchored sections", async () => {
  const common = await import("../lib/legal/common.ts");
  const privacy = await import("../lib/legal/privacy.ts");
  const terms = await import("../lib/legal/terms.ts");

  assert.equal(typeof common.LEGAL_DOC_VERSION, "string");
  assert.ok(common.LEGAL_DOC_VERSION.length > 0);
  assert.equal(typeof common.LEGAL_EFFECTIVE_DATE, "string");
  assert.equal(typeof common.LEGAL_LAST_UPDATED, "string");
  assert.ok(common.PRIVACY_CONTACT_EMAIL.includes("@agrimarket.et"));
  assert.ok(common.SUPPORT_CONTACT_EMAIL.includes("@agrimarket.et"));

  const anchorIdRe = /^[a-z][a-z0-9-]*$/;

  const checkDocument = (sections, minimumCount) => {
    assert.ok(Array.isArray(sections), "sections must be an array");
    assert.ok(
      sections.length >= minimumCount,
      `expected at least ${minimumCount} sections`,
    );
    const seenIds = new Set();
    for (const section of sections) {
      assert.ok(
        anchorIdRe.test(section.id),
        `section id must be an anchor-safe slug: ${section.id}`,
      );
      assert.ok(
        !seenIds.has(section.id),
        `duplicate section id: ${section.id}`,
      );
      seenIds.add(section.id);
      assert.equal(typeof section.headingKey, "string");
      assert.ok(section.headingKey.length > 0);
      assert.ok(
        Array.isArray(section.paragraphs) && section.paragraphs.length > 0,
      );
      for (const paragraph of section.paragraphs) {
        assert.equal(typeof paragraph, "string");
        assert.ok(
          paragraph.trim().length > 40,
          `body paragraph too short for ${section.id}`,
        );
      }
    }
  };

  checkDocument(privacy.PRIVACY_POLICY_SECTIONS, 28);
  checkDocument(terms.TERMS_OF_SERVICE_SECTIONS, 38);

  // Cross-linkable contact and consent constants used by registration flows.
  assert.ok(
    privacy.PRIVACY_POLICY_SECTIONS.some((s) => s.id === "gps-location"),
  );
  assert.ok(privacy.PRIVACY_POLICY_SECTIONS.some((s) => s.id === "farmer-kyc"));
  assert.ok(terms.TERMS_OF_SERVICE_SECTIONS.some((s) => s.id === "refunds"));
  assert.ok(terms.TERMS_OF_SERVICE_SECTIONS.some((s) => s.id === "cod"));
  assert.ok(
    terms.TERMS_OF_SERVICE_SECTIONS.some((s) => s.id === "commissions"),
  );
});

test("legal page headings resolve localized keys in every language dictionary", async () => {
  const privacy = await import("../lib/legal/privacy.ts");
  const terms = await import("../lib/legal/terms.ts");
  const { EN_DICTIONARY } = await import("../lib/i18n/en.ts");
  const { AM_DICTIONARY } = await import("../lib/i18n/am.ts");
  const { OM_DICTIONARY } = await import("../lib/i18n/om.ts");

  const chromeKeys = [
    "legal.backHome",
    "legal.lastUpdated",
    "legal.effectiveDate",
    "legal.version",
    "legal.translationNotice",
    "legal.reviewNotice",
    "legal.tocAria",
    "legal.tocTitle",
    "legal.backToTop",
    "legal.backToTopAria",
    "legal.contactTitle",
    "legal.contactPrivacyRole",
    "legal.contactSupportRole",
    "legal.seeAlso",
    "legal.consentPrefix",
    "legal.and",
    "legal.consentVersion",
    "legal.errTermsAccept",
    "legal.readDocs",
    "privacy.title",
    "privacy.eyebrow",
    "terms.title",
    "terms.eyebrow",
  ];

  const interpolationRe = /\{(\w+)\}/g;
  const placeholdersOf = (s) =>
    [...s.matchAll(interpolationRe)].map((m) => m[1]).sort();

  const assertLocalized = (key) => {
    for (const [lang, dict] of [
      ["en", EN_DICTIONARY],
      ["am", AM_DICTIONARY],
      ["om", OM_DICTIONARY],
    ]) {
      const value = dict[key];
      assert.equal(typeof value, "string", `${lang}:${key} missing`);
      assert.ok(value.trim().length > 0, `${lang}:${key} empty`);
      assert.ok(!value.includes("TODO"), `${lang}:${key} contains TODO`);
      assert.deepEqual(
        placeholdersOf(value),
        placeholdersOf(EN_DICTIONARY[key] || ""),
        `${lang}:${key} interpolation placeholders differ from English`,
      );
    }
  };

  for (const key of chromeKeys) assertLocalized(key);

  for (const section of [
    ...privacy.PRIVACY_POLICY_SECTIONS,
    ...terms.TERMS_OF_SERVICE_SECTIONS,
  ]) {
    assertLocalized(section.headingKey);
  }
});

test("legal bodies avoid absolute security and compliance promises", async () => {
  const privacy = await import("../lib/legal/privacy.ts");
  const terms = await import("../lib/legal/terms.ts");
  const forbidden = [
    "100% secure",
    "absolutely secure",
    "we guarantee",
    "fully compliant with",
    "guarantees compliance",
    "unlimited confidentiality",
  ];
  const allParagraphs = [
    ...privacy.PRIVACY_POLICY_SECTIONS,
    ...terms.TERMS_OF_SERVICE_SECTIONS,
  ].flatMap((section) => section.paragraphs);
  for (const paragraph of allParagraphs) {
    const lower = paragraph.toLowerCase();
    for (const phrase of forbidden) {
      assert.ok(
        !lower.includes(phrase.toLowerCase()),
        `body text must not promise: ${phrase}`,
      );
    }
  }
});
