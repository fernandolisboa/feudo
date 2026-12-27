import { readFileSync } from "node:fs";
import path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const redirectMock = vi.hoisted(() =>
  vi.fn((target: string) => {
    throw new Error(`redirect:${target}`);
  }),
);
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("@/modules/households", () => ({
  requireHouseholdSession: vi.fn().mockResolvedValue({ userId: "user-1", householdId: "h-1" }),
}));
vi.mock("@/modules/analysis", async (importOriginal) => ({
  ON_DEMAND_BUDGET_MS: (await importOriginal<typeof import("@/modules/analysis")>())
    .ON_DEMAND_BUDGET_MS,
  BankChoiceErrorBoundary: () => null,
  BankChoicePending: () => null,
  BankChoicePendingErrorBoundary: () => null,
  BankChoiceSkeleton: () => null,
  BankChoiceView: () => null,
  getBankChoicePageProps: vi.fn(),
  getBankChoicePendingProps: vi.fn(),
}));

import { ON_DEMAND_BUDGET_MS } from "@/modules/analysis";

import Home from "./page";

beforeEach(() => {
  redirectMock.mockClear();
});

// Next.js only reads maxDuration as a literal in the page source, so the
// budget cannot be imported there; this keeps the two from drifting.
describe("Nosso banco page time limit", () => {
  it("gives the on-demand analysis exactly the budget the page's function allows", () => {
    const source = readFileSync(path.join(import.meta.dirname, "page.tsx"), "utf8");
    const match = /export const maxDuration = (\d+);/.exec(source);

    expect(Number(match?.[1]) * 1000).toBe(ON_DEMAND_BUDGET_MS);
  });
});

describe("old overview addresses", () => {
  it.each([
    [{ mes: "2026-08" }, "/visao-geral?mes=2026-08"],
    [{ aba: "contas" }, "/visao-geral?aba=contas"],
    [{ mes: "2026-08", aba: "leitura" }, "/visao-geral?mes=2026-08&aba=leitura"],
  ])("sends %o to Visão geral with the same parameters", async (params, target) => {
    await expect(Home({ searchParams: Promise.resolve(params) })).rejects.toThrow(
      `redirect:${target}`,
    );
  });

  it("stays on Nosso banco otherwise", async () => {
    await Home({ searchParams: Promise.resolve({}) });

    expect(redirectMock).not.toHaveBeenCalled();
  });
});
