import { describe, expect, it, vi } from "vitest";
import type { ArcaSummary } from "@feudo/core";

import { TERMS_VERSION } from "@/modules/auth";
import type { HouseholdSession } from "@/modules/households";

import {
  ARCA_SUMMARY_RATE_LIMIT,
  handleArcaSummaryRequest,
  type ArcaSummaryRequestDeps,
} from "./arca-summary-request";
import { DOWNLOAD_RATE_LIMIT_WINDOW_MS } from "./download-request";

const SESSION: HouseholdSession = {
  userId: "user-1",
  name: "Ana",
  email: "ana@example.com",
  householdId: "household-1",
  theme: "caderno",
  layout: "sidebar",
  termsVersion: TERMS_VERSION,
};

const NOW = new Date("2026-10-04T01:30:00.000Z");

const DOCUMENT: ArcaSummary = {
  format: "feudo-arca-summary",
  version: 1,
  generatedAt: NOW.toISOString(),
  positions: [],
  incomes: [],
};

function deps(overrides: Partial<ArcaSummaryRequestDeps> = {}): Partial<ArcaSummaryRequestDeps> {
  return {
    getSession: vi.fn().mockResolvedValue(SESSION),
    now: () => NOW,
    householdTimeZone: vi.fn().mockResolvedValue("America/Sao_Paulo"),
    recordAccessWithinQuota: vi
      .fn()
      .mockImplementation(
        async (
          _session: unknown,
          _kind: unknown,
          _quota: unknown,
          read: () => Promise<ArcaSummary>,
        ) => ({ status: "ok", value: await read() }),
      ),
    buildArcaSummaryDocument: vi.fn().mockResolvedValue(DOCUMENT),
    ...overrides,
  };
}

function request(headers: Record<string, string> = {}): Request {
  return new Request("https://feudo.example/api/export/arca", { method: "POST", headers });
}

describe("handleArcaSummaryRequest", () => {
  it("refuses a cross-site request before touching the session", async () => {
    const getSession = vi.fn();
    const response = await handleArcaSummaryRequest(
      request({ "sec-fetch-site": "cross-site" }),
      deps({ getSession }),
    );

    expect(response.status).toBe(403);
    expect(getSession).not.toHaveBeenCalled();
  });

  it("serves the document as a never-cached attachment named for the household's day", async () => {
    const response = await handleArcaSummaryRequest(
      request({ "sec-fetch-site": "same-origin" }),
      deps(),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="feudo-resumo-arca-2026-10-03.json"',
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(JSON.parse(await response.text())).toEqual(DOCUMENT);
  });

  it("counts against its own daily quota of 10, under its own access kind", async () => {
    const recordAccessWithinQuota = vi.fn().mockResolvedValue({ status: "limited" });
    const buildArcaSummaryDocument = vi.fn();

    const response = await handleArcaSummaryRequest(
      request(),
      deps({ recordAccessWithinQuota, buildArcaSummaryDocument }),
    );

    expect(ARCA_SUMMARY_RATE_LIMIT).toBe(10);
    expect(recordAccessWithinQuota).toHaveBeenCalledWith(
      SESSION,
      "arca_summary",
      { limit: 10, since: new Date(NOW.getTime() - DOWNLOAD_RATE_LIMIT_WINDOW_MS) },
      expect.any(Function),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe(
      "https://feudo.example/configuracoes/privacidade?resumo=limite",
    );
    expect(buildArcaSummaryDocument).not.toHaveBeenCalled();
  });

  it("serves no file when the quota/audit step fails", async () => {
    const recordAccessWithinQuota = vi.fn().mockRejectedValue(new Error("audit write failed"));

    await expect(
      handleArcaSummaryRequest(request(), deps({ recordAccessWithinQuota })),
    ).rejects.toThrow("audit write failed");
  });
});
