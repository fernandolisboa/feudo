// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const actionMocks = vi.hoisted(() => ({
  cancelInvitationAction: vi.fn(),
  resendInvitationAction: vi.fn(),
}));

vi.mock("../actions", () => actionMocks);

import { t } from "../strings";
import { PendingInvitationsTable } from "./pending-invitations-table";

afterEach(cleanup);

describe("PendingInvitationsTable household on screen", () => {
  it.each([
    [t.casa.rowActions.cancelInvite, actionMocks.cancelInvitationAction],
    [t.casa.rowActions.resendInvite, actionMocks.resendInvitationAction],
  ])("sends it with %s", async (label, action) => {
    action.mockResolvedValue({ status: "success", message: "ok" });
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

    fireEvent.click(screen.getByRole("button", { name: label }));

    await waitFor(() => {
      expect(action).toHaveBeenCalled();
    });
    expect(Object.fromEntries(action.mock.calls[0]?.[1] as FormData)).toEqual({
      householdId: "household-1",
      invitationId: "invitation-1",
    });
  });
});
