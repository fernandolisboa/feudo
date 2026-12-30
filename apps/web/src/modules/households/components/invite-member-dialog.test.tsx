// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { t } from "../strings";

const inviteMemberActionMock = vi.hoisted(() => vi.fn());

vi.mock("../actions", () => ({ inviteMemberAction: inviteMemberActionMock }));

import { InviteMemberDialog } from "./invite-member-dialog";

afterEach(() => {
  cleanup();
  inviteMemberActionMock.mockReset();
});

const dialog = () => <InviteMemberDialog householdId="h-1" householdName="Casa $& Azul" />;
const openDialog = () => {
  fireEvent.click(screen.getByRole("button", { name: t.casa.inviteAction }));
};
const email = () => screen.getByLabelText<HTMLInputElement>(t.casa.inviteDialog.emailLabel);
const submit = () => {
  fireEvent.click(screen.getByRole("button", { name: t.casa.inviteDialog.submit }));
};
const sent = (call: number) =>
  Object.fromEntries(inviteMemberActionMock.mock.calls[call]?.[1] as FormData);

// Base UI's select commits an option on the full pointer sequence, not on a bare click.
async function choose(trigger: HTMLElement, name: string) {
  fireEvent.click(trigger);
  const option = await screen.findByRole("option", { name });
  fireEvent.pointerDown(option, { pointerType: "mouse" });
  fireEvent.mouseDown(option);
  fireEvent.pointerUp(option, { pointerType: "mouse" });
  fireEvent.mouseUp(option);
  fireEvent.click(option);
}

async function fillAndFail() {
  inviteMemberActionMock.mockResolvedValue({ status: "error", message: "Não deu." });
  render(dialog());
  openDialog();
  fireEvent.change(await screen.findByLabelText(t.casa.inviteDialog.emailLabel), {
    target: { value: "nova@example.com" },
  });
  await choose(screen.getByRole("combobox"), t.casa.roles.admin);
  submit();
  await screen.findByText("Não deu.");
}

describe("InviteMemberDialog", () => {
  it("shows the default role's label, not its key", async () => {
    render(dialog());

    openDialog();

    expect(
      within(await screen.findByRole("combobox")).queryByText(t.casa.roles.member),
    ).not.toBeNull();
  });

  it("names the household the invite is for", async () => {
    render(dialog());

    openDialog();

    expect((await screen.findByRole("heading")).textContent).toBe("Convidar para Casa $& Azul");
  });

  it("keeps the email and role after an error, and sends them again", async () => {
    await fillAndFail();

    expect(email().value).toBe("nova@example.com");
    expect(screen.getByRole("combobox").textContent).toContain(t.casa.roles.admin);
    submit();
    await waitFor(() => {
      expect(inviteMemberActionMock).toHaveBeenCalledTimes(2);
    });
    expect(sent(1)).toEqual({ householdId: "h-1", email: "nova@example.com", role: "admin" });
  });

  it("starts clean when reopened after an error", async () => {
    await fillAndFail();

    fireEvent.click(screen.getByRole("button", { name: t.casa.inviteDialog.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    openDialog();

    expect((await screen.findByLabelText<HTMLInputElement>("E-mail")).value).toBe("");
    expect(screen.getByRole("combobox").textContent).toContain(t.casa.roles.member);
    expect(screen.queryByText("Não deu.")).toBeNull();
  });

  it("closes when the invite is sent", async () => {
    inviteMemberActionMock.mockResolvedValue({ status: "success", message: "ok" });
    render(dialog());
    openDialog();
    fireEvent.change(await screen.findByLabelText("E-mail"), {
      target: { value: "nova@example.com" },
    });

    submit();

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("stays open while the invite is sending, and shows its error", async () => {
    const answer = Promise.withResolvers<{ status: "error"; message: string }>();
    inviteMemberActionMock.mockReturnValue(answer.promise);
    render(dialog());
    openDialog();
    fireEvent.change(await screen.findByLabelText("E-mail"), {
      target: { value: "nova@example.com" },
    });
    submit();
    const cancel = () =>
      screen.getByRole<HTMLButtonElement>("button", { name: t.casa.inviteDialog.cancel });
    await waitFor(() => {
      expect(cancel().disabled).toBe(true);
    });

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).not.toBeNull();

    await act(async () => {
      answer.resolve({ status: "error", message: "Não deu." });
      await answer.promise;
    });
    expect(screen.getByText("Não deu.")).not.toBeNull();
    expect(cancel().disabled).toBe(false);
  });
});
