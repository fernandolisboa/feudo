// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Announcements } from "@/ui/toast";

import { t } from "../strings";

const actions = vi.hoisted(() => ({ askAgainAboutAccountsAction: vi.fn() }));

vi.mock("../actions", () => actions);

import type { RepeatedPair } from "../repeated-accounts";
import { SeparateAnswers } from "./separate-answers";

afterEach(() => {
  cleanup();
  actions.askAgainAboutAccountsAction.mockReset();
});

const pair = (suffix: string): RepeatedPair => ({
  older: {
    accountId: `older-${suffix}`,
    accountName: `CDB ${suffix}`,
    institutionName: "Itaú",
    personName: "Ana",
    isOwn: true,
    type: "investment",
    balanceCentavos: 0,
    currency: "BRL",
    dueDate: null,
  },
  newer: {
    accountId: `newer-${suffix}`,
    accountName: `CDB ${suffix}`,
    institutionName: "Inter",
    personName: "Bia",
    isOwn: false,
    type: "investment",
    balanceCentavos: 0,
    currency: "BRL",
    dueDate: null,
  },
});

const renderAnswers = (pairs: RepeatedPair[]) =>
  render(
    <Announcements>
      <SeparateAnswers householdId="house-a" pairs={pairs} />
    </Announcements>,
  );

const NAMED = "Perguntar de novo: CDB 1 (Ana, Itaú) e CDB 1 (Bia, Inter)";

const press = () =>
  act(async () => {
    fireEvent.click(await screen.findByRole("button", { name: NAMED }));
  });

describe("SeparateAnswers", () => {
  it("shows nothing without an answer", () => {
    renderAnswers([]);

    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("lists each pair with a button named after it", () => {
    renderAnswers([pair("1"), pair("2")]);

    expect(screen.getByRole("heading", { name: t.repeated.answeredTitle })).toBeDefined();
    expect(screen.getByText("CDB 2 (Ana, Itaú) e CDB 2 (Bia, Inter)")).toBeDefined();
    expect(screen.getByRole("button", { name: NAMED }).textContent).toBe(t.repeated.askAgain);
  });

  it("sends the pair and announces what follows", async () => {
    actions.askAgainAboutAccountsAction.mockResolvedValue({ status: "success", message: "Feito." });
    renderAnswers([pair("1")]);

    await press();

    expect(
      Object.fromEntries(actions.askAgainAboutAccountsAction.mock.lastCall?.[1] as FormData),
    ).toEqual({ householdId: "house-a", accountId: "newer-1", otherAccountId: "older-1" });
    expect(await screen.findByText("Feito.")).toBeDefined();
  });

  it("says on the row why it was not saved", async () => {
    actions.askAgainAboutAccountsAction.mockResolvedValue({
      status: "error",
      message: t.repeated.changed,
    });
    renderAnswers([pair("1")]);

    await press();

    expect(within(await screen.findByRole("alert")).getByText(t.repeated.changed)).toBeDefined();
  });

  it("moves the focus to the heading when the answered row goes, then to the page title", () => {
    const page = (pairs: RepeatedPair[]) => (
      <main>
        <h1>Contas</h1>
        <SeparateAnswers householdId="house-a" pairs={pairs} />
      </main>
    );
    const { rerender } = render(page([pair("1"), pair("2")]));
    screen.getByRole("button", { name: NAMED }).focus();

    rerender(page([pair("2")]));
    expect(document.activeElement?.textContent).toBe(t.repeated.answeredTitle);

    screen.getByRole("button").focus();
    rerender(page([]));
    expect(document.activeElement?.textContent).toBe("Contas");
  });

  it("leaves the focus where it is when a row goes for another reason", () => {
    const { rerender } = render(
      <SeparateAnswers householdId="house-a" pairs={[pair("1"), pair("2")]} />,
    );
    const kept = screen.getByRole("button", { name: NAMED });
    kept.focus();

    rerender(<SeparateAnswers householdId="house-a" pairs={[pair("1")]} />);

    expect(document.activeElement).toBe(kept);
  });
});
