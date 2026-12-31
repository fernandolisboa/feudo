import { describe, expect, it } from "vitest";

import { isSavedPasswordProofFor, savedPasswordProof } from "./saved-password-proof";

const env = { BETTER_AUTH_SECRET: "a-secret-for-tests" };

describe("saved password proof", () => {
  const proof = savedPasswordProof("user-a", env) ?? "";

  it("is recognised for its own user only, and names nobody", () => {
    expect(isSavedPasswordProofFor("user-a", proof, env)).toBe(true);
    expect(isSavedPasswordProofFor("user-b", proof, env)).toBe(false);
    expect(proof).not.toContain("user-a");
  });

  it("differs each time, so two addresses cannot be matched to one person", () => {
    expect(savedPasswordProof("user-a", env)).not.toBe(proof);
  });

  it.each([undefined, "", "x", "x.", ".y", `${proof}x`, [proof]])("refuses %j", (value) => {
    expect(isSavedPasswordProofFor("user-a", value, env)).toBe(false);
  });

  it("makes and accepts none without a secret", () => {
    expect(savedPasswordProof("user-a", {})).toBeNull();
    expect(isSavedPasswordProofFor("user-a", proof, {})).toBe(false);
  });
});
