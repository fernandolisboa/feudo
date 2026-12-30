import { describe, expect, it } from "vitest";

import { resolveHolderHash, type HolderEvidence } from "./holder";

const POSITION = { holderDocumentHash: null, connectionId: "broker", connectionUserId: "user-1" };

function evidence(connectionId: string, userId: string, hash: string | null): HolderEvidence {
  return { connectionId, userId, holderDocumentHash: hash };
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
  ])("is unknown with %s", (_case, rows) => {
    expect(resolveHolderHash(POSITION, rows)).toBeNull();
  });
});
