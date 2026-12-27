import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { MANUAL_SYNC_BUDGET_MS } from "@/modules/sync";

// Next.js only reads maxDuration as a literal in the page source, so the
// budget cannot be imported there; this keeps the two from drifting.
describe("accounts page time limit", () => {
  it("allows at least the manual sync budget", () => {
    const source = readFileSync(path.join(import.meta.dirname, "page.tsx"), "utf8");
    const match = /export const maxDuration = (\d+);/.exec(source);

    expect(Number(match?.[1])).toBe(120);
    expect(Number(match?.[1]) * 1000).toBeGreaterThanOrEqual(MANUAL_SYNC_BUDGET_MS);
  });
});
