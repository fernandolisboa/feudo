// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../actions", () => ({
  confirmAllLinksAction: vi.fn(),
  confirmLinkAction: vi.fn(),
  dismissLinkAction: vi.fn(),
}));

import { interpolate } from "@/lib/interpolate";
import type { LinkSuggestionRow } from "../link-suggestions-page-props";
import { ROUTES } from "@/lib/routes";
import { t } from "../strings";
import { MAX_CONFIRM_ALL_LINKS_PAIRS } from "../validation";
import { TransactionLinksView } from "./transaction-links-view";

afterEach(() => {
  cleanup();
});

function formField(data: FormData, name: string): string {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

function suggestion(overrides: Partial<LinkSuggestionRow> = {}): LinkSuggestionRow {
  return {
    debitTransactionId: "debit-1",
    creditTransactionId: "credit-1",
    kind: "offset",
    dateLabel: "10/09/2026",
    amountLabel: "R$ 150,00",
    accountLabel: "Banco Fixture · Conta corrente",
    debitDescription: "PIX ENVIADO FULANO",
    creditDescription: "PIX RECEBIDO CICLANO",
    kindLabel: t.links.kind.offset,
    ...overrides,
  };
}

describe("TransactionLinksView", () => {
  it("shows the page header with the zero-state title and no table, with no suggestions", () => {
    render(<TransactionLinksView hasAccounts items={[]} pendingCount={0} />);

    expect(screen.getByText(t.links.overline)).toBeTruthy();
    expect(screen.getByRole("heading", { name: t.links.title.none })).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("puts Vincular and Não é vínculo side by side in the card's footer", () => {
    render(<TransactionLinksView hasAccounts items={[suggestion()]} pendingCount={1} />);

    const [confirm] = screen.getAllByRole("button", { name: /Vincular|não é vínculo/i });
    const cell = confirm?.closest("td");
    expect(cell?.dataset.card).toBe("footer");
    const buttons = cell?.firstElementChild?.className.split(" ") ?? [];
    expect(buttons).toContain("justify-end");
    expect(buttons).not.toContain("flex-col");
  });

  it("titles the header with the pending count", () => {
    const items = [suggestion()];
    render(<TransactionLinksView hasAccounts items={items} pendingCount={1} />);

    expect(screen.getByRole("heading", { name: t.links.title.one })).toBeTruthy();
  });

  it("lists a suggestion's date, amount, account, both descriptions and kind in words, with Vincular and Não é vínculo", () => {
    const item = suggestion();
    render(<TransactionLinksView hasAccounts items={[item]} pendingCount={1} />);

    expect(screen.getByText(item.dateLabel)).toBeTruthy();
    expect(screen.getByText(item.amountLabel)).toBeTruthy();
    expect(screen.getByText(item.accountLabel)).toBeTruthy();
    expect(screen.getByText(item.debitDescription)).toBeTruthy();
    expect(screen.getByText(item.creditDescription)).toBeTruthy();
    expect(screen.getByText(t.links.kind.offset)).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: interpolate(
          interpolate(t.links.confirmFor, "{description}", item.debitDescription),
          "{counterpartDescription}",
          item.creditDescription,
        ),
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: interpolate(
          interpolate(t.links.dismissFor, "{description}", item.debitDescription),
          "{counterpartDescription}",
          item.creditDescription,
        ),
      }),
    ).toBeTruthy();
  });

  it("offers one Vincular todos action per kind only when there is more than one of that kind", () => {
    const items = [
      suggestion({ debitTransactionId: "d1", creditTransactionId: "c1", kind: "offset" }),
      suggestion({ debitTransactionId: "d2", creditTransactionId: "c2", kind: "offset" }),
      suggestion({
        debitTransactionId: "d3",
        creditTransactionId: "c3",
        kind: "funding",
        kindLabel: t.links.kind.funding,
      }),
    ];
    render(<TransactionLinksView hasAccounts items={items} pendingCount={items.length} />);

    expect(
      screen.getByRole("button", {
        name: interpolate(t.links.confirmAllOffset, "{count}", "2"),
      }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: interpolate(t.links.confirmAllFunding, "{count}", "1"),
      }),
    ).toBeNull();
  });

  it("sends exactly the ids of the kind's displayed rows, matching the button's own count", () => {
    const items = [
      suggestion({ debitTransactionId: "d1", creditTransactionId: "c1", kind: "offset" }),
      suggestion({ debitTransactionId: "d2", creditTransactionId: "c2", kind: "offset" }),
      suggestion({
        debitTransactionId: "d3",
        creditTransactionId: "c3",
        kind: "funding",
        kindLabel: t.links.kind.funding,
      }),
      suggestion({
        debitTransactionId: "d4",
        creditTransactionId: "c4",
        kind: "funding",
        kindLabel: t.links.kind.funding,
      }),
    ];
    render(<TransactionLinksView hasAccounts items={items} pendingCount={items.length} />);

    const offsetButton = screen.getByRole("button", {
      name: interpolate(t.links.confirmAllOffset, "{count}", "2"),
    });
    const offsetForm = offsetButton.closest("form");
    if (!offsetForm) throw new Error("form missing");
    const offsetData = new FormData(offsetForm);
    expect(offsetData.get("debitTransactionIds")).toBe("d1,d2");
    expect(offsetData.get("creditTransactionIds")).toBe("c1,c2");

    const fundingButton = screen.getByRole("button", {
      name: interpolate(t.links.confirmAllFunding, "{count}", "2"),
    });
    const fundingForm = fundingButton.closest("form");
    if (!fundingForm) throw new Error("form missing");
    const fundingData = new FormData(fundingForm);
    expect(fundingData.get("debitTransactionIds")).toBe("d3,d4");
    expect(fundingData.get("creditTransactionIds")).toBe("c3,c4");
  });

  it("sends every suggested pair of the kind, not only the table's first page, matching the button's count", () => {
    const pageCrossingCount = 25;
    const items = Array.from({ length: pageCrossingCount }, (_unused, index) =>
      suggestion({
        debitTransactionId: `d${String(index)}`,
        creditTransactionId: `c${String(index)}`,
      }),
    );
    render(<TransactionLinksView hasAccounts items={items} pendingCount={items.length} />);

    const button = screen.getByRole("button", {
      name: interpolate(t.links.confirmAllOffset, "{count}", String(pageCrossingCount)),
    });
    const form = button.closest("form");
    if (!form) throw new Error("form missing");
    const data = new FormData(form);
    expect(formField(data, "debitTransactionIds").split(",")).toHaveLength(pageCrossingCount);
    expect(formField(data, "creditTransactionIds").split(",")).toHaveLength(pageCrossingCount);
  });

  it("caps Vincular todos at MAX_CONFIRM_ALL_LINKS_PAIRS, sending exactly that many of the first-displayed pairs", () => {
    const overCapCount = MAX_CONFIRM_ALL_LINKS_PAIRS + 1;
    const items = Array.from({ length: overCapCount }, (_unused, index) =>
      suggestion({
        debitTransactionId: `d${String(index)}`,
        creditTransactionId: `c${String(index)}`,
      }),
    );
    render(<TransactionLinksView hasAccounts items={items} pendingCount={items.length} />);

    const button = screen.getByRole("button", {
      name: interpolate(t.links.confirmAllOffset, "{count}", String(MAX_CONFIRM_ALL_LINKS_PAIRS)),
    });
    const form = button.closest("form");
    if (!form) throw new Error("form missing");
    const data = new FormData(form);
    const debitIds = formField(data, "debitTransactionIds").split(",");
    expect(debitIds).toHaveLength(MAX_CONFIRM_ALL_LINKS_PAIRS);
    expect(debitIds[0]).toBe("d0");
    expect(debitIds.at(-1)).toBe(`d${String(MAX_CONFIRM_ALL_LINKS_PAIRS - 1)}`);
  });
});

describe("TransactionLinksView with nothing to suggest", () => {
  it("says what will appear and leads to the transactions", () => {
    render(<TransactionLinksView hasAccounts items={[]} pendingCount={0} />);

    expect(
      screen.getByText(
        "Quando uma entrada e uma saída do mesmo valor, na mesma conta e no mesmo dia, parecerem ligadas, a sugestão aparece aqui.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver transações" }).getAttribute("href")).toBe(
      ROUTES.transactions,
    );
  });

  it("asks for a bank connection when the household has no account", () => {
    render(<TransactionLinksView hasAccounts={false} items={[]} pendingCount={0} />);

    expect(screen.getByRole("heading", { name: t.guided.noAccountsTitle })).toBeTruthy();
    expect(screen.getByText(t.links.empty.noAccountsBody)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Conectar banco" }).getAttribute("href")).toBe(
      ROUTES.connectBank,
    );
    expect(screen.queryByRole("link", { name: "Ver transações" })).toBeNull();
  });
});
