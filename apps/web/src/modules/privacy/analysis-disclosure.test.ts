import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { guideStringsByLocale } from "@/modules/guide/test/disclosure";
import { syncStringsByLocale } from "@/modules/sync/test/disclosure";

import { legalByLocale } from "./legal-documents";

type Phrases = readonly [en: string, ptBR: string];
type Disclosure = { policy: Phrases; consent: Phrases; guide: Phrases };

const monthFigures: Phrases = ["income, spending", "renda, gastos"];
const cardSpend: Phrases = [
  "average income and card spending",
  "médias de renda e de gasto no cartão",
];
const fixedCost: Phrases = ["average fixed cost", "o custo fixo médio"];
const consentFixedCost: Phrases = ["fixed cost", "custo fixo do mês"];
const guideFixedCost: Phrases = ["average fixed cost", "custo fixo médio"];
const reserve: Phrases = ["the reserve", "a reserva"];
const keeping: Phrases = ["where to keep it", "onde guardá-la"];
const comparison: Phrases = ["the bank comparison", "a comparação de bancos"];
const eachBank: Phrases = [
  "each bank's score, position and criteria",
  "a nota, a posição e os critérios de cada banco",
];
const inMonth = (policy: Phrases): Disclosure => ({
  policy,
  consent: monthFigures,
  guide: monthFigures,
});
const inReserve = (policy: Phrases, summary = reserve): Disclosure => ({
  policy,
  consent: summary,
  guide: summary,
});
const everywhere = (policy: Phrases, summary: Phrases): Disclosure => ({
  policy,
  consent: summary,
  guide: summary,
});

// One entry per group of household facts the reading sends; a new group fails
// the test until the policy, the consent and the guide cover it.
const DISCLOSED: Record<string, Disclosure> = {
  "ledger.month": everywhere(["the month analysed", "do mês analisado"], ["month", "do mês"]),
  "ledger.income": inMonth(["income, spending", "a renda, os gastos"]),
  "ledger.spending": inMonth(["income, spending", "a renda, os gastos"]),
  "ledger.analysis_start": {
    policy: [
      "the date from which its calculations count",
      "a data a partir da qual os cálculos contam",
    ],
    consent: [
      "the date from which its calculations count",
      "a data a partir da qual os cálculos contam",
    ],
    guide: [
      "the date from which your calculations count",
      "a data a partir da qual os cálculos contam",
    ],
  },
  "ledger.spending_split": inMonth([
    "split into fixed and variable",
    "divididos em fixos e variáveis",
  ]),
  "ledger.savings_rate": everywhere(
    ["savings rate", "a taxa de poupança"],
    ["savings rate", "taxa de poupança"],
  ),
  "ledger.average_fixed_cost": {
    policy: fixedCost,
    consent: consentFixedCost,
    guide: guideFixedCost,
  },
  "ledger.uncategorized": {
    policy: ["transactions have no category", "transações estão sem categoria"],
    consent: ["transactions without a category", "transações sem categoria"],
    guide: ["transactions have no category", "transações estão sem categoria"],
  },
  "ledger.category": everywhere(
    ["spending by category", "gasto do mês por categoria"],
    ["spending by category", "gasto por categoria"],
  ),
  "ledger.series": everywhere(
    ["income and spending of earlier months", "a renda e os gastos dos meses anteriores"],
    ["earlier months", "meses anteriores"],
  ),
  "ledger.other_currency": everywhere(
    ["another currency", "em outra moeda"],
    ["another currency", "em outra moeda"],
  ),
  "reserve.multiple": everywhere(
    [
      "how many months of fixed cost it should cover",
      "quantos meses de custo fixo ela deve cobrir",
    ],
    ["how many months it should cover", "quantos meses ela deve cobrir"],
  ),
  "reserve.target": inReserve(["the reserve's target", "a meta, o saldo e a cobertura da reserva"]),
  "reserve.average_fixed_cost": {
    policy: fixedCost,
    consent: consentFixedCost,
    guide: guideFixedCost,
  },
  "reserve.current": inReserve([
    "target, balance and coverage",
    "a meta, o saldo e a cobertura da reserva",
  ]),
  "reserve.coverage": inReserve(["balance and coverage", "a cobertura da reserva"]),
  "reserve.suggested_positions": inReserve([
    "positions have a suggestion",
    "posições têm sugestão",
  ]),
  "reserve.positions_needing_attention": inReserve(["or need attention", "pedem atenção"]),
  "reserve.ranking": inReserve(
    ["the ranking of where to keep it", "o ranking de onde guardá-la"],
    keeping,
  ),
  "reserve.excluded": inReserve(
    ["products were left out", "produtos ficaram de fora do ranking"],
    keeping,
  ),
  "reserve.indicators": inReserve(["the indices used", "os índices usados"], keeping),
  "banks.weights": everywhere(
    ["the criteria weights", "os pesos dos critérios"],
    ["criteria weights", "os pesos dos critérios"],
  ),
  "banks.account_type_filter": {
    policy: ["the account types the household requires", "os tipos de conta que a casa exige"],
    consent: ["the account types the household requires", "os tipos de conta que a casa exige"],
    guide: ["the account types you require", "os tipos de conta que vocês exigem"],
  },
  "banks.account_type_matches": everywhere(
    ["how many banks have them", "quantos bancos os têm"],
    comparison,
  ),
  "banks.unmet": everywhere(["which do not", "os bancos que não os têm"], comparison),
  "banks.corrections": {
    policy: [
      "the corrections the household made to a bank's data",
      "as correções que a casa fez nos dados de um banco",
    ],
    consent: [
      "the corrections the household made to bank data",
      "as correções que a casa fez nos dados dos bancos",
    ],
    guide: [
      "the corrections you made to bank data",
      "as correções que vocês fizeram nos dados dos bancos",
    ],
  },
  "banks.option": everywhere(eachBank, comparison),
  "banks.current": everywhere(
    ["the banks the household already uses", "os bancos que a casa já usa"],
    comparison,
  ),
  "profile.average_income": everywhere(cardSpend, cardSpend),
  "profile.average_card_spend": everywhere(cardSpend, cardSpend),
  "profile.saved": everywhere(
    ["saved, invested", "o saldo guardado, investido"],
    ["saved, invested", "saldo guardado, investido"],
  ),
  "profile.checking": everywhere(
    ["checking balances", "em conta corrente"],
    ["checking balances", "em conta corrente"],
  ),
};

// Public reference tables, the same for every household.
const PUBLIC_FACTS: Record<string, Phrases> = {
  "reference.income_tax": ["the income-tax table", "a tabela de IR"],
  "reference.fgc_limit": ["the FGC and FGCoop limits", "os limites do FGC"],
  "reference.fgcoop_limit": ["FGCoop limits", "do FGCoop"],
};

const MODULES = fileURLToPath(new URL("..", import.meta.url));

// Read from the source rather than from a sample household, so a fact that
// only some households produce is still found.
function emittedPrefixes(): string[] {
  const sources = readdirSync(MODULES, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.|(^|\/)test\//.test(file))
    .map((file) => readFileSync(join(MODULES, file), "utf8"))
    .filter((source) => source.includes("AnalysisFact"));
  const prefixes = sources.flatMap((source) =>
    [...source.matchAll(/\bkey: [`"]([a-z_]+\.(?:[a-z_]+|\$\{group\}))/g)].map(
      (match) => match[1] ?? "",
    ),
  );
  return [
    ...new Set(
      prefixes.flatMap((prefix) =>
        prefix === "banks.${group}" ? ["banks.unmet", "banks.corrections"] : [prefix],
      ),
    ),
  ].sort();
}

type Locale = "en" | "ptBR";

function policyText(locale: Locale): string {
  const item = legalByLocale[locale].privacy.sections
    .flatMap((section) => section.blocks.flat())
    .find((block) => block.startsWith("Anthropic ("));
  return item ?? "";
}

function guideText(locale: Locale): string {
  const title = locale === "en" ? "What the analyst receives" : "O que o analista recebe";
  const { topics } = guideStringsByLocale[locale].sections.privacy;
  return topics.find((topic) => topic.title === title)?.body ?? "";
}

const TEXTS = {
  policy: policyText,
  consent: (locale: Locale) => syncStringsByLocale[locale].consent.paragraphs.join("\n"),
  guide: guideText,
};

describe("the texts name what the reading sends", () => {
  it("maps every fact group the code emits, and no other", () => {
    expect(emittedPrefixes()).toEqual(Object.keys({ ...DISCLOSED, ...PUBLIC_FACTS }).sort());
  });

  describe.each(["policy", "consent", "guide"] as const)("the %s", (document) => {
    it.each(Object.entries(DISCLOSED))("covers %s in both languages", (_, disclosure) => {
      const [english, portuguese] = disclosure[document];
      expect(TEXTS[document]("en")).toContain(english);
      expect(TEXTS[document]("ptBR")).toContain(portuguese);
    });
  });

  it.each(Object.entries(PUBLIC_FACTS))("the policy names %s", (_, [english, portuguese]) => {
    expect(policyText("en")).toContain(english);
    expect(policyText("ptBR")).toContain(portuguese);
  });
});
