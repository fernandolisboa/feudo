// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { interpolate } from "@/lib/interpolate";

import { t } from "../strings";

const actions = vi.hoisted(() => ({
  categorizeTransactionAction: vi.fn(),
  resetTransactionCategoryAction: vi.fn(),
  setTransferMarkAction: vi.fn(),
  clearTransferMarkAction: vi.fn(),
  undoLinkAction: vi.fn(),
}));

vi.mock("../actions", () => actions);

import {
  CategorizeTransactionDialog,
  type CategorizableRow,
  type SubcategoryOptionGroup,
} from "./categorize-transaction-dialog";

afterEach(() => {
  cleanup();
  Object.values(actions).forEach((action) => action.mockReset());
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
    render(
      <CategorizeTransactionDialog
        householdId="household-1"
        transaction={transaction}
        groups={groups}
      />,
    );

    openDialog();
    expect(await screen.findByRole("dialog")).not.toBeNull();

    fireEvent.click(screen.getByRole("combobox", { name: t.categorize.label }));

    expect(await screen.findByText("Moradia")).not.toBeNull();
    expect(screen.getByText("Condomínio")).not.toBeNull();
    expect(screen.getByText("Alimentação")).not.toBeNull();
    expect(screen.getByText("Mercado")).not.toBeNull();
  });

  it("reveals the pattern input prefilled with the suggested pattern once 'criar regra' is checked", async () => {
    render(
      <CategorizeTransactionDialog
        householdId="household-1"
        transaction={transaction}
        groups={groups}
      />,
    );

    openDialog();
    await screen.findByRole("dialog");

    expect(screen.queryByLabelText(t.categorize.patternLabel)).toBeNull();

    fireEvent.click(screen.getByRole("checkbox"));

    const patternInput = await screen.findByLabelText<HTMLInputElement>(t.categorize.patternLabel);
    expect(patternInput.value).toBe(transaction.suggestedPattern);
  });

  it("offers to bind the rule to the transaction's amount, unticked, once the rule is asked for", async () => {
    render(
      <CategorizeTransactionDialog
        householdId="household-1"
        transaction={transaction}
        groups={groups}
      />,
    );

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
        householdId="household-1"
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
    render(
      <CategorizeTransactionDialog
        householdId="household-1"
        transaction={transaction}
        groups={groups}
      />,
    );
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
        householdId="household-1"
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
        householdId="household-1"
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
        householdId="household-1"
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
        householdId="household-1"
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
    render(
      <CategorizeTransactionDialog
        householdId="household-1"
        transaction={transaction}
        groups={groups}
      />,
    );
    openDialog();

    await screen.findByRole("dialog");
    expect(screen.queryByText(t.categorize.link.sectionLabel)).toBeNull();
  });

  it("offers only to undo the link on an offset-linked row, with no category form", async () => {
    render(
      <CategorizeTransactionDialog
        householdId="household-1"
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
    expect(
      screen.getByText("Vinculada a PIX RECEBIDO CICLANO, R$ 100,00, 15/09/2026"),
    ).not.toBeNull();
    expect(screen.queryByText("PIX RECEBIDO CICLANO · R$ 100,00 · 15/09/2026")).toBeNull();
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

  it("undoes the link from the offset-linked dialog's footer", async () => {
    actions.undoLinkAction.mockResolvedValue({ status: "success", message: "ok" });
    render(
      <CategorizeTransactionDialog
        householdId="household-1"
        transaction={{
          ...transaction,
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

    fireEvent.click(await screen.findByRole("button", { name: t.categorize.link.undo }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    const data: unknown = actions.undoLinkAction.mock.calls[0]?.[1];
    expect(data instanceof FormData ? data.get("transactionId") : null).toBe(transaction.id);
  });

  it("keeps the internal-transfer section for a funding-linked row", async () => {
    render(
      <CategorizeTransactionDialog
        householdId="household-1"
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
    render(
      <CategorizeTransactionDialog
        householdId="household-1"
        transaction={transaction}
        groups={groups}
      />,
    );
    openDialog();

    expect(await screen.findByText(t.categorize.transfer.sectionLabel)).not.toBeNull();
    expect(screen.getByRole("button", { name: t.categorize.transfer.mark })).not.toBeNull();
  });

  it("leaves the rule unticked and its text empty and required when there is no proposal", async () => {
    render(
      <CategorizeTransactionDialog
        householdId="household-1"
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
    render(
      <CategorizeTransactionDialog
        householdId="household-1"
        transaction={transaction}
        groups={groups}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Categorizar PIX ENVIADO CONDOMINIO" }).textContent,
    ).toBe("Categorizar");
  });

  it("says Alterar on a row that already has one", () => {
    render(
      <CategorizeTransactionDialog
        householdId="household-1"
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
      householdId="household-1"
      transaction={{ ...transaction, subcategoryValue: "product:housing.condo" }}
      groups={groups}
    />,
  );

  expect(screen.getByRole("button", { name: "Categorizar PIX ENVIADO CONDOMINIO" })).not.toBeNull();
});

const ONLY_THIS_AMOUNT = interpolate(t.rules.onlyThisAmount, "{amount}", "R$ 100,00");
const FAILURE = { status: "error", message: "Não deu certo." };

async function chooseCategory(label: string) {
  fireEvent.click(screen.getByRole("combobox", { name: t.categorize.label }));
  const option = await screen.findByRole("option", { name: label });
  fireEvent.pointerDown(option, { pointerType: "mouse" });
  fireEvent.click(option);
}

function submittedData(call: number): FormData {
  const data: unknown = actions.categorizeTransactionAction.mock.calls[call]?.[1];
  if (!(data instanceof FormData)) throw new Error("no form data");
  return data;
}

async function failOnce() {
  actions.categorizeTransactionAction.mockResolvedValue(FAILURE);
  render(
    <CategorizeTransactionDialog
      householdId="household-1"
      transaction={transaction}
      groups={groups}
    />,
  );
  openDialog();
  await screen.findByRole("dialog");
  await chooseCategory("Mercado");
  fireEvent.click(screen.getByRole("checkbox", { name: t.categorize.createRule }));
  fireEvent.click(screen.getByRole("checkbox", { name: ONLY_THIS_AMOUNT }));
  fireEvent.change(screen.getByLabelText(t.categorize.patternLabel), {
    target: { value: "CONDOMINIO EXEMPLO" },
  });
  fireEvent.click(screen.getByRole("button", { name: t.categorize.submit }));
  await screen.findByRole("alert");
}

describe("CategorizeTransactionDialog after an error", () => {
  it("sends the same rule, amount binding, text and category again on retry", async () => {
    await failOnce();
    await waitFor(() => {
      expect(
        screen.getByRole<HTMLButtonElement>("button", { name: t.categorize.submit }).disabled,
      ).toBe(false);
    });

    fireEvent.click(screen.getByRole("button", { name: t.categorize.submit }));

    await waitFor(() => {
      expect(actions.categorizeTransactionAction).toHaveBeenCalledTimes(2);
    });
    const retry = submittedData(1);
    expect(retry.get("householdId")).toBe("household-1");
    expect(retry.get("createRule")).toBe("on");
    expect(retry.get("onlyThisAmount")).toBe("on");
    expect(retry.get("pattern")).toBe("CONDOMINIO EXEMPLO");
    expect(retry.get("subcategory")).toBe("product:food.groceries");
  });

  it("reopens clean: no error, no rule, the proposed text and the original category", async () => {
    await failOnce();

    fireEvent.click(screen.getByRole("button", { name: t.categorize.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    openDialog();
    const dialog = await screen.findByRole("dialog");

    expect(screen.queryByRole("alert")).toBeNull();
    const createRule = screen.getByRole("checkbox", { name: t.categorize.createRule });
    expect(createRule.getAttribute("aria-checked")).toBe("false");
    expect(dialog.querySelector<HTMLInputElement>('input[name="subcategory"]')?.value).toBe("");
    fireEvent.click(createRule);
    expect(screen.getByLabelText<HTMLInputElement>(t.categorize.patternLabel).value).toBe(
      transaction.suggestedPattern,
    );
  });

  it("shows the error of the last attempt only", async () => {
    await failOnce();
    actions.setTransferMarkAction.mockResolvedValue({ status: "error", message: "Outra falha." });

    fireEvent.click(screen.getByRole("button", { name: t.categorize.transfer.mark }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe("Outra falha.");
    });
  });
});

describe("CategorizeTransactionDialog's layout", () => {
  const full: CategorizableRow = { ...transaction, isManual: true, hasTransferMark: true };

  it("ends in the footer, after the category form and the secondary actions", async () => {
    render(
      <CategorizeTransactionDialog householdId="household-1" transaction={full} groups={groups} />,
    );
    openDialog();
    const dialog = await screen.findByRole("dialog");

    const footer = dialog.querySelector('[data-slot="dialog-footer"]');
    if (!footer) throw new Error("footer missing");
    const reset = screen.getByRole("button", { name: t.categorize.resetAction });
    expect(reset.compareDocumentPosition(footer)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(within(footer as HTMLElement).getAllByRole("button")).toHaveLength(2);
  });

  it("saves the category when Enter submits from the pattern field", async () => {
    actions.categorizeTransactionAction.mockResolvedValue(FAILURE);
    render(
      <CategorizeTransactionDialog householdId="household-1" transaction={full} groups={groups} />,
    );
    openDialog();
    await screen.findByRole("dialog");
    await chooseCategory("Mercado");
    fireEvent.click(screen.getByRole("checkbox", { name: t.categorize.createRule }));
    const form = screen.getByLabelText<HTMLInputElement>(t.categorize.patternLabel).form;

    const defaultButton = Array.from(form?.elements ?? []).find(
      (element) => element instanceof HTMLButtonElement && element.type === "submit",
    );
    expect(defaultButton?.textContent).toBe(t.categorize.submit);
    form?.requestSubmit();

    await waitFor(() => {
      expect(actions.categorizeTransactionAction).toHaveBeenCalledTimes(1);
    });
  });

  it("disables every action while one runs", async () => {
    let finish: (state: unknown) => void = () => undefined;
    actions.resetTransactionCategoryAction.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(
      <CategorizeTransactionDialog householdId="household-1" transaction={full} groups={groups} />,
    );
    openDialog();
    await screen.findByRole("dialog");

    fireEvent.click(screen.getByRole("button", { name: t.categorize.resetAction }));

    await waitFor(() => {
      for (const name of [
        t.categorize.submit,
        t.categorize.cancel,
        t.categorize.resetAction,
        t.categorize.transfer.mark,
        t.categorize.transfer.backToAutomatic,
      ]) {
        expect(screen.getByRole<HTMLButtonElement>("button", { name }).disabled).toBe(true);
      }
    });
    await act(() => {
      finish({ status: "idle" });
      return Promise.resolve();
    });
  });

  it("closes once an action succeeds", async () => {
    actions.clearTransferMarkAction.mockResolvedValue({ status: "success", message: "ok" });
    render(
      <CategorizeTransactionDialog householdId="household-1" transaction={full} groups={groups} />,
    );
    openDialog();
    await screen.findByRole("dialog");

    fireEvent.click(screen.getByRole("button", { name: t.categorize.transfer.backToAutomatic }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});

function tryToDismiss() {
  const dialog = screen.getByRole("dialog");
  fireEvent.keyDown(dialog, { key: "Escape" });
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  const backdrop = document.querySelector('[data-slot="dialog-overlay"]');
  if (!backdrop) throw new Error("backdrop missing");
  fireEvent.pointerDown(backdrop, { pointerType: "mouse" });
  fireEvent.mouseDown(backdrop);
  fireEvent.click(backdrop);
  fireEvent.click(screen.getByRole("button", { name: t.categorize.cancel }));
}

describe("CategorizeTransactionDialog while an action is pending", () => {
  async function startPending() {
    let finish: (state: unknown) => void = () => undefined;
    actions.setTransferMarkAction.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(
      <CategorizeTransactionDialog
        householdId="household-1"
        transaction={transaction}
        groups={groups}
      />,
    );
    openDialog();
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: t.categorize.transfer.mark }));
    await waitFor(() => {
      expect(
        screen.getByRole<HTMLButtonElement>("button", { name: t.categorize.submit }).disabled,
      ).toBe(true);
    });
    return async (state: unknown) => {
      await act(() => {
        finish(state);
        return Promise.resolve();
      });
    };
  }

  it("stays open through Esc, the X, an outside click and Cancelar, and shows the error", async () => {
    const finish = await startPending();

    tryToDismiss();
    expect(screen.queryByRole("dialog")).not.toBeNull();

    await finish({ status: "error", message: "Não deu certo." });
    expect(screen.getByRole("alert").textContent).toBe("Não deu certo.");

    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("still closes when the action succeeds", async () => {
    const finish = await startPending();

    await finish({ status: "success", message: "ok" });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});
