// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getOverviewPagePropsMock = vi.hoisted(() => vi.fn());

vi.mock("@/modules/households", () => ({
  requireHouseholdSession: vi.fn().mockResolvedValue({ userId: "user-1", householdId: "h-1" }),
}));
vi.mock("@/modules/ledger", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/ledger")>();
  return {
    OverviewErrorBoundary: actual.OverviewErrorBoundary,
    OverviewHeaderErrorBoundary: ({ children }: { children: React.ReactNode }) => children,
    OverviewHeaderSkeleton: actual.OverviewHeaderSkeleton,
    OverviewSkeleton: actual.OverviewSkeleton,
    OverviewHeader: () => <h1>Guardaram 20% em agosto</h1>,
    OverviewSummary: () => <p>resumo do mês</p>,
    getOverviewPageProps: getOverviewPagePropsMock,
  };
});
vi.mock("@/modules/reserve", () => ({
  getReserveNoticeBannerProps: vi.fn().mockResolvedValue({}),
  ReserveNoticeBanner: () => <p>aviso da reserva</p>,
  ReserveNoticeBannerErrorBoundary: ({ children }: { children: React.ReactNode }) => children,
}));

import { resolveServerTree } from "@/lib/test/resolve-server-tree";

import OverviewPage from "./page";

beforeEach(() => {
  getOverviewPagePropsMock.mockReset().mockResolvedValue({});
});

afterEach(() => {
  cleanup();
});

describe("Visão geral page", () => {
  it("shows the reserve banner, the month's headline and its summary", async () => {
    render(await resolveServerTree(await OverviewPage({ searchParams: Promise.resolve({}) })));

    expect(screen.getByText("aviso da reserva")).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Guardaram 20% em agosto" })).not.toBeNull();
    expect(screen.getByText("resumo do mês")).not.toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
  });
});
