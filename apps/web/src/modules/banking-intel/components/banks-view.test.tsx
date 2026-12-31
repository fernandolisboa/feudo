// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
import type { BanksPageProps } from "../page-props";
import { interpolate } from "@/lib/interpolate";
import { t } from "../strings";
import { BanksView } from "./banks-view";

function buildProps(overrides: Partial<BanksPageProps> = {}): BanksPageProps {
  return {
    headline: "Nubank é o banco com conta conjunta que mais combina com os pesos da casa.",
    accountTypeFilterSummary: "6 dos 13 bancos avaliados têm conta conjunta.",
    hasAccounts: true,
    baselineNotice: null,
    unrecognizedNotice: null,
    overridesNotice: null,
    emptyCandidates: null,
    candidates: [
      {
        institutionId: "nubank",
        href: "/bancos/nubank",
        rankLabel: "1º",
        name: "Nubank",
        inUse: false,
        score: 77,
        scoreLabel: "77",
        review: { label: "Revisado em 09/09/2026", stale: false },
        pros: ["Tarifas: 100 contra 40 (Itaú)"],
        cons: [],
        emptyPros: interpolate(t.candidates.noPros, "{threshold}", "10"),
        emptyCons: interpolate(t.candidates.noCons, "{threshold}", "10"),
        missingEvidence: null,
        cardCostLine: null,
      },
      {
        institutionId: "btg",
        href: "/bancos/btg",
        rankLabel: "2º",
        name: "BTG Pactual",
        inUse: false,
        score: 76,
        scoreLabel: "76",
        review: { label: "Revisado em 01/03/2026", stale: true },
        pros: [],
        cons: ["Facilidade de sair: 40 contra 60 (Itaú)"],
        emptyPros: interpolate(t.candidates.noPros, "{threshold}", "10"),
        emptyCons: interpolate(t.candidates.noCons, "{threshold}", "10"),
        missingEvidence: "Evidência insuficiente em: Qualidade do app, Segurança.",
        cardCostLine: null,
      },
    ],
    reviewed: [
      {
        institutionId: "nubank",
        href: "/bancos/nubank",
        positionLabel: "1º",
        name: "Nubank",
        tags: [t.reviewed.candidate],
        unmetLabel: null,
        overriddenLabel: null,
        offeredTypesLine: "conjunta · compartilhada (só no Ultravioleta)",
        score: 77,
        scoreLabel: "77",
        review: { label: "Revisado em 09/09/2026", stale: false },
      },
      {
        institutionId: "btg",
        href: "/bancos/btg",
        positionLabel: "2º",
        name: "BTG Pactual",
        tags: [t.reviewed.candidate],
        unmetLabel: null,
        overriddenLabel: null,
        offeredTypesLine: null,
        score: 76,
        scoreLabel: "76",
        review: { label: "Revisado em 01/03/2026", stale: true },
      },
      {
        institutionId: "itau",
        href: "/bancos/itau",
        positionLabel: "3º",
        name: "Itaú",
        tags: [t.reviewed.current],
        unmetLabel: null,
        overriddenLabel: null,
        offeredTypesLine: null,
        score: 60,
        scoreLabel: "60",
        review: { label: "Revisado em 09/09/2026", stale: false },
      },
      {
        institutionId: "bradesco",
        href: "/bancos/bradesco",
        positionLabel: "4º",
        name: "Bradesco",
        tags: [],
        unmetLabel: "não tem: conta MEI",
        overriddenLabel: null,
        offeredTypesLine: "conjunta",
        score: 53,
        scoreLabel: "53",
        review: { label: "Revisado em 09/09/2026", stale: false },
      },
    ],
    cardCost: {
      spendTile: { label: "Gasto médio no cartão", value: "R$ 6.379,00", meta: null },
      savingsTile: { label: "Investido e guardado", value: "R$ 38.700,00", meta: "em 2 contas" },
      rows: [
        {
          institutionId: "caixa",
          href: "/bancos/caixa",
          name: "Caixa",
          inUse: true,
          cardName: "Visa Infinite",
          cardNote: "O desconto volta como cashback da parcela da anuidade.",
          waivers: [{ text: "Metade com R$ 4.000 por mês no cartão", applies: true, note: null }],
          packageLabel: "R$ 16,00 por mês",
          costLabel: "R$ 414,00",
          fullFeeLabel: "anuidade cheia R$ 828,00",
        },
      ],
    },
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
});

function reviewedTable(): HTMLElement {
  const section = screen.getByRole("heading", { name: t.reviewed.title }).closest("section");
  if (!section) throw new Error("no reviewed section");
  return within(section).getByRole("table");
}

describe("BanksView", () => {
  it("states the top candidate in the headline", () => {
    render(<BanksView {...buildProps()} />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Nubank é o banco com conta conjunta que mais combina com os pesos da casa.",
      }),
    ).not.toBeNull();
  });

  it("shows the account-type filter summary under the panel", () => {
    render(<BanksView {...buildProps()} />);

    expect(screen.getByText("6 dos 13 bancos avaliados têm conta conjunta.")).not.toBeNull();
  });

  it("heads the candidates and the reviewed banks without a caption beside the title", () => {
    render(<BanksView {...buildProps()} />);

    expect(screen.queryByText("nota de 0 a 100 com os pesos da casa")).toBeNull();
  });

  it("shows each candidate with its score, review date, pros, cons and missing evidence", () => {
    render(<BanksView {...buildProps()} />);

    const nubank = within(screen.getByRole("article", { name: "Nubank" }));
    expect(nubank.getByRole("button", { name: "Nota 77 de 100" })).not.toBeNull();
    expect(nubank.getByText("Revisado em 09/09/2026")).not.toBeNull();
    expect(nubank.getByText("Tarifas: 100 contra 40 (Itaú)")).not.toBeNull();
    expect(nubank.getByText(interpolate(t.candidates.noCons, "{threshold}", "10"))).not.toBeNull();

    const btg = within(screen.getByRole("article", { name: "BTG Pactual" }));
    expect(btg.getByText(t.candidates.stale)).not.toBeNull();
    expect(btg.getByText(interpolate(t.candidates.noPros, "{threshold}", "10"))).not.toBeNull();
    expect(btg.getByText("Evidência insuficiente em: Qualidade do app, Segurança.")).not.toBeNull();
  });

  it("lists every reviewed bank, with those that don't meet the filter under their own sub-heading", () => {
    render(<BanksView {...buildProps()} />);

    const table = within(reviewedTable());
    const rows = table.getAllByRole("row").slice(1);
    // The phone card repeats place and date inside the title cell.
    const names = rows.map((row) => {
      const cell = within(row).queryAllByRole("cell")[1]?.cloneNode(true) as Element | undefined;
      cell?.querySelectorAll("[data-card-only]").forEach((copy) => {
        copy.remove();
      });
      return cell?.textContent ?? "";
    });
    expect(names.slice(0, 3)).toEqual([
      `Nubank${t.reviewed.candidate}conjunta · compartilhada (só no Ultravioleta)`,
      `BTG Pactual${t.reviewed.candidate}`,
      `Itaú${t.reviewed.current}`,
    ]);
    expect(screen.getByText(interpolate(t.reviewed.notMetHeading, "{count}", "1"))).not.toBeNull();
    expect(names.at(-1)).toBe("Bradesconão tem: conta MEIconjunta");
    expect(screen.getByText("conjunta · compartilhada (só no Ultravioleta)")).not.toBeNull();

    const itau = table.getByRole("row", { name: /Itaú/ });
    expect(within(itau).getAllByText("3º")).toHaveLength(2);
    expect(within(itau).getByRole("button", { name: "Nota 60 de 100" })).not.toBeNull();
    expect(within(itau).getAllByText("Revisado em 09/09/2026")).toHaveLength(2);

    const bradesco = table.getByRole("row", { name: /Bradesco/ });
    expect(within(bradesco).getByRole("button", { name: "Nota 53 de 100" })).not.toBeNull();
  });

  it("says a bank has insufficient evidence instead of drawing empty stars", () => {
    const props = buildProps();
    const reviewed = props.reviewed.map((row) =>
      row.institutionId === "bradesco"
        ? { ...row, score: null, scoreLabel: t.candidates.noScore }
        : row,
    );
    render(<BanksView {...props} reviewed={reviewed} />);

    const bradesco = within(within(reviewedTable()).getByRole("row", { name: /Bradesco/ }));
    expect(bradesco.getByText(t.candidates.noScore)).not.toBeNull();
    expect(bradesco.queryByRole("button", { name: /^Nota/ })).toBeNull();
  });

  it("shows candidates, card cost and every reviewed bank on one screen, without tabs or a way back", () => {
    render(<BanksView {...buildProps()} />);

    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      t.candidates.title,
      t.cardCost.title,
      t.reviewed.title,
    ]);
    expect(screen.queryByRole("link", { name: "Nosso banco" })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("offers to connect a bank when the household has no accounts", () => {
    render(
      <BanksView
        {...buildProps({
          hasAccounts: false,
          baselineNotice: t.current.noAccounts,
        })}
      />,
    );

    expect(screen.getByText(t.current.noAccounts)).not.toBeNull();
    expect(screen.getByRole("link", { name: t.current.connectAction }).getAttribute("href")).toBe(
      "/conectar-banco",
    );
  });

  it("names the connections it could not recognise", () => {
    render(<BanksView {...buildProps({ unrecognizedNotice: "Não reconhecemos: MeuPluggy." })} />);

    expect(screen.getByText("Não reconhecemos: MeuPluggy.")).not.toBeNull();
  });

  it("links every bank to its own page and says when Feudo reviewed one of the household's corrections", () => {
    render(
      <BanksView
        {...buildProps({ overridesNotice: "O Feudo tem uma revisão mais nova (Nubank)." })}
      />,
    );

    const links = screen.getAllByRole("link", { name: "Nubank" });
    expect(links.length).toBeGreaterThan(0);
    expect(links.every((link) => link.getAttribute("href") === "/bancos/nubank")).toBe(true);
    expect(screen.getByText("O Feudo tem uma revisão mais nova (Nubank).")).not.toBeNull();
  });

  it("headlines that no bank has the marked account types", () => {
    render(<BanksView {...buildProps({ headline: t.headline.noneMeetsRequirements })} />);

    expect(
      screen.getByRole("heading", { level: 1, name: t.headline.noneMeetsRequirements }),
    ).not.toBeNull();
  });
});

describe("BanksView card cost", () => {
  it("shows the household's figures and the table under the candidates, with the note", () => {
    render(<BanksView {...buildProps()} />);

    const section = screen.getByRole("region", { name: t.cardCost.title });
    for (const text of [
      "Gasto médio no cartão",
      "em 2 contas",
      "Visa Infinite",
      "anuidade cheia R$ 828,00",
      "O desconto volta como cashback da parcela da anuidade.",
      t.candidates.inUse,
      t.cardCost.note,
    ]) {
      expect(within(section).getByText(text)).not.toBeNull();
    }
    expect(within(section).getByRole("link", { name: "Caixa" }).getAttribute("href")).toBe(
      "/bancos/caixa",
    );
  });

  it("badges a candidate already in use and states its card cost", () => {
    const [candidate] = buildProps().candidates;
    if (!candidate) throw new Error("fixture has no candidate");
    render(
      <BanksView
        {...buildProps({
          candidates: [
            {
              ...candidate,
              inUse: true,
              cardCostLine: "Cartão: R$ 414,00 por ano para vocês",
            },
          ],
        })}
      />,
    );

    const card = screen.getByRole("article", { name: candidate.name });
    expect(within(card).getByText(t.candidates.inUse)).not.toBeNull();
    expect(within(card).getByText("Cartão: R$ 414,00 por ano para vocês")).not.toBeNull();
  });
});

describe("BanksView without candidates", () => {
  it("says why the list is empty and leads to Critérios, instead of drawing a blank box", () => {
    render(
      <BanksView
        {...buildProps({ candidates: [], emptyCandidates: t.candidates.emptyNoneMeets })}
      />,
    );

    expect(screen.getByText(t.candidates.emptyNoneMeets)).not.toBeNull();
    expect(screen.getByRole("link", { name: t.candidates.emptyAction }).getAttribute("href")).toBe(
      "/criterios",
    );
  });

  it("keeps the missing-evidence warning outside what a phone collapses", () => {
    render(<BanksView {...buildProps()} />);

    const warning = screen.getByText("Evidência insuficiente em: Qualidade do app, Segurança.");

    expect(warning.closest("[data-slot=collapsible]")).toBeNull();
  });
});
