import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: (target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  },
}));

import { redirectIfTermsOutdated, type CurrentSession } from "./session";

const outdated = { termsVersion: "old" } as CurrentSession;

describe("redirectIfTermsOutdated", () => {
  it("carries a safe destination to the acceptance page", () => {
    expect(() => {
      redirectIfTermsOutdated(outdated, "/convite/abc");
    }).toThrow("NEXT_REDIRECT:/aceitar-termos?next=%2Fconvite%2Fabc");
  });

  it.each([undefined, "https://evil.example", "//evil.example"])("drops %s", (next) => {
    expect(() => {
      redirectIfTermsOutdated(outdated, next);
    }).toThrow(/^NEXT_REDIRECT:\/aceitar-termos$/);
  });
});
