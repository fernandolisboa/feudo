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

// DESIGN.md "Spacing and layout": page padding 24px 32px, 20px on a phone.
describe("page spacing", () => {
  const css = readFileSync(path.join(import.meta.dirname, "../app/globals.css"), "utf8");

  function declarations(selector: string): [string | undefined, string | undefined] {
    const escaped = selector.replaceAll(".", "\\.");
    const base = new RegExp(`\\n  ${escaped} \\{([^}]*)\\}`).exec(css)?.[1];
    const wide = new RegExp(`@media \\(min-width: 768px\\) \\{\\s*${escaped} \\{([^}]*)\\}`).exec(
      css,
    )?.[1];
    return [base, wide];
  }

  it("pads the content 20px at the sides under 768px and 32px from there up", () => {
    const [base, wide] = declarations(".app-shell-content");

    expect(base).toContain("padding: 24px 20px;");
    expect(wide).toContain("padding: 24px 32px;");
  });

  it("spaces the page header 16px under 768px and 20px and 24px from there up", () => {
    const [base, wide] = declarations(".page-header");

    expect(base).toContain("padding-bottom: 16px;");
    expect(base).toContain("margin-bottom: 16px;");
    expect(wide).toContain("padding-bottom: 20px;");
    expect(wide).toContain("margin-bottom: 24px;");
  });
});
