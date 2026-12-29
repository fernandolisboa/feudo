// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const saveCriterionOverrideActionMock = vi.hoisted(() => vi.fn());
const resolveCriterionOverrideActionMock = vi.hoisted(() => vi.fn());
const saveAccountTypeOverrideActionMock = vi.hoisted(() => vi.fn());
const resolveAccountTypeOverrideActionMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("../actions", () => ({
  saveCriterionOverrideAction: saveCriterionOverrideActionMock,
  resolveCriterionOverrideAction: resolveCriterionOverrideActionMock,
  saveAccountTypeOverrideAction: saveAccountTypeOverrideActionMock,
  resolveAccountTypeOverrideAction: resolveAccountTypeOverrideActionMock,
}));

vi.mock("@/modules/audit", () => ({ recordFinancialDataAccess: vi.fn() }));

import type {
  AccountTypeDetailView,
  BankDetailPageProps,
  CriterionDetailView,
} from "../bank-detail-props";
import { t } from "../strings";
import { BankDetailView } from "./bank-detail-view";

const FEES: CriterionDetailView = {
  criterion: "fees",
  label: "Tarifas",
  help: "quanto custa",
  weightLabel: "Peso: Muito alto · 55% da nota",
  scored: true,
  scoreLabel: "100",
  referenceScoreLabel: "100",
  summary: "Sem tarifa de manutenção de conta.",
  sources: [
    {
      url: "https://www.bcb.gov.br/fis/tarifas",
      linkLabel: "bcb.gov.br",
      label: "fonte primária · consultada em 09/09/2026",
    },
  ],
  review: { label: "Revisado em 09/09/2026", stale: false },
  referenceReviewedAt: "2026-09-09",
  override: null,
  formDefaults: { score: 100, note: "", sourceUrl: "" },
};

const JOINT: AccountTypeDetailView = {
  type: "joint",
  label: "Conta conjunta",
  statusLabel: "Tem",
  referenceStatusLabel: "Não tem",
  condition: "só no Ultravioleta",
  summary: "Saldo Compartilhado no Ultravioleta.",
  sources: [],
  review: { label: "Revisado em 13/10/2026", stale: false },
  referenceReviewedAt: "2026-11-01",
  override: {
    statusLabel: "Tem",
    summary: "A casa mudou para Tem em 14/10/2026: só no Ultravioleta.",
    sourceUrl: "https://nubank.com.br/ultravioleta",
    outdatedHint: "O Feudo revisou Conta conjunta em 01/11/2026, depois da alteração de vocês.",
  },
  formDefaults: {
    offered: true,
    note: "só no Ultravioleta.",
    sourceUrl: "https://nubank.com.br/ultravioleta",
  },
};

const open = (name: string): HTMLElement => {
  const block = screen.getByRole("listitem", { name });
  fireEvent.click(within(block).getByRole("button", { name: new RegExp(`^${name}`) }));
  return block;
};

function buildProps(overrides: Partial<BankDetailPageProps> = {}): BankDetailPageProps {
  return {
    householdId: "h-1",
    institutionId: "nubank",
    name: "Nubank",
    tags: ["vocês já usam"],
    pricing: null,
    unmetLabel: null,
    stats: [
      { label: "Nota", value: "71", meta: "de 100" },
      { label: "Posição", value: "7º", meta: "entre 13 bancos avaliados" },
      { label: "Garantia", value: "FGC", meta: "por conglomerado: NUBANK" },
    ],
    paymentInstitutionNotice: t.detail.paymentInstitution,
    canManage: true,
    criteria: [FEES],
    accountTypes: [JOINT],
    ...overrides,
  };
}

beforeEach(() => {
  saveCriterionOverrideActionMock.mockReset().mockResolvedValue({ status: "idle" });
  resolveCriterionOverrideActionMock
    .mockReset()
    .mockResolvedValue({ status: "success", message: t.override.removed });
  saveAccountTypeOverrideActionMock.mockReset().mockResolvedValue({ status: "idle" });
  resolveAccountTypeOverrideActionMock
    .mockReset()
    .mockResolvedValue({ status: "success", message: t.accountTypes.removed });
});

afterEach(() => {
  cleanup();
});

describe("BankDetailView", () => {
  it("shows the bank's score, place, guarantee and every criterion with its evidence and sources", () => {
    render(<BankDetailView {...buildProps()} />);

    expect(screen.getByRole("heading", { level: 1, name: "Nubank" })).not.toBeNull();
    expect(screen.getByText("71")).not.toBeNull();
    expect(screen.getByText("7º")).not.toBeNull();
    expect(screen.getByText(t.detail.paymentInstitution)).not.toBeNull();
    const fees = open("Tarifas");
    expect(within(fees).getByText("Sem tarifa de manutenção de conta.")).not.toBeNull();
    expect(within(fees).queryByRole("button", { name: /^Fontes/ })).toBeNull();
    expect(within(fees).getByRole("link", { name: "bcb.gov.br" }).getAttribute("href")).toBe(
      "https://www.bcb.gov.br/fis/tarifas",
    );
    expect(within(fees).getByText("Revisado em 09/09/2026")).not.toBeNull();
    expect(screen.getByRole("link", { name: t.detail.back }).getAttribute("href")).toBe("/bancos");
  });

  it("heads the criteria and the account types without a caption beside the title", () => {
    render(<BankDetailView {...buildProps()} />);

    expect(screen.queryByText("o que o Feudo encontrou e onde")).toBeNull();
  });

  it("shows every account type with its status, condition and the household's correction, asking whether to take a newer review", async () => {
    render(<BankDetailView {...buildProps()} />);

    const joint = screen.getByRole("listitem", { name: "Conta conjunta" });
    expect(within(joint).getByText("só no Ultravioleta")).not.toBeNull();
    expect(within(joint).getByText(t.detail.householdScore)).not.toBeNull();
    expect(within(joint).getByText(JOINT.override?.summary ?? "")).not.toBeNull();
    expect(within(joint).getByText(JOINT.override?.outdatedHint ?? "")).not.toBeNull();
    expect(within(joint).getByText(/Resposta do Feudo: Não tem/)).not.toBeNull();

    fireEvent.click(within(joint).getByRole("button", { name: t.detail.keepOwn }));
    await waitFor(() => {
      expect(resolveAccountTypeOverrideActionMock).toHaveBeenCalledWith(
        "h-1",
        "nubank",
        "joint",
        "keepOwn",
        "2026-11-01",
      );
    });
  });

  it("offers to undo an account-type correction that has no newer review", async () => {
    const current = {
      ...JOINT,
      override: JOINT.override && { ...JOINT.override, outdatedHint: null },
    };
    render(<BankDetailView {...buildProps({ accountTypes: [current] })} />);

    const joint = open("Conta conjunta");
    expect(within(joint).queryByRole("button", { name: t.detail.keepOwn })).toBeNull();
    fireEvent.click(within(joint).getByRole("button", { name: t.accountTypes.undo }));
    await waitFor(() => {
      expect(resolveAccountTypeOverrideActionMock).toHaveBeenCalledWith(
        "h-1",
        "nubank",
        "joint",
        "useReference",
        "2026-11-01",
      );
    });
  });

  it("opens the account-type correction form with the current status, note and link fields", async () => {
    render(<BankDetailView {...buildProps({ accountTypes: [{ ...JOINT, override: null }] })} />);

    const joint = open("Conta conjunta");
    fireEvent.click(within(joint).getByRole("button", { name: t.accountTypes.correct }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(t.accountTypes.dialog.note)).not.toBeNull();
    expect(within(dialog).getByText(t.accountTypes.dialog.sourceUrl)).not.toBeNull();
  });

  it("shows a member the data and the corrections without any control to change them", () => {
    render(<BankDetailView {...buildProps({ canManage: false })} />);

    expect(screen.queryByRole("button", { name: t.detail.correct })).toBeNull();
    expect(screen.queryByRole("button", { name: t.accountTypes.correct })).toBeNull();
    expect(screen.queryByRole("button", { name: t.detail.keepOwn })).toBeNull();
    expect(screen.getByText(JOINT.override?.outdatedHint ?? "")).not.toBeNull();
    expect(screen.getByText(t.detail.readOnly)).not.toBeNull();
    expect(screen.getByText(t.accountTypes.readOnly)).not.toBeNull();
  });
});

describe("BankDetailView card and fees", () => {
  const pricing = {
    cardName: "Cartão Exemplo",
    annualFeeLabel: "R$ 828,00 por ano",
    costLabel: "R$ 414,00 por ano",
    waivers: [
      { text: "Metade com R$ 4.000 por mês no cartão", applies: true, note: null },
      {
        text: "De graça com R$ 8.000 por mês no cartão",
        applies: false,
        note: "faltam R$ 1.621 por mês",
      },
    ],
    packageLabel: "R$ 16,00 por mês",
    notes: ["Nota do cartão."],
    summary: "Resumo das tarifas.",
    sources: [{ url: "https://example.com/tarifas", linkLabel: "example.com", label: "fonte" }],
    review: { label: "Revisado em 27/12/2026", stale: false },
  };

  it("shows the card, its fee and waivers for the household, the package, sources and review", () => {
    render(<BankDetailView {...buildProps({ pricing })} />);

    const section = screen
      .getByRole("heading", { name: t.cardCost.detailTitle })
      .closest("section") as HTMLElement;
    for (const text of [
      "Cartão Exemplo",
      "R$ 828,00 por ano",
      "R$ 414,00 por ano",
      "faltam R$ 1.621 por mês",
      "R$ 16,00 por mês",
      "Nota do cartão.",
      "Resumo das tarifas.",
      "Revisado em 27/12/2026",
    ]) {
      expect(within(section).getByText(text)).not.toBeNull();
    }
    expect(within(section).getByText(`${t.cardCost.waiver.applies}:`)).not.toBeNull();
    fireEvent.click(within(section).getByRole("button", { name: /^Fontes \(1\)/ }));
    expect(within(section).getByRole("link", { name: "example.com" })).not.toBeNull();
  });

  it("leaves the section out for a bank without pricing", () => {
    render(<BankDetailView {...buildProps()} />);

    expect(screen.queryByRole("heading", { name: t.cardCost.detailTitle })).toBeNull();
  });
});

describe("BankDetailView disclosures", () => {
  const CURRENT_JOINT: AccountTypeDetailView = {
    ...JOINT,
    override: JOINT.override && { ...JOINT.override, outdatedHint: null },
  };

  it("keeps each block's label, weight and score visible and the rest collapsed", () => {
    render(<BankDetailView {...buildProps()} />);

    const fees = screen.getByRole("listitem", { name: "Tarifas" });
    const heading = within(fees).getByRole("heading", { level: 3 });
    const trigger = within(heading).getByRole("button", { name: /^Tarifas/ });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    for (const text of ["Tarifas", FEES.weightLabel, "100"]) {
      expect(within(trigger).getByText(text)).not.toBeNull();
    }
    expect(within(fees).getByText(FEES.summary).closest("[hidden]")?.getAttribute("hidden")).toBe(
      "until-found",
    );
  });

  it("flags a stale review on the collapsed row", () => {
    const stale = { ...FEES, review: { ...FEES.review, stale: true } };
    render(<BankDetailView {...buildProps({ criteria: [stale] })} />);

    const fees = screen.getByRole("listitem", { name: "Tarifas" });
    const trigger = within(fees).getByRole("button", { name: /^Tarifas/ });
    expect(within(trigger).getByText(t.candidates.stale)).not.toBeNull();
  });

  it("starts open only for a correction waiting on a decision", () => {
    render(<BankDetailView {...buildProps()} />);

    const expanded = (name: string) =>
      screen.getByRole("button", { name: new RegExp(`^${name}`) }).getAttribute("aria-expanded");
    expect(expanded("Conta conjunta")).toBe("true");
    expect(expanded("Tarifas")).toBe("false");
  });

  it.each([
    ["undone", null, () => t.detail.undo, "useReference"],
    ["replaced by the reference", "outdated", () => t.detail.useReference, "useReference"],
    ["kept over a newer review", "outdated", () => t.detail.keepOwn, "keepOwn"],
  ] as const)(
    "resolves a criterion correction and hands focus to its row when it is %s",
    async (_case, hint, buttonName, decision) => {
      const override = {
        scoreLabel: "40",
        summary: "A casa deu 40.",
        sourceUrl: null,
        outdatedHint: hint === null ? null : "O Feudo revisou Tarifas.",
      };
      const shown = (value: CriterionDetailView["override"]) =>
        buildProps({ criteria: [{ ...FEES, override: value }], accountTypes: [] });
      const { rerender } = render(<BankDetailView {...shown(override)} />);
      if (hint === null) open("Tarifas");

      const button = screen.getByRole("button", { name: buttonName() });
      button.focus();
      fireEvent.click(button);

      await waitFor(() => {
        expect(resolveCriterionOverrideActionMock).toHaveBeenCalledWith(
          "h-1",
          "nubank",
          "fees",
          decision,
          "2026-09-09",
        );
      });
      rerender(
        <BankDetailView
          {...shown(decision === "keepOwn" ? { ...override, outdatedHint: null } : null)}
        />,
      );
      await waitFor(() => {
        expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Tarifas/ }));
      });
    },
  );

  it.each([
    ["undone", CURRENT_JOINT, () => t.accountTypes.undo],
    ["kept over a newer review", JOINT, () => t.detail.keepOwn],
  ])("hands focus to the block's row when a correction is %s", async (_case, joint, buttonName) => {
    const { rerender } = render(<BankDetailView {...buildProps({ accountTypes: [joint] })} />);
    if (!joint.override?.outdatedHint) open("Conta conjunta");

    const button = screen.getByRole("button", { name: buttonName() });
    button.focus();
    fireEvent.click(button);
    const next = buttonName() === t.accountTypes.undo ? null : CURRENT_JOINT.override;
    rerender(<BankDetailView {...buildProps({ accountTypes: [{ ...joint, override: next }] })} />);

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Conta conjunta/ }));
    });
  });
});
