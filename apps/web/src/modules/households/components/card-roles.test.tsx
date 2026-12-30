// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../actions", () => ({
  updateMemberRoleAction: vi.fn(),
  leaveHouseholdAction: vi.fn(),
  removeMemberAction: vi.fn(),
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
