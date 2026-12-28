import { describe, expect, it } from "vitest";

import { hasAcceptedCurrentTerms, TERMS_EFFECTIVE_DATE, TERMS_VERSION } from "./terms";

describe("hasAcceptedCurrentTerms", () => {
  it("is true only for the version this deploy publishes", () => {
    expect(hasAcceptedCurrentTerms({ termsVersion: TERMS_VERSION })).toBe(true);
    expect(hasAcceptedCurrentTerms({ termsVersion: "2026-09-09" })).toBe(false);
  });
});

describe("TERMS_EFFECTIVE_DATE", () => {
  it("is a real calendar day that the version id starts with", () => {
    expect(new Date(`${TERMS_EFFECTIVE_DATE}T00:00:00Z`).toISOString().slice(0, 10)).toBe(
      TERMS_EFFECTIVE_DATE,
    );
    expect(TERMS_VERSION.startsWith(TERMS_EFFECTIVE_DATE)).toBe(true);
  });

  it("is not later than today", () => {
    expect(TERMS_EFFECTIVE_DATE <= new Date().toISOString().slice(0, 10)).toBe(true);
  });
});
