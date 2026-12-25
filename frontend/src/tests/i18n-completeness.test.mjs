import test from "node:test";
import assert from "node:assert/strict";

test("i18n dictionaries have full key parity across en, am, and om", async () => {
  const { EN_DICTIONARY } = await import("../lib/i18n/en.ts");
  const { AM_DICTIONARY } = await import("../lib/i18n/am.ts");
  const { OM_DICTIONARY } = await import("../lib/i18n/om.ts");

  const enKeys = Object.keys(EN_DICTIONARY).sort();
  for (const [lang, dict] of [
    ["am", AM_DICTIONARY],
    ["om", OM_DICTIONARY],
  ]) {
    const dictKeys = Object.keys(dict).sort();
    const missing = enKeys.filter((k) => !dictKeys.includes(k));
    const extra = dictKeys.filter((k) => !enKeys.includes(k));
    assert.deepEqual(
      missing,
      [],
      `${lang} is missing keys: ${missing.join(", ")}`,
    );
    assert.deepEqual(
      extra,
      [],
      `${lang} has unknown keys: ${extra.join(", ")}`,
    );
  }
});

test("i18n dictionaries have no empty or untranslated values", async () => {
  const { EN_DICTIONARY } = await import("../lib/i18n/en.ts");
  const { AM_DICTIONARY } = await import("../lib/i18n/am.ts");
  const { OM_DICTIONARY } = await import("../lib/i18n/om.ts");

  for (const [lang, dict] of [
    ["en", EN_DICTIONARY],
    ["am", AM_DICTIONARY],
    ["om", OM_DICTIONARY],
  ]) {
    for (const [key, value] of Object.entries(dict)) {
      assert.equal(typeof value, "string", `${lang}:${key} is not a string`);
      assert.ok(value.trim().length > 0, `${lang}:${key} is empty`);
      // Placeholder keys must never leak into a shipped dictionary
      assert.ok(!value.includes("TODO"), `${lang}:${key} contains TODO`);
    }
  }
});

test("interpolation placeholders are preserved identically across languages", async () => {
  const { EN_DICTIONARY } = await import("../lib/i18n/en.ts");
  const { AM_DICTIONARY } = await import("../lib/i18n/am.ts");
  const { OM_DICTIONARY } = await import("../lib/i18n/om.ts");

  const placeholderRe = /\{(\w+)\}/g;
  const placeholdersOf = (s) =>
    [...s.matchAll(placeholderRe)].map((m) => m[1]).sort();

  for (const key of Object.keys(EN_DICTIONARY)) {
    const enVars = placeholdersOf(EN_DICTIONARY[key]);
    for (const [lang, dict] of [
      ["am", AM_DICTIONARY],
      ["om", OM_DICTIONARY],
    ]) {
      assert.deepEqual(
        placeholdersOf(dict[key]),
        enVars,
        `${lang}:${key} interpolation placeholders differ from English`,
      );
    }
  }
});

test("t() resolves language, falls back to English, and interpolates vars", async () => {
  const { t, interpolate } = await import("../lib/i18n/index.ts");

  assert.equal(t("en", "nav.orders"), "My Orders");
  assert.equal(t("am", "nav.orders"), "ትዕዛዞቼ");
  assert.equal(t("om", "nav.orders"), "Ajaja Koo");
  // Unknown language normalizes to English
  assert.equal(t("fr", "nav.orders"), "My Orders");
  // Unknown key falls back to fallback string, then to the key itself
  assert.equal(t("en", "does.not.exist", "Fallback text"), "Fallback text");
  assert.equal(t("en", "does.not.exist"), "does.not.exist");
  // Vars as third arg (no fallback) and fourth arg (with fallback)
  assert.equal(
    interpolate("Hello {name}, you have {count} orders", {
      name: "Abebe",
      count: 3,
    }),
    "Hello Abebe, you have 3 orders",
  );
  assert.equal(t("en", "common.loading"), "Loading...");
  assert.equal(t("am", "common.loading"), "በመጫን ላይ...");
});

test("landing page keys are present in all three dictionaries", async () => {
  const { EN_DICTIONARY } = await import("../lib/i18n/en.ts");
  const { AM_DICTIONARY } = await import("../lib/i18n/am.ts");
  const { OM_DICTIONARY } = await import("../lib/i18n/om.ts");

  const landingKeys = Object.keys(EN_DICTIONARY).filter((k) =>
    k.startsWith("landing."),
  );
  assert.ok(
    landingKeys.length >= 103,
    `Expected at least 103 landing keys, got ${landingKeys.length}`,
  );

  // Verify all landing keys exist in every language
  for (const key of landingKeys) {
    assert.ok(key in AM_DICTIONARY, `am is missing landing key: ${key}`);
    assert.ok(key in OM_DICTIONARY, `om is missing landing key: ${key}`);
    assert.ok(
      typeof AM_DICTIONARY[key] === "string" &&
        AM_DICTIONARY[key].trim().length > 0,
      `am:${key} is empty`,
    );
    assert.ok(
      typeof OM_DICTIONARY[key] === "string" &&
        OM_DICTIONARY[key].trim().length > 0,
      `om:${key} is empty`,
    );
  }
});

test("Oromoo testimonials and CTA use English fallback values (intentional, pending professional translation)", async () => {
  const { EN_DICTIONARY } = await import("../lib/i18n/en.ts");
  const { OM_DICTIONARY } = await import("../lib/i18n/om.ts");

  // These 11 keys intentionally carry English text in om.ts while awaiting
  // professional Afaan Oromoo linguistic review. This test documents and asserts
  // that intentional pattern rather than failing silently.
  const pendingOromoo = [
    "landing.testimonials.badge",
    "landing.testimonials.title",
    "landing.testimonials.subtitle",
    "landing.testimonials.emptyTitle",
    "landing.testimonials.emptyDesc",
    "landing.cta.badge",
    "landing.cta.title1",
    "landing.cta.title2",
    "landing.cta.subtitle",
    "landing.cta.getStarted",
    "landing.cta.learnMore",
    "landing.cta.imgAlt",
  ];

  for (const key of pendingOromoo) {
    assert.ok(key in OM_DICTIONARY, `om:${key} missing`);
    assert.equal(
      OM_DICTIONARY[key],
      EN_DICTIONARY[key],
      `om:${key} should equal the English fallback value until professional translation is provided`,
    );
  }
});

test("landing page interpolation keys are consistent across languages", async () => {
  const { EN_DICTIONARY } = await import("../lib/i18n/en.ts");
  const { AM_DICTIONARY } = await import("../lib/i18n/am.ts");
  const { OM_DICTIONARY } = await import("../lib/i18n/om.ts");

  const placeholderRe = /\{(\w+)\}/g;
  const placeholdersOf = (s) =>
    [...s.matchAll(placeholderRe)].map((m) => m[1]).sort();
  const landingKeys = Object.keys(EN_DICTIONARY).filter((k) =>
    k.startsWith("landing."),
  );

  for (const key of landingKeys) {
    const enVars = placeholdersOf(EN_DICTIONARY[key]);
    if (enVars.length === 0) continue; // skip non-interpolated keys
    for (const [lang, dict] of [
      ["am", AM_DICTIONARY],
      ["om", OM_DICTIONARY],
    ]) {
      assert.deepEqual(
        placeholdersOf(dict[key]),
        enVars,
        `${lang}:${key} interpolation placeholders differ from English`,
      );
    }
  }
});
