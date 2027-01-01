import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { accountKind, resolveAccountPeople, type AccountKind } from "./account-people";

describe("accountKind", () => {
  it.each([
    ["individual", null, "individual"],
    ["individual", "shared", "individual"],
    ["shared", "joint", "joint"],
    ["shared", "shared", "shared"],
    ["shared", null, "joint"],
  ] as const)("reads label %s with kind %s as %s", (label, stored, kind) => {
    expect(accountKind(label, stored)).toBe(kind);
  });
});

describe("resolveAccountPeople", () => {
  const people = (kind: AccountKind, pickedIds: string[] = [], copyOwnerIds: string[] = []) =>
    resolveAccountPeople({ kind, ownerId: "ana", pickedIds, copyOwnerIds });

  it("gives an individual account its owner alone, whatever else is stored", () => {
    expect(people("individual", ["bia"], ["caio"])).toEqual(["ana"]);
  });

  it.each(["joint", "shared"] as const)("allows a %s account with nobody else", (kind) => {
    expect(people(kind)).toEqual(["ana"]);
  });

  it("adds any number of picked members after the owner", () => {
    expect(people("shared", ["bia", "caio", "duda"])).toEqual(["ana", "bia", "caio", "duda"]);
  });

  it("adds the owners of copies held out as the same account", () => {
    expect(people("joint", ["bia"], ["caio"])).toEqual(["ana", "bia", "caio"]);
  });

  it("names each person once", () => {
    expect(people("joint", ["bia", "ana", "bia"], ["bia", "ana"])).toEqual(["ana", "bia"]);
  });

  it("always starts with the owner and never repeats anyone", () => {
    const id = fc.constantFrom("ana", "bia", "caio", "duda");
    fc.assert(
      fc.property(
        fc.constantFrom<AccountKind>("individual", "joint", "shared"),
        id,
        fc.array(id),
        fc.array(id),
        (kind, ownerId, pickedIds, copyOwnerIds) => {
          const result = resolveAccountPeople({ kind, ownerId, pickedIds, copyOwnerIds });
          expect(result[0]).toBe(ownerId);
          expect(new Set(result).size).toBe(result.length);
          expect(new Set(result)).toEqual(
            new Set(kind === "individual" ? [ownerId] : [ownerId, ...pickedIds, ...copyOwnerIds]),
          );
        },
      ),
    );
  });
});
