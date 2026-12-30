// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
      expect(leaveHouseholdActionMock).toHaveBeenCalledWith("h-1", "user-1");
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

const other: HouseholdMember = {
  ...soleOwner,
  id: "member-2",
  userId: "user-2",
  name: "Bea",
  role: "member",
};

const failed = { status: "error", message: "Não deu." };

const rowDialogs = [
  {
    name: "leave",
    member: soleOwner,
    action: leaveHouseholdActionMock,
    item: t.casa.rowActions.leave,
    confirm: t.casa.leaveDialog.confirm,
    cancel: t.casa.leaveDialog.cancel,
  },
  {
    name: "remove",
    member: other,
    action: removeMemberActionMock,
    item: t.casa.rowActions.remove,
    confirm: t.casa.removeDialog.confirm,
    cancel: t.casa.removeDialog.cancel,
  },
  {
    name: "transfer",
    member: other,
    action: transferOwnershipActionMock,
    item: t.casa.rowActions.transferTo.replace("{name}", "Bea"),
    confirm: t.casa.transferDialog.confirm,
    cancel: t.casa.transferDialog.cancel,
  },
];

async function openFromMenu(item: string) {
  fireEvent.click(screen.getByRole("button", { name: t.casa.table.actions }));
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
  await screen.findByRole("dialog");
}

function renderRow(member: HouseholdMember) {
  render(
    <MemberRowActions
      member={member}
      currentUserId="user-1"
      viewerRole="owner"
      isLastMember={member.userId === "user-1"}
      household={household}
    />,
  );
}

describe.each(rowDialogs)("MemberRowActions $name dialog", (dialog) => {
  it("reopens without the previous error", async () => {
    dialog.action.mockResolvedValue(failed);
    renderRow(dialog.member);
    await openFromMenu(dialog.item);
    fireEvent.click(screen.getByRole("button", { name: dialog.confirm }));
    await screen.findByText("Não deu.");

    await waitFor(() => {
      expect(screen.getByRole<HTMLButtonElement>("button", { name: dialog.cancel }).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByRole("button", { name: dialog.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await openFromMenu(dialog.item);

    expect(screen.queryByText("Não deu.")).toBeNull();
  });

  it("stays open while the action runs, and shows its error", async () => {
    let finish: (state: unknown) => void = () => undefined;
    dialog.action.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    renderRow(dialog.member);
    await openFromMenu(dialog.item);
    fireEvent.click(screen.getByRole("button", { name: dialog.confirm }));
    await waitFor(() => {
      expect(screen.getByRole<HTMLButtonElement>("button", { name: dialog.cancel }).disabled).toBe(
        true,
      );
    });

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).not.toBeNull();

    await act(() => {
      finish(failed);
      return Promise.resolve();
    });
    expect(screen.getByText("Não deu.")).not.toBeNull();
  });
});

describe.each(rowDialogs.filter((dialog) => dialog.name !== "leave"))(
  "MemberRowActions $name dialog on success",
  (dialog) => {
    it("closes", async () => {
      dialog.action.mockResolvedValue({ status: "success", message: "ok" });
      renderRow(dialog.member);
      await openFromMenu(dialog.item);

      fireEvent.click(screen.getByRole("button", { name: dialog.confirm }));

      await waitFor(() => {
        expect(screen.queryByRole("dialog")).toBeNull();
      });
    });
  },
);

const sentForm = (action: typeof removeMemberActionMock) =>
  Object.fromEntries(action.mock.calls[0]?.at(-1) as FormData);

describe("MemberRowActions household on screen", () => {
  it.each(rowDialogs.filter((dialog) => dialog.name !== "leave"))(
    "sends it with the $name confirmation",
    async (dialog) => {
      dialog.action.mockResolvedValue({ status: "success", message: "ok" });
      renderRow(dialog.member);
      await openFromMenu(dialog.item);

      fireEvent.click(screen.getByRole("button", { name: dialog.confirm }));

      await waitFor(() => {
        expect(dialog.action).toHaveBeenCalled();
      });
      expect(sentForm(dialog.action)).toEqual({ householdId: household.id, memberId: other.id });
    },
  );

  it("sends it with a role change", async () => {
    updateMemberRoleActionMock.mockResolvedValue({ status: "success", message: "ok" });
    renderRow(other);
    fireEvent.click(screen.getByRole("button", { name: t.casa.table.actions }));

    fireEvent.click(await screen.findByRole("menuitem", { name: t.casa.rowActions.makeAdmin }));

    await waitFor(() => {
      expect(updateMemberRoleActionMock).toHaveBeenCalled();
    });
    expect(sentForm(updateMemberRoleActionMock)).toEqual({
      householdId: household.id,
      memberId: other.id,
      role: "admin",
    });
  });
});
