// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { interpolate } from "@/lib/interpolate";

import { t } from "../strings";

vi.mock("../actions", () => ({
  categorizeTransactionAction: vi.fn(),
  resetTransactionCategoryAction: vi.fn(),
  setTransferMarkAction: vi.fn(),
  clearTransferMarkAction: vi.fn(),
  undoLinkAction: vi.fn(),
}));

import {
  CategorizeTransactionDialog,
  type CategorizableRow,
  type SubcategoryOptionGroup,
} from "./categorize-transaction-dialog";

afterEach(() => {
  cleanup();
});

const transaction: CategorizableRow = {
  id: "tx-1",
  description: "PIX ENVIADO CONDOMINIO",
  amountLabel: "R$ 100,00",
  type: "debit",
  subcategoryValue: null,
  isCategorized: false,
  isManual: false,
  isInternalTransfer: false,
  hasTransferMark: false,
  suggestedPattern: "PIX ENVIADO CONDOMINIO",
  ruleAmountLabel: "R$ 100,00",
  link: null,
};

const groups: SubcategoryOptionGroup[] = [
  { label: "Moradia", options: [{ value: "product:housing.condo", label: "Condomínio" }] },
  { label: "Alimentação", options: [{ value: "product:food.groceries", label: "Mercado" }] },
];

function openDialog() {
  fireEvent.click(
    screen.getByRole("button", {
      name: interpolate(t.categorize.actionFor, "{description}", transaction.description),
    }),
  );
}

describe("CategorizeTransactionDialog", () => {
  it("opens and shows the subcategory options grouped by category", async () => {
    render(<CategorizeTransactionDialog transaction={transaction} groups={groups} />);

    openDialog();
    expect(await screen.findByRole("dialog")).not.toBeNull();

    fireEvent.click(screen.getByRole("combobox", { name: t.categorize.label }));

    expect(await screen.findByText("Moradia")).not.toBeNull();
    expect(screen.getByText("Condomínio")).not.toBeNull();
    expect(screen.getByText("Alimentação")).not.toBeNull();
    expect(screen.getByText("Mercado")).not.toBeNull();
  });

  it("reveals the pattern input prefilled with the suggested pattern once 'criar regra' is checked", async () => {
    render(<CategorizeTransactionDialog transaction={transaction} groups={groups} />);

    openDialog();
    await screen.findByRole("dialog");

    expect(screen.queryByLabelText(t.categorize.patternLabel)).toBeNull();

    fireEvent.click(screen.getByRole("checkbox"));

    const patternInput = await screen.findByLabelText<HTMLInputElement>(t.categorize.patternLabel);
    expect(patternInput.value).toBe(transaction.suggestedPattern);
  });

  it("offers to bind the rule to the transaction's amount, unticked, once the rule is asked for", async () => {
    render(<CategorizeTransactionDialog transaction={transaction} groups={groups} />);

    openDialog();
    const dialog = await screen.findByRole("dialog");
    const onlyThisAmount = interpolate(t.rules.onlyThisAmount, "{amount}", "R$ 100,00");

    expect(screen.queryByRole("checkbox", { name: onlyThisAmount })).toBeNull();

    fireEvent.click(screen.getByRole("checkbox", { name: t.categorize.createRule }));

    const checkbox = screen.getByRole("checkbox", { name: onlyThisAmount });
    expect(checkbox.getAttribute("aria-checked")).toBe("false");
    const form = dialog.querySelector("form");
    if (!form) throw new Error("form missing");
    expect(new FormData(form).get("onlyThisAmount")).toBeNull();

    fireEvent.click(checkbox);

    expect(new FormData(form).get("onlyThisAmount")).toBe("on");
  });

  it("does not offer the amount for a transaction of zero", async () => {
    render(
      <CategorizeTransactionDialog
        transaction={{ ...transaction, ruleAmountLabel: null }}
        groups={groups}
      />,
    );

    openDialog();
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("checkbox", { name: t.categorize.createRule }));

    await screen.findByLabelText(t.categorize.patternLabel);
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  });

  it("offers to mark a transaction that is not an internal transfer as one, with no automatic-detection link", async () => {
    render(<CategorizeTransactionDialog transaction={transaction} groups={groups} />);
    openDialog();

    expect(await screen.findByRole("button", { name: t.categorize.transfer.mark })).not.toBeNull();
    expect(screen.queryByRole("button", { name: t.categorize.transfer.unmark })).toBeNull();
    expect(
      screen.queryByRole("button", { name: t.categorize.transfer.backToAutomatic }),
    ).toBeNull();
  });

  it("offers to unmark an internal transfer and to go back to automatic detection once it carries a mark", async () => {
    render(
      <CategorizeTransactionDialog
        transaction={{ ...transaction, isInternalTransfer: true, hasTransferMark: true }}
        groups={groups}
      />,
    );
    openDialog();

    expect(
      await screen.findByRole("button", { name: t.categorize.transfer.unmark }),
    ).not.toBeNull();
    expect(screen.queryByRole("button", { name: t.categorize.transfer.mark })).toBeNull();
    expect(
      screen.getByRole("button", { name: t.categorize.transfer.backToAutomatic }),
    ).not.toBeNull();
  });

  it("shows the category reset and the transfer's own back-to-detection action distinctly when both a manual choice and a mark exist", async () => {
    render(
      <CategorizeTransactionDialog
        transaction={{
          ...transaction,
          isManual: true,
          isInternalTransfer: true,
          hasTransferMark: true,
        }}
        groups={groups}
      />,
    );
    openDialog();

    const resetButton = await screen.findByRole("button", { name: t.categorize.resetAction });
    const transferBackButton = screen.getByRole("button", {
      name: t.categorize.transfer.backToAutomatic,
    });
    expect(resetButton).not.toBe(transferBackButton);
    expect(resetButton.textContent).not.toBe(transferBackButton.textContent);
    expect(screen.getByRole("button", { name: t.categorize.transfer.unmark })).not.toBeNull();
    expect(screen.getByText(t.categorize.transfer.sectionLabel)).not.toBeNull();
  });

  it("offers to unmark a detected pair even without a mark of its own, but not the automatic-detection link", async () => {
    render(
      <CategorizeTransactionDialog
        transaction={{ ...transaction, isInternalTransfer: true, hasTransferMark: false }}
        groups={groups}
      />,
    );
    openDialog();

    expect(
      await screen.findByRole("button", { name: t.categorize.transfer.unmark }),
    ).not.toBeNull();
    expect(
      screen.queryByRole("button", { name: t.categorize.transfer.backToAutomatic }),
    ).toBeNull();
  });

  it("shows the linked counterpart and offers to undo the link, only when one is linked", async () => {
    render(
      <CategorizeTransactionDialog
        transaction={{
          ...transaction,
          link: {
            kind: "funding",
            description: "RESGATE RDB",
            amountLabel: "R$ 100,00",
            dateLabel: "15/09/2026",
            ariaLabel: "Vinculada a RESGATE RDB, R$ 100,00, 15/09/2026",
          },
        }}
        groups={groups}
      />,
    );
    openDialog();

    expect(await screen.findByText(t.categorize.link.sectionLabel)).not.toBeNull();
    expect(screen.getByText("RESGATE RDB · R$ 100,00 · 15/09/2026")).not.toBeNull();
    expect(screen.getByRole("button", { name: t.categorize.link.undo })).not.toBeNull();
  });

  it("shows no linked-counterpart section for a transaction with no link", async () => {
    render(<CategorizeTransactionDialog transaction={transaction} groups={groups} />);
    openDialog();

    await screen.findByRole("dialog");
    expect(screen.queryByText(t.categorize.link.sectionLabel)).toBeNull();
  });

  it("offers only to undo the link on an offset-linked row, with no category form", async () => {
    render(
      <CategorizeTransactionDialog
        transaction={{
          ...transaction,
          isManual: true,
          hasTransferMark: true,
          link: {
            kind: "offset",
            description: "PIX RECEBIDO CICLANO",
            amountLabel: "R$ 100,00",
            dateLabel: "15/09/2026",
            ariaLabel: "Vinculada a PIX RECEBIDO CICLANO, R$ 100,00, 15/09/2026",
          },
        }}
        groups={groups}
      />,
    );
    openDialog();

    expect(
      await screen.findByRole("dialog", { name: t.categorize.link.sectionLabel }),
    ).not.toBeNull();
    expect(screen.getByText("PIX RECEBIDO CICLANO · R$ 100,00 · 15/09/2026")).not.toBeNull();
    expect(screen.getByText(t.categorize.link.blocked)).not.toBeNull();
    expect(screen.getByRole("button", { name: t.categorize.cancel })).not.toBeNull();
    expect(screen.getByRole("button", { name: t.categorize.link.undo })).not.toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: t.categorize.submit })).toBeNull();
    expect(screen.queryByRole("button", { name: t.categorize.resetAction })).toBeNull();
    expect(screen.queryByText(t.categorize.transfer.sectionLabel)).toBeNull();
    expect(screen.queryByRole("button", { name: t.categorize.transfer.mark })).toBeNull();
    expect(
      screen.queryByRole("button", { name: t.categorize.transfer.backToAutomatic }),
    ).toBeNull();
  });

  it("keeps the internal-transfer section for a funding-linked row", async () => {
    render(
      <CategorizeTransactionDialog
        transaction={{
          ...transaction,
          link: {
            kind: "funding",
            description: "RESGATE RDB",
            amountLabel: "R$ 100,00",
            dateLabel: "15/09/2026",
            ariaLabel: "Vinculada a RESGATE RDB, R$ 100,00, 15/09/2026",
          },
        }}
        groups={groups}
      />,
    );
    openDialog();

    expect(await screen.findByText(t.categorize.transfer.sectionLabel)).not.toBeNull();
    expect(screen.getByRole("button", { name: t.categorize.transfer.mark })).not.toBeNull();
  });

  it("keeps the internal-transfer section for an unlinked row", async () => {
    render(<CategorizeTransactionDialog transaction={transaction} groups={groups} />);
    openDialog();

    expect(await screen.findByText(t.categorize.transfer.sectionLabel)).not.toBeNull();
    expect(screen.getByRole("button", { name: t.categorize.transfer.mark })).not.toBeNull();
  });

  it("leaves the rule unticked and its text empty and required when there is no proposal", async () => {
    render(
      <CategorizeTransactionDialog
        transaction={{ ...transaction, suggestedPattern: "" }}
        groups={groups}
      />,
    );

    openDialog();
    await screen.findByRole("dialog");
    const createRule = screen.getByRole("checkbox", { name: t.categorize.createRule });
    expect(createRule.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(createRule);

    const patternInput = await screen.findByLabelText<HTMLInputElement>(t.categorize.patternLabel);
    expect(patternInput.value).toBe("");
    expect(patternInput.required).toBe(true);
  });
});

describe("CategorizeTransactionDialog's button", () => {
  it("says Categorizar on a row with no category", () => {
    render(<CategorizeTransactionDialog transaction={transaction} groups={groups} />);

    expect(
      screen.getByRole("button", { name: "Categorizar PIX ENVIADO CONDOMINIO" }).textContent,
    ).toBe("Categorizar");
  });

  it("says Alterar on a row that already has one", () => {
    render(
      <CategorizeTransactionDialog
        transaction={{ ...transaction, isCategorized: true }}
        groups={groups}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Alterar a categoria de PIX ENVIADO CONDOMINIO" })
        .textContent,
    ).toBe("Alterar");
  });
});

it("does not call a row categorized just because the dialog prefills a choice", () => {
  render(
    <CategorizeTransactionDialog
      transaction={{ ...transaction, subcategoryValue: "product:housing.condo" }}
      groups={groups}
    />,
  );

  expect(screen.getByRole("button", { name: "Categorizar PIX ENVIADO CONDOMINIO" })).not.toBeNull();
});
