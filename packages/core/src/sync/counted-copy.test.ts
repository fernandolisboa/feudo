import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { pickCountedCopy, type AccountCopy } from "./counted-copy";

const day = (n: number) => new Date(Date.UTC(2026, 0, n));
const STALE_BEFORE = day(10);

const copy = (id: string, over: Partial<AccountCopy> = {}): AccountCopy => ({
  id,
  closed: false,
  asOf: day(11),
  createdAt: day(1),
  ...over,
});

const picked = (...copies: AccountCopy[]) => pickCountedCopy(copies, STALE_BEFORE)?.id;

describe("pickCountedCopy", () => {
  it("picks nothing among no copies", () => {
    expect(picked()).toBeUndefined();
  });

  it("takes an open copy before a closed one, however old or out of date", () => {
    expect(
      picked(copy("closed", { closed: true }), copy("open", { asOf: day(2), createdAt: day(5) })),
    ).toBe("open");
  });

  it("takes one that is up to date before one that is not", () => {
    expect(picked(copy("stale", { asOf: day(9) }), copy("fresh", { createdAt: day(5) }))).toBe(
      "fresh",
    );
  });

  it("ties two that are up to date, and takes the oldest", () => {
    expect(
      picked(copy("newer", { asOf: day(20), createdAt: day(5) }), copy("older", { asOf: day(10) })),
    ).toBe("older");
  });

  it("takes the latest read when both are out of date", () => {
    expect(
      picked(copy("older", { asOf: day(2) }), copy("later", { asOf: day(8), createdAt: day(5) })),
    ).toBe("later");
  });

  it("takes the oldest of closed copies, whatever was read last", () => {
    expect(
      picked(
        copy("a", { closed: true, createdAt: day(5), asOf: day(8) }),
        copy("b", { closed: true, asOf: day(2) }),
      ),
    ).toBe("b");
  });

  it("breaks a full tie by id", () => {
    expect(picked(copy("b"), copy("a"))).toBe("a");
  });

  const copies = fc.uniqueArray(
    fc.record({
      id: fc.string(),
      closed: fc.boolean(),
      asOf: fc.integer({ min: 1, max: 20 }).map(day),
      createdAt: fc.integer({ min: 1, max: 4 }).map(day),
    }),
    { selector: (each) => each.id, minLength: 1 },
  );

  it("does not depend on the order of the copies", () => {
    fc.assert(
      fc.property(
        copies.chain((list) =>
          fc.tuple(fc.constant(list), fc.shuffledSubarray(list, { minLength: list.length })),
        ),
        ([list, shuffled]) => {
          expect(pickCountedCopy(shuffled, STALE_BEFORE)).toBe(pickCountedCopy(list, STALE_BEFORE));
        },
      ),
    );
  });

  it("never takes a closed copy while an open one exists", () => {
    fc.assert(
      fc.property(copies, (list) => {
        fc.pre(list.some((each) => !each.closed));
        expect(pickCountedCopy(list, STALE_BEFORE)?.closed).toBe(false);
      }),
    );
  });
});
