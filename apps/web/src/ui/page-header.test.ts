import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// DESIGN.md "Type scale": 30 page headline, 22 mobile headline.
describe("page headline size", () => {
  const css = readFileSync(path.join(import.meta.dirname, "../app/globals.css"), "utf8");

  it("is 22px under 768px and 30px from there up", () => {
    const base = /\n  \.page-header-title \{[^}]*font-size: (\d+)px/.exec(css)?.[1];
    const wide =
      /@media \(min-width: 768px\) \{\s*\.page-header-title \{\s*font-size: (\d+)px/.exec(css)?.[1];

    expect([base, wide]).toEqual(["22", "30"]);
  });
});
