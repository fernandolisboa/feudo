import { describe, expect, it } from "vitest";
import type { HolderEvidence, ReserveMarketRates } from "@feudo/core";

import {
  buildCoverageTile,
  buildCoverageView,
  buildCurrentReserveTile,
  buildPlacementViews,
  indicatorsLabel,
  resolveInstitutionId,
  TOP_PLACEMENTS,
} from "./placement-views";
import type { ReservePositionRow } from "./repository";
import { t } from "./strings";

const TODAY = "2026-10-02";
const RATES: ReserveMarketRates = {
  cdiAnnualPpm: 149_000,
  selicAnnualPpm: 150_000,
  selicTargetPpm: 150_000,
  ipca12MonthPpm: 52_000,
};

function row(overrides: Partial<ReservePositionRow> & { accountId: string }): ReservePositionRow {
  return {
    name: overrides.accountId,
    type: "investment",
    productType: null,
    balanceCentavos: 100_000,
    currency: "BRL",
    rateType: null,
    ratePpm: null,
    spreadPpm: null,
    acquisitionDate: null,
    holderDocumentHash: "holder",
    connectionId: "connection",
    connectionUserId: "user",
    connectionLabel: "Banco Inter",
    issuerName: null,
    issuerCnpj: null,
    isReserve: false,
    liquidity: null,
    institutionId: null,
    ...overrides,
  };
}

const CDB = row({
  accountId: "cdb",
  name: "CDB 110% CDI",
  productType: "CDB",
  balanceCentavos: 1_025_075,
  rateType: "percentage_of_cdi",
  ratePpm: 1_100_000,
  acquisitionDate: "2025-02-01",
  liquidity: "daily",
});
const LCI = row({
  accountId: "lci",
  name: "LCI 92% CDI",
  productType: "LCI",
  rateType: "percentage_of_cdi",
  ratePpm: 920_000,
  isReserve: true,
});
const TESOURO = row({
  accountId: "tesouro",
  name: "Tesouro Selic 2029",
  productType: "TREASURY",
  rateType: "other",
  ratePpm: 1_000_000,
  connectionLabel: "MeuPluggy",
});

describe("resolveInstitutionId", () => {
  it("uses the household's pick over the connection label", () => {
    expect(resolveInstitutionId(row({ accountId: "a", institutionId: "btg" }))).toBe("btg");
  });

  it("falls back to the connection label", () => {
    expect(resolveInstitutionId(row({ accountId: "a" }))).toBe("inter");
    expect(resolveInstitutionId(row({ accountId: "a", connectionLabel: "MeuPluggy" }))).toBeNull();
  });

  it("treats an unlisted issuer as unknown, even when the label matches", () => {
    expect(resolveInstitutionId(row({ accountId: "a", institutionId: "unlisted" }))).toBeNull();
  });
});

describe("buildPlacementViews", () => {
  const { positions, ranking } = buildPlacementViews([CDB, LCI, TESOURO], RATES, TODAY, []);

  it("ranks with places, yields after tax and FGC headroom", () => {
    expect(ranking.top.map((entry) => [entry.placeLabel, entry.name])).toEqual([
      ["1º", "CDB 110% CDI"],
      ["2º", "Tesouro Selic 2029"],
    ]);
    expect(ranking.top[0]).toMatchObject({
      institutionLabel: "Inter",
      realYieldLabel: "8% a.a.",
      netYieldLabel: "13,6% a.a. depois do IR",
      taxLabel: "17,5%",
      guaranteeLabel: "FGC: ainda cabem R$\u00a0238.749,25, supondo emissão de Inter",
    });
    expect(ranking.top[1]?.guaranteeLabel).toBe(t.ranking.sovereign);
  });

  it("lists what was left out with its reasons", () => {
    expect(ranking.excluded).toEqual([
      {
        accountId: "lci",
        name: "LCI 92% CDI",
        institutionLabel: "Inter",
        reasonsLabel: t.ranking.reasons.liquidity_unknown,
      },
    ]);
  });

  it("moves places past the top into 'also evaluated'", () => {
    const many = Array.from({ length: TOP_PLACEMENTS + 2 }, (_, index) =>
      row({
        accountId: `cdb-${String(index)}`,
        productType: "CDB",
        rateType: "fixed_annual",
        ratePpm: 120_000 + index,
        liquidity: "daily",
      }),
    );
    const views = buildPlacementViews(many, RATES, TODAY, []);
    expect(views.ranking.top).toHaveLength(TOP_PLACEMENTS);
    expect(views.ranking.alsoRanked.map((entry) => entry.placeLabel)).toEqual(["4º", "5º"]);
  });

  it("describes each position for the table, warning about an unconfirmed reserve position", () => {
    expect(positions.map((position) => position.accountId)).toEqual(["cdb", "lci", "tesouro"]);
    expect(positions[0]).toMatchObject({
      balanceLabel: "R$\u00a010.250,75",
      liquidityLabel: t.liquidity.daily,
      liquidityUnknown: false,
      isReserve: false,
      advice: { label: t.positions.advice.suggest, tone: "suggest" },
    });
    expect(positions[1]).toMatchObject({
      liquidityLabel: t.liquidity.unknown,
      liquidityUnknown: true,
      taxLabel: t.tax.exempt,
      isReserve: true,
      advice: { label: t.positions.advice.liquidity_unknown, tone: "warning" },
    });
  });

  it("asks only what the product type cannot settle", () => {
    expect(positions[0]?.edit).toEqual({
      isReserve: false,
      liquidity: "daily",
      institutionChoice: "auto",
      asksLiquidity: true,
      asksInstitution: true,
      automaticInstitutionName: "Inter",
    });
    expect(positions[2]?.edit).toMatchObject({
      asksLiquidity: false,
      asksInstitution: false,
      automaticInstitutionName: null,
    });
  });

  it("adds a CDI position's fixed spread to its yield", () => {
    const yieldOf = (spreadPpm: number | null) =>
      buildPlacementViews([{ ...CDB, ratePpm: 1_000_000, spreadPpm }], RATES, TODAY, []).ranking
        .top[0]?.netYieldLabel;

    expect(yieldOf(null)).toBe("12,3% a.a. depois do IR");
    expect(yieldOf(50_000)).toBe("17% a.a. depois do IR");
  });

  it("labels the worst bracket when the acquisition date is unknown", () => {
    const views = buildPlacementViews([{ ...CDB, acquisitionDate: null }], RATES, TODAY, []);
    expect(views.positions[0]?.taxLabel).toBe("22,5%, data de aplicação desconhecida");
  });
});

describe("indicatorsLabel", () => {
  it("names the indicators the yields came from", () => {
    expect(indicatorsLabel(RATES)).toBe(
      "Taxas ao ano: CDI 14,9% · Selic 15% · IPCA em 12 meses 5,2%",
    );
  });

  it("says so when no indicator is available, and marks a single gap", () => {
    expect(
      indicatorsLabel({
        cdiAnnualPpm: null,
        selicAnnualPpm: null,
        selicTargetPpm: null,
        ipca12MonthPpm: null,
      }),
    ).toBe(t.ranking.indicatorsMissing);
    expect(indicatorsLabel({ ...RATES, selicAnnualPpm: null })).toBe(
      "Taxas ao ano: CDI 14,9% · Selic — · IPCA em 12 meses 5,2%",
    );
  });
});

describe("FGCoop over the limit", () => {
  it("names FGCoop, not FGC, for a Sicoob position with no headroom left", () => {
    const { ranking } = buildPlacementViews(
      [{ ...CDB, accountId: "big", institutionId: "sicoob", balanceCentavos: 30_000_000 }],
      RATES,
      TODAY,
      [],
    );
    expect(ranking.excluded[0]?.reasonsLabel).toContain("limite do FGCoop atingido");
  });
});

describe("buildCoverageTile", () => {
  const zeroTarget = buildCoverageView(
    { currentCentavos: 100_000, percentBasisPoints: null, monthsTenths: null },
    0,
  );

  it("says why there is no share when the target is zero and positions exist", () => {
    expect(buildCoverageTile(zeroTarget, { counted: 1, marked: 1 })).toMatchObject({
      value: "—",
      meta: t.tiles.coverageZeroTarget,
    });
  });

  it("asks for positions only when there are none", () => {
    expect(buildCoverageTile(zeroTarget, { counted: 0, marked: 0 })).toMatchObject({
      value: "—",
      meta: t.tiles.coverageMeta,
    });
  });
});

describe("buildCoverageView", () => {
  it("floors the share to the tenth shown", () => {
    expect(
      buildCoverageView(
        { currentCentavos: 2_525_115, percentBasisPoints: 4676, monthsTenths: 28 },
        5_400_000,
      ),
    ).toEqual({
      summaryLabel: "R$\u00a025.251,15 de R$\u00a054.000,00",
      percentLabel: "46,7%",
      monthsLabel: "2,8 meses de custo fixo",
      progressPercent: 46.76,
    });
  });

  it("caps the bar at 100% and drops labels it cannot compute", () => {
    expect(
      buildCoverageView(
        { currentCentavos: 1_000_000, percentBasisPoints: null, monthsTenths: null },
        0,
      ),
    ).toMatchObject({ percentLabel: null, monthsLabel: null, progressPercent: 0 });
    expect(
      buildCoverageView(
        { currentCentavos: 2_000_000, percentBasisPoints: 20_000, monthsTenths: 120 },
        1_000_000,
      ).progressPercent,
    ).toBe(100);
  });
});

describe("reserve accounts in foreign currency", () => {
  const nothing = { currentCentavos: 0, percentBasisPoints: 0, monthsTenths: 0 };

  it("warns on the position that it is not added up", () => {
    const views = buildPlacementViews(
      [row({ accountId: "usd", type: "checking", currency: "USD", isReserve: true })],
      RATES,
      TODAY,
      [],
    );

    expect(views.positions[0]?.advice).toEqual({
      label: "está na reserva, mas não entra na soma por estar em moeda estrangeira",
      tone: "warning",
    });
  });

  it("does not ask for a mark that already exists", () => {
    const view = buildCoverageView(nothing, 100_000);

    expect(buildCurrentReserveTile(nothing, { counted: 0, marked: 1 })).toMatchObject({
      value: "—",
      meta: "A conta marcada está em moeda estrangeira e não entra na soma.",
    });
    expect(buildCurrentReserveTile(nothing, { counted: 0, marked: 2 }).meta).toBe(
      "As contas marcadas estão em moeda estrangeira e não entram na soma.",
    );
    expect(buildCoverageTile(view, { counted: 0, marked: 2 })).toMatchObject({
      value: "—",
      meta: "Sem valor em reais para comparar com a meta.",
    });
    expect(buildCurrentReserveTile(nothing, { counted: 0, marked: 0 }).meta).toBe(
      t.tiles.currentReserveMeta,
    );
  });
});

describe("the issuer of a bank-issued instrument", () => {
  const brokered = { ...CDB, connectionLabel: "XP Investimentos" };
  const fromProvider = (issuerName: string | null, issuerCnpj: string | null) => ({
    ...brokered,
    issuerName,
    issuerCnpj,
  });
  const btg = fromProvider("BANCO BTG PACTUAL S.A.", "30306294000145");
  const unlisted = fromProvider("Banco Desconhecido S.A.", "11222333000181");
  const viewsOf = (position: ReservePositionRow) =>
    buildPlacementViews([position], RATES, TODAY, []);

  it("is the household's pick, then the provider's issuer, then the connection label", () => {
    expect(resolveInstitutionId({ ...btg, institutionId: "inter" })).toBe("inter");
    expect(resolveInstitutionId({ ...btg, institutionId: "unlisted" })).toBeNull();
    expect(resolveInstitutionId(btg)).toBe("btg");
    expect(resolveInstitutionId(brokered)).toBe("xp");
  });

  it("is never the broker's when the provider names an issuer outside the list", () => {
    expect(resolveInstitutionId(unlisted)).toBeNull();

    const views = viewsOf(unlisted);
    expect(views.ranking.excluded).toEqual([
      {
        accountId: "cdb",
        name: "CDB 110% CDI",
        institutionLabel: "Banco Desconhecido S.A.",
        reasonsLabel: t.ranking.reasons.issuer_unlisted,
      },
    ]);
    expect(views.positions[0]?.institutionLabel).toBe("Banco Desconhecido S.A.");
    expect(views.positions[0]?.edit.automaticInstitutionName).toBeNull();
  });

  it("leaves a deposit to the connection label, whatever issuer arrives", () => {
    expect(resolveInstitutionId({ ...btg, type: "checking", productType: null })).toBe("xp");
  });

  it("is said to be assumed only when it comes from the connection label", () => {
    const guaranteeOf = (position: ReservePositionRow) =>
      viewsOf(position).ranking.top[0]?.guaranteeLabel;

    expect(guaranteeOf(brokered)).toBe(
      "FGC: ainda cabem R$\u00a0239.749,25, supondo emissão de XP",
    );
    expect(guaranteeOf(btg)).toBe("FGC: ainda cabem R$\u00a0239.749,25");
    expect(guaranteeOf({ ...brokered, institutionId: "btg" })).toBe(
      "FGC: ainda cabem R$\u00a0239.749,25",
    );
    expect(guaranteeOf({ ...brokered, type: "savings", productType: null, liquidity: null })).toBe(
      "FGC: ainda cabem R$\u00a0239.749,25",
    );
  });

  it("shows the provider's issuer as what Adjust would pick on its own", () => {
    expect(viewsOf({ ...btg, institutionId: "inter" }).positions[0]?.edit).toMatchObject({
      institutionChoice: "inter",
      automaticInstitutionName: "BTG Pactual",
    });
  });
});

describe("a position whose holder is unknown", () => {
  const anonymous = { ...CDB, holderDocumentHash: null, issuerCnpj: "30306294000145" };
  const guaranteeOf = (position: ReservePositionRow, evidence: HolderEvidence[] = []) =>
    buildPlacementViews([position], RATES, TODAY, evidence).ranking.top[0]?.guaranteeLabel;

  it("says at least this much still fits", () => {
    expect(guaranteeOf(anonymous)).toBe(
      "FGC: cabem pelo menos R$\u00a0239.749,25, titular não informado",
    );
  });

  it("says both that the holder is unknown and that the issuer is assumed", () => {
    expect(guaranteeOf({ ...anonymous, issuerCnpj: null })).toBe(
      "FGC: cabem pelo menos R$\u00a0239.749,25, supondo emissão de Inter; titular não informado",
    );
  });

  it("is the holder of the only accounts the same user connected", () => {
    const evidence = [{ connectionId: "bank", userId: "user", holderDocumentHash: "holder" }];
    expect(guaranteeOf(anonymous, evidence)).toBe("FGC: ainda cabem R$\u00a0239.749,25");
  });

  it("only says the limit may be reached", () => {
    const { ranking } = buildPlacementViews(
      [{ ...anonymous, balanceCentavos: 30_000_000 }],
      RATES,
      TODAY,
      [],
    );
    expect(ranking.excluded[0]?.reasonsLabel).toBe(t.ranking.limitMayBeReached.fgc);
  });

  it("says the limit is reached for a known holder, and which issuer was assumed", () => {
    const { ranking } = buildPlacementViews(
      [{ ...CDB, balanceCentavos: 30_000_000 }],
      RATES,
      TODAY,
      [],
    );
    expect(ranking.excluded[0]?.reasonsLabel).toBe(
      "limite do FGC atingido para este titular, supondo emissão de Inter",
    );
  });
});
