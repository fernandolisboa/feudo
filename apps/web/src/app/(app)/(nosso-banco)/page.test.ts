import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { ON_DEMAND_BUDGET_MS } from "@/modules/analysis";

// Next.js only reads maxDuration as a literal in the page source, so the
// budget cannot be imported there; this keeps the two from drifting.
describe("Nosso banco page time limit", () => {
  it("gives the on-demand analysis exactly the budget the page's function allows", () => {
    const source = readFileSync(path.join(import.meta.dirname, "page.tsx"), "utf8");
    const match = /export const maxDuration = (\d+);/.exec(source);

    expect(Number(match?.[1]) * 1000).toBe(ON_DEMAND_BUDGET_MS);
  });
});
