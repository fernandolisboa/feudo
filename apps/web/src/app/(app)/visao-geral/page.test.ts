import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { ON_DEMAND_BUDGET_MS } from "@/modules/analysis";
import { MANUAL_SYNC_BUDGET_MS } from "@/modules/sync";

// Next.js only reads maxDuration as a literal in the page source, so the
// budgets cannot be imported there; this keeps them from drifting.
describe("overview page time limit", () => {
  it("allows at least the manual sync budget", () => {
    const source = readFileSync(path.join(import.meta.dirname, "page.tsx"), "utf8");
    const match = /export const maxDuration = (\d+);/.exec(source);

    expect(match).not.toBeNull();
    expect(Number(match?.[1]) * 1000).toBeGreaterThanOrEqual(MANUAL_SYNC_BUDGET_MS);
  });

  it("gives the on-demand analysis exactly the budget the page's function allows", () => {
    const source = readFileSync(path.join(import.meta.dirname, "page.tsx"), "utf8");
    const match = /export const maxDuration = (\d+);/.exec(source);

    expect(Number(match?.[1]) * 1000).toBe(ON_DEMAND_BUDGET_MS);
  });
});
