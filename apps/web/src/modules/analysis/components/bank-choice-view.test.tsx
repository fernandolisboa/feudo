// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../actions", () => ({ requestAnalysisAction: vi.fn() }));

import { requestAnalysisAction } from "../actions";
import type { BankChoiceState, ReadyBankChoice } from "../bank-choice-props";
import { t } from "../strings";
import { BankChoicePending } from "./bank-choice-pending";
import { BankChoiceView } from "./bank-choice-view";

const PRIMARY = "bg-primary";
const QUOTA = { householdId: "h-1", limit: 3, remaining: 3, inProgress: false };

const READY: ReadyBankChoice = {
  status: "ready",
  choice: {
    bank: { name: "Itaú", href: "/bancos/itau", article: "o" },
    verdict: "É o que melhor combina com vocês.",
    reasons: ["Tem a nota mais alta."],
    counterArgument: "A anuidade cheia é alta.",
    runnerUp: {
      name: "Caixa",
      href: "/bancos/caixa",
      article: "a",
      wouldWinIf: "Se a agência pesasse mais.",
    },
    confirmAtBranch: ["Como cada pessoa movimenta a conta."],
  },
  inputsUsed: [{ key: "profile.saved", label: "Guardado", value: "R$ 10.000,00" }],
  meta: ["Leitura pedida sobre setembro de 2026"],
  readingHref: "/analises?leitura=r-1",
  stale: [],
  quota: QUOTA,
};

const TILE_LABELS = ["Renda média", "Gasto médio no cartão", "Guardado e investido", "Em conta"];

function view(state: BankChoiceState) {
  return render(
    <BankChoiceView
      headline="Para a conta conjunta de vocês, o Itaú."
      profileTiles={[
        { label: TILE_LABELS[0] ?? "", value: "R$ 1,00", meta: null },
        { label: TILE_LABELS[1] ?? "", value: "R$ 2,00", meta: null },
        { label: TILE_LABELS[2] ?? "", value: "R$ 3,00", meta: null },
        { label: TILE_LABELS[3] ?? "", value: "R$ 4,00", meta: null },
      ]}
      state={state}
      pending={<p>pendências</p>}
    />,
  );
}

afterEach(cleanup);

const hrefOf = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

describe("BankChoiceView", () => {
  it("shows the choice, the runner-up, what to confirm and the figures used", () => {
    view(READY);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Para a conta conjunta de vocês, o Itaú.",
    );
    expect(screen.getByText(READY.choice.verdict)).toBeDefined();
    expect(screen.getByRole("heading", { name: t.choice.reasons })).toBeDefined();
    expect(screen.getByRole("heading", { name: t.choice.counterArgument })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Em segundo, a Caixa" })).toBeDefined();
    expect(hrefOf("Caixa")).toBe("/bancos/caixa");
    expect(screen.getByRole("heading", { name: t.choice.confirm })).toBeDefined();
    expect(screen.getByRole("heading", { name: t.panel.inputsUsed })).toBeDefined();
    expect(screen.getByRole("button", { name: t.choice.again }).className).not.toContain(PRIMARY);
  });

  it("steps down one heading level at a time from the page title", () => {
    view(READY);

    for (const name of [
      t.choice.reasons,
      t.choice.counterArgument,
      "Em segundo, a Caixa",
      t.choice.confirm,
    ]) {
      expect(screen.getByRole("heading", { name }).tagName, name).toBe("H2");
    }
    expect(screen.queryAllByRole("heading", { level: 3 })).toEqual([]);
  });

  it("says why the choice is stale, with the button beside it and only once", () => {
    view({ ...READY, stale: [t.choice.stale.month, t.choice.stale.score] });

    const notice = screen.getByText(
      `${t.choice.stale.lead} ${t.choice.stale.month} ${t.choice.stale.score}`,
    );
    const buttons = screen.getAllByRole("button", { name: t.choice.again });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.className).toContain(PRIMARY);
    const reasons = screen.getByRole("heading", { name: t.choice.reasons });
    expect(notice.compareDocumentPosition(reasons) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      (buttons[0]?.compareDocumentPosition(reasons) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it.each<[BankChoiceState, string, string]>([
    [{ status: "no_option" }, t.choice.seeFilter, "/criterios"],
    [{ status: "analyst_off" }, t.off.link, "/configuracoes/ia"],
  ])("leads on from %o, without an analysis button", (state, label, href) => {
    view(state);

    expect(hrefOf(label)).toBe(href);
    expect(screen.queryByRole("button", { name: t.choice.ask })).toBeNull();
  });

  it("shows a household with no account only the header and one primary action", () => {
    const { container } = view({ status: "no_accounts" });

    const connect = screen.getByRole("link", { name: t.choice.connect });
    expect(connect.getAttribute("href")).toBe("/conectar-banco");
    expect(connect.className).toContain(PRIMARY);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByText("pendências")).toBeNull();
    for (const label of TILE_LABELS) expect(screen.queryByText(label)).toBeNull();
    expect(container.querySelector('[data-tour="choice.answer"]')).not.toBeNull();
    expect(container.querySelector('[data-tour="choice.profile"]')).toBeNull();
    expect(container.querySelector('[data-tour="choice.pending"]')).toBeNull();
  });

  it("names the month from which an analysis is possible, with no button", () => {
    view({ status: "too_little_data", fromMonthLabel: "outubro de 2026" });

    expect(screen.getByText(/quando outubro de 2026 terminar/)).toBeDefined();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers the analysis when there is no choice yet", () => {
    view({ status: "not_yet", droppedBank: null, quota: QUOTA });

    expect(screen.getByText(t.choice.notYet)).toBeDefined();
    const ask = screen.getByRole("button", { name: t.choice.ask });
    expect(ask.className).toContain(PRIMARY);
    const quota = screen.getByText(/3 de 3/);
    expect(ask.compareDocumentPosition(quota) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("sends the household of its quota when asking for a reading", async () => {
    vi.mocked(requestAnalysisAction).mockResolvedValue({ status: "idle" });
    view(READY);

    fireEvent.click(screen.getByRole("button", { name: t.choice.again }));

    await waitFor(() => {
      expect(requestAnalysisAction).toHaveBeenCalled();
    });
    expect(vi.mocked(requestAnalysisAction).mock.calls[0]?.[1].get("householdId")).toBe("h-1");
  });

  it("says the last choice no longer qualifies", () => {
    view({ status: "not_yet", droppedBank: { name: "Itaú", article: "o" }, quota: QUOTA });

    expect(screen.getByText(/indicou o Itaú, que não atende mais/)).toBeDefined();
  });

  it.each<BankChoiceState>([{ status: "no_option" }, { status: "analyst_off" }, READY])(
    "keeps every tour target in %o",
    (state) => {
      const { container } = view(state);

      for (const target of ["choice.answer", "choice.profile", "choice.pending"]) {
        expect(container.querySelector(`[data-tour="${target}"]`), target).not.toBeNull();
      }
      for (const label of TILE_LABELS) expect(screen.getByText(label)).toBeDefined();
    },
  );
});

describe("BankChoicePending", () => {
  it("lists uncategorized transactions, members without an account and unknown banks", () => {
    render(
      <BankChoicePending
        uncategorized={3}
        membersWithoutAccount={[
          { userId: "u1", name: "Ana", isViewer: true },
          { userId: "u2", name: "Bia", isViewer: false },
        ]}
        unrecognizedNotice="Banco não reconhecido."
      />,
    );

    expect(screen.getByText(/3 transações sem categoria/)).toBeDefined();
    expect(hrefOf(t.choice.pending.categorize)).toBe("/transacoes/categorizar");
    expect(screen.getByText(t.choice.pending.viewerNoAccount)).toBeDefined();
    expect(hrefOf(t.choice.pending.connect)).toBe("/conectar-banco");
    expect(screen.getByText(/Bia ainda não tem nenhuma conta.*Só essa pessoa/)).toBeDefined();
    expect(screen.getByText("Banco não reconhecido.")).toBeDefined();
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  it("says when nothing is pending", () => {
    render(
      <BankChoicePending uncategorized={0} membersWithoutAccount={[]} unrecognizedNotice={null} />,
    );

    expect(screen.getByText(t.choice.pending.nothing)).toBeDefined();
  });
});
