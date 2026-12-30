import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentSession: vi.fn(),
  recordCurrentTermsAcceptance: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock("next/navigation", () => ({
  redirect: (target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  },
}));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("./session", () => ({ getCurrentSession: mocks.getCurrentSession }));
vi.mock("./terms", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./terms")>()),
  recordCurrentTermsAcceptance: mocks.recordCurrentTermsAcceptance,
}));

import { acceptTermsAction } from "./actions";
import { t } from "./strings";

function submit(entries: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries({
    termsAccepted: "on",
    viewerId: "user-1",
    ...entries,
  })) {
    formData.set(key, value);
  }
  return acceptTermsAction({ status: "idle" }, formData);
}

beforeEach(() => {
  mocks.getCurrentSession.mockReset();
  mocks.recordCurrentTermsAcceptance.mockReset();
});

describe("acceptTermsAction after the recorded acceptance was cleared", () => {
  beforeEach(() => {
    mocks.getCurrentSession.mockResolvedValue({ userId: "user-1", termsVersion: "" });
  });

  it.each<Record<string, string>>([{}, { name: "   " }, { name: "a".repeat(121) }])(
    "requires a valid name (%j)",
    async (entries) => {
      expect(await submit(entries)).toEqual({ status: "error", message: t.errors.invalidInput });
      expect(mocks.recordCurrentTermsAcceptance).not.toHaveBeenCalled();
    },
  );

  it("saves the trimmed name with the acceptance", async () => {
    await expect(submit({ name: "  Bia Souza " })).rejects.toThrow("NEXT_REDIRECT:/");

    expect(mocks.recordCurrentTermsAcceptance).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: "user-1" }),
      expect.any(Date),
      "Bia Souza",
    );
  });
});

describe("acceptTermsAction for an outdated version", () => {
  it("ignores any name the form carries", async () => {
    mocks.getCurrentSession.mockResolvedValue({ userId: "user-1", termsVersion: "old" });

    await expect(submit({ name: "Outro Nome" })).rejects.toThrow("NEXT_REDIRECT:/");

    expect(mocks.recordCurrentTermsAcceptance).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: "user-1" }),
      expect.any(Date),
      undefined,
    );
  });
});

describe("acceptTermsAction and the person on screen", () => {
  it.each([
    ["user-2", "Outra pessoa entrou neste navegador. Recarregue a página."],
    ["", t.errors.invalidInput],
  ])("records nothing for a screen rendered for %j", async (viewerId, message) => {
    mocks.getCurrentSession.mockResolvedValue({ userId: "user-1", termsVersion: "" });

    expect(await submit({ viewerId, name: "Bia" })).toEqual({ status: "error", message });
    expect(mocks.recordCurrentTermsAcceptance).not.toHaveBeenCalled();
  });
});
