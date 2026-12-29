// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const updateMemberRoleActionMock = vi.hoisted(() => vi.fn());
const leaveHouseholdActionMock = vi.hoisted(() => vi.fn());
const removeMemberActionMock = vi.hoisted(() => vi.fn());
const transferOwnershipActionMock = vi.hoisted(() => vi.fn());

vi.mock("../actions", () => ({
  updateMemberRoleAction: updateMemberRoleActionMock,
  leaveHouseholdAction: leaveHouseholdActionMock,
  removeMemberAction: removeMemberActionMock,
  transferOwnershipAction: transferOwnershipActionMock,
}));

import { MemberRowActions } from "./member-row-actions";
import type { HouseholdMember } from "../membership";
import { t } from "../strings";

afterEach(() => {
  cleanup();
  updateMemberRoleActionMock.mockReset();
  leaveHouseholdActionMock.mockReset();
  removeMemberActionMock.mockReset();
  transferOwnershipActionMock.mockReset();
});

const household = { id: "h-1", name: "Casa $& Azul", restorableUntil: "10/10/2026" };

const soleOwner: HouseholdMember = {
  id: "member-1",
  userId: "user-1",
  name: "Ada",
  email: "ada@example.com",
  role: "owner",
  joinedAt: new Date("2026-01-01T00:00:00Z"),
};

describe("MemberRowActions", () => {
  it("lets the sole owner reach the leave action and shows the last-member warning", async () => {
    render(
      <MemberRowActions
        member={soleOwner}
        currentUserId="user-1"
        viewerRole="owner"
        isLastMember={true}
        household={household}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: t.casa.table.actions }));
    const leaveItem = await screen.findByText(t.casa.rowActions.leave);
    fireEvent.click(leaveItem);

    expect((await screen.findByRole("heading")).textContent).toBe("Sair de Casa $& Azul?");
    expect(
      screen.getByText(
        "Você é a última pessoa nesta casa: ao sair, você pede a exclusão dela. Até 10/10/2026, dá para restaurá-la em Configurações, na parte Privacidade, ou na tela de criar casa; depois disso, ela é apagada de vez. As contas que você conectou continuam suas.",
      ),
    ).not.toBeNull();

    leaveHouseholdActionMock.mockResolvedValue({ status: "error", message: "Não deu." });
    fireEvent.click(screen.getByRole("button", { name: t.casa.leaveDialog.confirm }));
    await waitFor(() => {
      expect(leaveHouseholdActionMock).toHaveBeenCalledWith("h-1");
    });
  });

  it("hides every action for the owner when another member is still present", () => {
    render(
      <MemberRowActions
        member={soleOwner}
        currentUserId="user-1"
        viewerRole="owner"
        isLastMember={false}
        household={household}
      />,
    );

    expect(screen.queryByRole("button", { name: t.casa.table.actions })).toBeNull();
  });

  it("shows a member's name verbatim in the owner's menu and dialogs, replacement patterns included", async () => {
    const member: HouseholdMember = {
      ...soleOwner,
      id: "member-2",
      userId: "user-2",
      name: "Bea $& $'",
      role: "admin",
    };
    render(
      <MemberRowActions
        member={member}
        currentUserId="user-1"
        viewerRole="owner"
        isLastMember={false}
        household={household}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: t.casa.table.actions }));
    const transferItem = await screen.findByText(
      t.casa.rowActions.transferTo.split("{name}").join("Bea $& $'"),
    );
    fireEvent.click(transferItem);

    expect(
      await screen.findByText(t.casa.transferDialog.title.split("{name}").join("Bea $& $'")),
    ).not.toBeNull();
  });
});
