import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  inviteMember: vi.fn(),
  leaveHousehold: vi.fn(),
  setAnalysisStart: vi.fn(),
  removeMember: vi.fn(),
  updateMemberRole: vi.fn(),
  transferOwnership: vi.fn(),
  cancelInvitation: vi.fn(),
  resendInvitation: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock("@/platform/db/client", () => ({ getDb: () => ({}) }));
vi.mock("./require-household-session", () => ({
  requireHouseholdSession: () =>
    Promise.resolve({ userId: "user-1", householdId: "household-active" }),
}));
vi.mock("./membership", () => ({
  inviteMember: mocks.inviteMember,
  leaveHousehold: mocks.leaveHousehold,
  removeMember: mocks.removeMember,
  updateMemberRole: mocks.updateMemberRole,
  transferOwnership: mocks.transferOwnership,
  cancelInvitation: mocks.cancelInvitation,
  resendInvitation: mocks.resendInvitation,
  getViewerRole: vi.fn().mockResolvedValue("owner"),
  canManageHouseholdSettings: () => true,
}));
vi.mock("./analysis-start", () => ({ setAnalysisStart: mocks.setAnalysisStart }));

import {
  cancelInvitationAction,
  inviteMemberAction,
  leaveHouseholdAction,
  removeMemberAction,
  resendInvitationAction,
  transferOwnershipAction,
  updateAnalysisStartAction,
  updateMemberRoleAction,
} from "./actions";
import { t } from "./strings";

const idle = { status: "idle" } as const;

function form(entries: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    formData.set(key, value);
  }
  return formData;
}

function onScreen(householdId: string | undefined, entries: Record<string, string>): FormData {
  return form({ ...entries, ...(householdId === undefined ? {} : { householdId }) });
}

const rowActions: {
  name: string;
  action: typeof removeMemberAction;
  entries: Record<string, string>;
  service: typeof mocks.removeMember;
}[] = [
  {
    name: "removeMemberAction",
    action: removeMemberAction,
    entries: { memberId: "member-2" },
    service: mocks.removeMember,
  },
  {
    name: "updateMemberRoleAction",
    action: updateMemberRoleAction,
    entries: { memberId: "member-2", role: "admin" },
    service: mocks.updateMemberRole,
  },
  {
    name: "transferOwnershipAction",
    action: transferOwnershipAction,
    entries: { memberId: "member-2" },
    service: mocks.transferOwnership,
  },
  {
    name: "cancelInvitationAction",
    action: cancelInvitationAction,
    entries: { invitationId: "invitation-1" },
    service: mocks.cancelInvitation,
  },
  {
    name: "resendInvitationAction",
    action: resendInvitationAction,
    entries: { invitationId: "invitation-1" },
    service: mocks.resendInvitation,
  },
];

const actions = [
  ...rowActions.map(({ name, action, entries, service }) => ({
    name,
    run: (householdId: string | undefined) => action(idle, onScreen(householdId, entries)),
    service,
  })),
  {
    name: "leaveHouseholdAction",
    run: (householdId: string | undefined) => leaveHouseholdAction(householdId ?? "", "user-1"),
    service: mocks.leaveHousehold,
  },
  {
    name: "inviteMemberAction",
    run: (householdId: string | undefined) =>
      inviteMemberAction(
        idle,
        form({
          email: "nova@example.com",
          role: "member",
          ...(householdId === undefined ? {} : { householdId }),
        }),
      ),
    service: mocks.inviteMember,
  },
  {
    name: "updateAnalysisStartAction",
    run: (householdId: string | undefined) =>
      updateAnalysisStartAction(
        idle,
        form({
          intent: "set",
          analysisStart: "2026-03-10",
          ...(householdId === undefined ? {} : { householdId }),
        }),
      ),
    service: mocks.setAnalysisStart,
  },
];

beforeEach(() => {
  mocks.inviteMember.mockReset().mockResolvedValue({ status: "ok", invitationId: "i-1" });
  mocks.leaveHousehold
    .mockReset()
    .mockResolvedValue({ status: "ok", householdDeletionRequested: false });
  mocks.setAnalysisStart.mockReset().mockResolvedValue({ status: "ok" });
  for (const { service } of rowActions) {
    service.mockReset().mockResolvedValue({ status: "ok" });
  }
});

describe.each(actions)("$name", ({ run, service }) => {
  it("does nothing when the screen's household is no longer the active one", async () => {
    expect(await run("household-other")).toEqual({
      status: "error",
      message:
        "Esta tela é de uma casa que não está mais aberta aqui, então nada foi feito. Recarregue a página para ver a casa atual.",
    });
    expect(service).not.toHaveBeenCalled();
  });

  it.each([undefined, "  "])("refuses a missing or blank household id (%j)", async (id) => {
    expect(await run(id)).toEqual({ status: "error", message: t.errors.invalidInput });
    expect(service).not.toHaveBeenCalled();
  });

  it("acts when the screen's household is the active one, scoped by the session", async () => {
    await run("household-active");

    expect(service).toHaveBeenCalledOnce();
    expect(JSON.stringify(service.mock.calls[0])).toContain("household-active");
  });
});

describe("leaveHouseholdAction and the person on screen", () => {
  it.each([
    ["user-2", "Outra pessoa entrou neste navegador. Recarregue a página."],
    ["", "Confira os dados informados e tente novamente."],
  ])("does nothing for a screen rendered for %j", async (viewerId, message) => {
    expect(await leaveHouseholdAction("household-active", viewerId)).toEqual({
      status: "error",
      message,
    });
    expect(mocks.leaveHousehold).not.toHaveBeenCalled();
  });
});

describe("inviteMemberAction at the pending invitation ceiling", () => {
  it("tells the inviter to cancel one", async () => {
    mocks.inviteMember.mockResolvedValue({ status: "too_many_pending" });

    expect(
      await inviteMemberAction(
        idle,
        form({ email: "nova@example.com", role: "member", householdId: "household-active" }),
      ),
    ).toEqual({
      status: "error",
      message: "Esta casa já chegou ao limite de convites pendentes. Cancele um para enviar outro.",
    });
  });
});
