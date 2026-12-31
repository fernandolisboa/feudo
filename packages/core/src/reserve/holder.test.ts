import { describe, expect, it } from "vitest";

import { resolveHolderHash, type HolderEvidence } from "./holder";

const POSITION = { holderDocumentHash: null, connectionId: "broker", connectionUserId: "user-1" };

function evidence(
  connectionId: string,
  userId: string,
  hash: string | null,
  isCompany = false,
  connectionHasCompany = isCompany,
): HolderEvidence {
  return { connectionId, userId, holderDocumentHash: hash, isCompany, connectionHasCompany };
}

describe("resolveHolderHash", () => {
  it("is the position's own hash when it has one", () => {
    expect(
      resolveHolderHash({ ...POSITION, holderDocumentHash: "own" }, [
        evidence("broker", "user-1", "other"),
      ]),
    ).toBe("own");
  });

  it("is the only distinct hash among the accounts of the same connection", () => {
    expect(
      resolveHolderHash(POSITION, [
        evidence("broker", "user-1", "a"),
        evidence("broker", "user-1", "a"),
        evidence("broker", "user-1", null),
        evidence("bank", "user-1", "b"),
      ]),
    ).toBe("a");
  });

  it("falls back to the only distinct hash among the accounts the same user connected", () => {
    expect(
      resolveHolderHash(POSITION, [
        evidence("broker", "user-1", null),
        evidence("bank", "user-1", "a"),
        evidence("partner-bank", "user-2", "b"),
      ]),
    ).toBe("a");
  });

  it("passes over a company the same user also connected", () => {
    expect(
      resolveHolderHash(POSITION, [
        evidence("company-bank", "user-1", "cnpj", true),
        evidence("bank", "user-1", "a"),
      ]),
    ).toBe("a");
  });

  it("is unknown beside a company's account the household does not see", () => {
    expect(
      resolveHolderHash(POSITION, [
        evidence("broker", "user-1", "a", false, true),
        evidence("bank", "user-1", "a"),
      ]),
    ).toBeNull();
  });

  it("still learns from a person's account on a connection that also holds a company's", () => {
    expect(
      resolveHolderHash(POSITION, [
        evidence("broker", "user-1", null),
        evidence("bank", "user-1", "a", false, true),
      ]),
    ).toBe("a");
  });

  it.each([
    ["no evidence at all", []],
    [
      "two hashes on the connection",
      [evidence("broker", "user-1", "a"), evidence("broker", "user-1", "b")],
    ],
    [
      "two hashes among the user's connections",
      [evidence("bank", "user-1", "a"), evidence("other-bank", "user-1", "b")],
    ],
    ["only another user's hash", [evidence("bank", "user-2", "b")]],
    ["only a company's hash on the connection", [evidence("broker", "user-1", "cnpj", true)]],
    ["only a company's hash elsewhere", [evidence("bank", "user-1", "cnpj", true)]],
    [
      "a person's and a company's account on the connection",
      [evidence("broker", "user-1", "a"), evidence("broker", "user-1", "cnpj", true)],
    ],
  ])("is unknown with %s", (_case, rows) => {
    expect(resolveHolderHash(POSITION, rows)).toBeNull();
  });
});
