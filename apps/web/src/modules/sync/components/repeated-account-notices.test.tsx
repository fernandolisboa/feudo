// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Announcements } from "@/ui/toast";

import { t } from "../strings";

const actions = vi.hoisted(() => ({
  mergeRepeatedAccountsAction: vi.fn(),
  separateAccountsAction: vi.fn(),
}));

vi.mock("../actions", () => actions);

import type { RepeatedPair } from "../repeated-accounts";
import { RepeatedAccountNotices } from "./repeated-account-notices";

afterEach(() => {
  cleanup();
  for (const action of Object.values(actions)) {
    action.mockReset();
  }
});

const pair = (suffix: string): RepeatedPair => ({
  older: {
    accountId: `older-${suffix}`,
    accountName: `Conjunta ${suffix}`,
    institutionName: "Itaú",
    personName: "Ana",
    isOwn: true,
    type: "checking",
    balanceCentavos: 123_456,
    currency: "BRL",
    dueDate: null,
  },
  newer: {
    accountId: `newer-${suffix}`,
    accountName: `Conjunta ${suffix}`,
    institutionName: "Inter",
    personName: "Bia",
    isOwn: false,
    type: "checking",
    balanceCentavos: 123_400,
    currency: "BRL",
    dueDate: null,
  },
});

const renderNotices = (pairs: RepeatedPair[]) =>
  render(
    <Announcements>
      <RepeatedAccountNotices householdId="house-a" pairs={pairs} />
    </Announcements>,
  );

const press = (name: string) =>
  act(async () => {
    fireEvent.click(await screen.findByRole("button", { name }));
  });

describe("RepeatedAccountNotices", () => {
  it("asks about each pair, naming whose copies they are and where", () => {
    renderNotices([pair("1"), pair("2")]);

    expect(
      screen.getByText(
        "Conjunta 1 (Bia, Inter, saldo R$ 1.234,00) e Conjunta 1 (Ana, Itaú, saldo R$ 1.234,56) parecem ser a mesma conta. Se forem, ela está contando duas vezes.",
      ),
    ).toBeDefined();
    expect(screen.getAllByRole("button", { name: t.repeated.same })).toHaveLength(2);
    expect(
      screen.getAllByRole("button", { name: t.repeated.separate, description: /Conjunta 2/ }),
    ).toHaveLength(1);
  });

  it.each([
    [
      { type: "investment", balanceCentavos: 500_040, dueDate: "2027-09-02" } as const,
      "saldo R$ 5.000,40, vence em 02/09/2027",
    ],
    [{ type: "credit_card", balanceCentavos: 8_990 } as const, "limite usado R$ 89,90"],
    [{ type: "credit_card", balanceCentavos: -500 } as const, "saldo R$ 5,00"],
  ])("tells look-alikes apart by what %o holds", (held, shown) => {
    const { older, newer } = pair("1");
    renderNotices([{ older, newer: { ...newer, ...held } }]);

    expect(
      screen.getByText(new RegExp(`\\(Bia, Inter, ${shown.replace("$", "\\$")}\\) e`)),
    ).toBeDefined();
  });

  it.each([
    [t.repeated.same, actions.mergeRepeatedAccountsAction],
    [t.repeated.separate, actions.separateAccountsAction],
  ])("sends the pair with the answer %s and announces it", async (answer, action) => {
    action.mockResolvedValue({ status: "success", message: "Feito." });
    renderNotices([pair("1")]);

    await press(answer);

    expect(action).toHaveBeenCalledOnce();
    expect(Object.fromEntries(action.mock.lastCall?.[1] as FormData)).toEqual({
      householdId: "house-a",
      accountId: "newer-1",
      otherAccountId: "older-1",
    });
    expect(await screen.findByText("Feito.")).toBeDefined();
  });

  it("holds both answers while one is being saved", async () => {
    const saving = Promise.withResolvers<unknown>();
    actions.mergeRepeatedAccountsAction.mockReturnValue(saving.promise);
    renderNotices([pair("1")]);

    await press(t.repeated.same);

    const buttons = ["Salvando…", t.repeated.separate].map((name) =>
      screen.getByRole("button", { name }),
    );
    expect(buttons.map((button) => button.getAttribute("aria-disabled"))).toEqual(["true", "true"]);
    await press(t.repeated.separate);
    expect(actions.separateAccountsAction).not.toHaveBeenCalled();
    await act(async () => {
      saving.resolve({ status: "success", message: "Feito." });
      await saving.promise;
    });
  });

  it("says in the notice why an answer was not saved", async () => {
    actions.separateAccountsAction.mockResolvedValue({
      status: "error",
      message: t.repeated.changed,
    });
    renderNotices([pair("1")]);

    await press(t.repeated.separate);

    expect(within(await screen.findByRole("alert")).getByText(t.repeated.changed)).toBeDefined();
  });
});
