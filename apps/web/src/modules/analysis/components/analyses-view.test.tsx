// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../actions", () => ({ requestAnalysisAction: vi.fn() }));

import { requestAnalysisAction } from "../actions";
import type { AnalysesPageProps, AnalysisDetailView } from "../page-props";
import { AnalysesOff, AnalysesView } from "./analyses-view";

const BANK_CHOICE = {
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
};

function reading(overrides: Partial<AnalysisDetailView> = {}): AnalysisDetailView {
  return {
    id: "r-2",
    title: "Leitura mensal de setembro de 2026",
    summary: "A casa guardou 20,6% da renda, mas a reserva cobre só 46,7% da meta.",
    reading: ["Sobre o mês.", "Sobre a reserva."],
    banks: ["Sobre os bancos."],
    bankChoice: null,
    bankDropped: false,
    tradeOffs: ["Liquidez contra rendimento."],
    counterArgument: "Concentrar tem risco.",
    inputsUsed: [{ key: "ledger.income", label: "Renda em setembro", value: "R$ 12.400,00" }],
    meta: ["gerada em 01/10/2026, 08:12", "Opus 5.5", "prompt analyst-v2"],
    ...overrides,
  };
}

function props(overrides: Partial<AnalysesPageProps> = {}): AnalysesPageProps {
  return {
    householdId: "h-1",
    reading: reading(),
    isLatest: true,
    history: [
      {
        id: "r-2",
        title: "Leitura mensal de setembro de 2026",
        meta: "gerada em 01/10/2026, 08:12 · Opus 5.5",
        href: "/analises?leitura=r-2",
        current: true,
      },
      {
        id: "r-1",
        title: "Leitura pedida sobre agosto de 2026",
        meta: "gerada em 12/09/2026, 10:00 · Sonnet 5.5",
        href: "/analises?leitura=r-1",
        current: false,
      },
    ],
    limit: 3,
    remaining: 2,
    inProgress: false,
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
});

describe("AnalysesView", () => {
  it("heads the page with the reading's summary and names the reading in the overline", () => {
    render(<AnalysesView {...props()} />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(reading().summary);
    expect(screen.getByText("Nosso banco · Leitura mensal de setembro de 2026")).toBeDefined();
  });

  it("splits the month and reserve from the banks, next to the figures used", () => {
    render(<AnalysesView {...props()} />);

    expect(screen.getByRole("heading", { name: "O mês e a reserva" })).toBeDefined();
    expect(screen.getByText("Sobre a reserva.")).toBeDefined();
    expect(screen.getByRole("heading", { name: "Bancos" })).toBeDefined();
    expect(screen.getByText("Sobre os bancos.")).toBeDefined();
    expect(screen.getByRole("heading", { name: "Números usados" })).toBeDefined();
    expect(screen.getByText("R$ 12.400,00")).toBeDefined();
    expect(screen.getByText("Concentrar tem risco.")).toBeDefined();
    expect(screen.getByText(/prompt analyst-v2/)).toBeDefined();
  });

  it("shows a v3 reading's bank choice where v2 showed the bank paragraph", () => {
    render(
      <AnalysesView {...props({ reading: reading({ banks: [], bankChoice: BANK_CHOICE }) })} />,
    );

    expect(screen.getByRole("heading", { name: "O mês e a reserva" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "O banco indicado: Itaú" })).toBeDefined();
    expect(screen.getByText(BANK_CHOICE.verdict)).toBeDefined();
    expect(screen.getByText("Tem a nota mais alta.")).toBeDefined();
    expect(screen.getByRole("link", { name: "Caixa" }).getAttribute("href")).toBe("/bancos/caixa");
    expect(screen.queryByRole("heading", { name: "Bancos" })).toBeNull();
    expect(screen.queryByRole("heading", { level: 1, name: /conta conjunta/ })).toBeNull();
  });

  it("keeps the trade-offs and the caveat with the month, above the bank choice", () => {
    render(
      <AnalysesView {...props({ reading: reading({ banks: [], bankChoice: BANK_CHOICE }) })} />,
    );

    const caveat = screen.getByRole("heading", { name: "Ressalva" });
    const bank = screen.getByRole("heading", { name: "O banco indicado: Itaú" });
    expect(caveat.compareDocumentPosition(bank) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Contra-argumento" })).toBeNull();
  });

  it("says when the bank it chose no longer meets what the household requires", () => {
    render(
      <AnalysesView
        {...props({
          reading: reading({ banks: [], bankChoice: BANK_CHOICE, bankDropped: true }),
        })}
      />,
    );

    expect(screen.getByRole("heading", { name: "O banco indicado antes: Itaú" })).toBeDefined();
    expect(screen.getByText(/indicou o Itaú, que não atende mais/)).toBeDefined();
  });

  it("lists the figures used with no aside under them", () => {
    render(<AnalysesView {...props()} />);

    expect(screen.queryByText("Todos estes números aparecem nas telas do Feudo.")).toBeNull();
  });

  it("shows an analyst-v1 reading under one heading, titled by the reading", () => {
    render(<AnalysesView {...props({ reading: reading({ summary: null, banks: [] }) })} />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Leitura mensal de setembro de 2026",
    );
    expect(screen.getByRole("heading", { name: "Leitura" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Bancos" })).toBeNull();
  });

  it("lists the readings, marking the one on screen", () => {
    render(<AnalysesView {...props()} />);

    const list = screen.getByRole("heading", { name: "Leituras" }).closest("section");
    if (!list) throw new Error("no readings section");
    const links = within(list).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/analises?leitura=r-2",
      "/analises?leitura=r-1",
    ]);
    expect(links[0]?.getAttribute("aria-current")).toBe("page");
    expect(links[1]?.getAttribute("aria-current")).toBeNull();
  });

  it("leaves the list out while there is only one reading", () => {
    const [only] = props().history;
    render(<AnalysesView {...props({ history: only ? [only] : [] })} />);

    expect(screen.queryByRole("heading", { name: "Leituras" })).toBeNull();
  });

  it("warns that an earlier reading may be out of date and links to the newest", () => {
    render(<AnalysesView {...props({ isLatest: false })} />);

    expect(screen.getByText(/Esta é uma leitura anterior/)).toBeDefined();
    expect(screen.getByRole("link", { name: "Ver a mais recente" }).getAttribute("href")).toBe(
      "/analises",
    );
    expect(screen.queryByRole("button", { name: /Gerar nova leitura/ })).toBeNull();
  });

  it("offers the first reading when there is none yet", () => {
    render(<AnalysesView {...props({ reading: null, history: [] })} />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Ainda não há leitura do analista",
    );
    expect(screen.getAllByText(/Ainda não há leitura do analista/)).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Gerar nova leitura/ })).toBeDefined();
  });

  it("sends the household the screen was rendered for when asking for a reading", async () => {
    vi.mocked(requestAnalysisAction).mockResolvedValue({ status: "idle" });
    render(<AnalysesView {...props()} />);

    fireEvent.click(screen.getByRole("button", { name: /Gerar nova leitura/ }));

    await waitFor(() => {
      expect(requestAnalysisAction).toHaveBeenCalled();
    });
    expect(vi.mocked(requestAnalysisAction).mock.calls[0]?.[1].get("householdId")).toBe("h-1");
  });

  it("says the analyst is off and links to the AI settings to register a key", () => {
    render(<AnalysesOff />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "O analista está desativado",
    );
    expect(
      screen.getByText(/registra uma chave da Anthropic em Configurações, na parte IA,/),
    ).toBeDefined();
    expect(screen.getByRole("link", { name: "Ir para Configurações" }).getAttribute("href")).toBe(
      "/configuracoes/ia",
    );
  });

  it("promises the first reading once the household qualifies, not at the next month", () => {
    render(<AnalysesView {...props({ reading: null, history: [] })} />);

    expect(
      screen.getByText(
        "A primeira chega em até um dia depois que a casa tiver um banco conectado e um mês fechado para ler. Se preferir, gere uma agora.",
      ),
    ).toBeDefined();
  });
});
