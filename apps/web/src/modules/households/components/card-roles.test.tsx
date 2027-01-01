// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../actions", () => ({
  updateMemberRoleAction: vi.fn(),
  leaveHouseholdAction: vi.fn(),
  removeMemberAction: vi.fn(),
  updateMemberAnalysisStartAction: vi.fn(),
  transferOwnershipAction: vi.fn(),
  cancelInvitationAction: vi.fn(),
  resendInvitationAction: vi.fn(),
}));

import { t } from "../strings";
import { MembersTable } from "./members-table";
import { PendingInvitationsTable } from "./pending-invitations-table";

afterEach(cleanup);

describe("Pessoas tables as cards", () => {
  it("places the member's row menu in the card's menu cell", () => {
    render(
      <MembersTable
        currentUserId="user-1"
        viewerRole="owner"
        timeZone="America/Sao_Paulo"
        household={{ id: "household-1", name: "Casa Fictícia", restorableUntil: "10/10/2026" }}
        ownStarts={{}}
        todayIso="2026-05-01"
        members={[
          {
            id: "member-2",
            userId: "user-2",
            name: "Bia Fictícia",
            email: "bia@example.com",
            role: "member",
            joinedAt: new Date("2026-01-05T12:00:00.000Z"),
          },
        ]}
      />,
    );

    const menu = screen.getByRole("button", { name: t.casa.table.actions });
    expect(menu.closest("td")?.dataset.card).toBe("menu");
  });

  it("says whose calculations follow the household and who has a date of their own", () => {
    const member = {
      userId: "user-2",
      email: "bia@example.com",
      role: "member" as const,
      joinedAt: new Date("2026-01-05T12:00:00.000Z"),
    };
    render(
      <MembersTable
        currentUserId="user-1"
        viewerRole="member"
        timeZone="America/Sao_Paulo"
        household={{ id: "household-1", name: "Casa Fictícia", restorableUntil: "10/10/2026" }}
        members={[
          { ...member, id: "member-2", name: "Bia Fictícia" },
          { ...member, id: "member-3", name: "Caio Fictício" },
        ]}
        ownStarts={{ "member-3": "2026-03-10" }}
        todayIso="2026-05-01"
      />,
    );

    const cells = screen
      .getAllByRole("cell")
      .filter((cell) => cell.dataset.label === t.casa.table.calculationsFrom)
      .map((cell) => cell.textContent);
    expect(cells).toEqual([t.casa.analysisStart.followsHousehold, "10/03/2026"]);
  });

  it("gives Reenviar and Cancelar convite the card's footer line", () => {
    render(
      <PendingInvitationsTable
        householdId="household-1"
        timeZone="America/Sao_Paulo"
        invitations={[
          {
            id: "invitation-1",
            email: "convite@example.com",
            role: "member",
            expiresAt: new Date("2026-10-14T12:00:00.000Z"),
            deliveryFailedAt: new Date("2026-10-13T12:00:00.000Z"),
          },
        ]}
      />,
    );

    for (const name of [t.casa.rowActions.resendInvite, t.casa.rowActions.cancelInvite]) {
      expect(screen.getByRole("button", { name }).closest("td")?.dataset.card).toBe("footer");
    }
  });
});
