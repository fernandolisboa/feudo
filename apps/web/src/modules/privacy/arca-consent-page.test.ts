import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  readAuthorizationRequest: vi.fn(),
  getCurrentSession: vi.fn(),
  redirectIfAccountDeletionPending: vi.fn(),
  redirectIfTermsOutdated: vi.fn(),
}));
const listHouseholdsMock = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock("@/modules/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/auth")>()),
  ...auth,
}));
vi.mock("@/modules/households", () => ({ listHouseholds: listHouseholdsMock }));

import { getArcaConsentPage } from "./arca-consent-page";

const query = { response_type: "code", client_id: "arca-preview", sig: "s" };
const resume = "/api/auth/oauth2/authorize?response_type=code&client_id=arca-preview";

beforeEach(() => {
  auth.readAuthorizationRequest.mockReset().mockResolvedValue({
    app: { clientId: "arca-preview", name: "Arca" },
    scopes: ["arca.income", "arca.names", "offline_access"],
    oauthQuery: "signed",
  });
  auth.getCurrentSession.mockReset().mockResolvedValue({
    userId: "user-1",
    householdId: "h-1",
    name: "Bia",
    email: "bia@example.com",
  });
  auth.redirectIfTermsOutdated.mockReset();
  listHouseholdsMock.mockReset().mockResolvedValue([{ id: "h-1", name: "Casa" }]);
});

describe("getArcaConsentPage", () => {
  it("says a tampered or expired request is over, before anything else", async () => {
    auth.readAuthorizationRequest.mockResolvedValue(null);

    expect(await getArcaConsentPage(query)).toEqual({ status: "expired" });
    expect(auth.getCurrentSession).not.toHaveBeenCalled();
  });

  it("sends a signed-out visitor to sign in and back", async () => {
    auth.getCurrentSession.mockResolvedValue(null);

    expect(await getArcaConsentPage(query)).toEqual({
      status: "redirect",
      to: `/entrar?next=${encodeURIComponent(resume)}`,
    });
  });

  it("asks for the current terms with the way back", async () => {
    await getArcaConsentPage(query);

    expect(auth.redirectIfTermsOutdated).toHaveBeenCalledWith(expect.anything(), resume);
  });

  it("sends someone with no household to create one", async () => {
    auth.getCurrentSession.mockResolvedValue({ householdId: null });
    listHouseholdsMock.mockResolvedValue([]);

    expect(await getArcaConsentPage(query)).toEqual({ status: "redirect", to: "/comecar" });
  });

  it("offers only the requested scopes, for the household open now", async () => {
    listHouseholdsMock.mockResolvedValue([
      { id: "h-2", name: "Praia" },
      { id: "h-1", name: "Casa" },
    ]);

    expect(await getArcaConsentPage(query)).toEqual({
      status: "consent",
      resumePath: resume,
      form: {
        accountName: "Bia",
        accountEmail: "bia@example.com",
        appName: "Arca",
        oauthQuery: "signed",
        scopes: [
          { id: "arca.income", label: "Renda média mensal" },
          { id: "arca.names", label: "Nomes dos bancos e das contas" },
        ],
        householdId: "h-1",
        householdName: "Casa",
        viewerId: "user-1",
        severalHouseholds: true,
      },
    });
  });
});
