import { describe, expect, it } from "vitest";
import type { HolderEvidence, ReserveMarketRates } from "@feudo/core";

import { reserveAnalysisFacts } from "./analysis-facts";
import type { ReservePageProps } from "./page-props";

import {
  buildCoverageTile,
  buildCoverageView,
  buildCurrentReserveTile,
  buildPlacementViews,
  indicatorsLabel,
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
      guaranteeLabel:
        "FGC: ainda cabem pelo menos R$\u00a0238.749,25 (há aplicação com emissor presumido no mesmo banco), supondo emissão de Inter",
    });
    expect(ranking.top[1]?.guaranteeLabel).toBe(t.ranking.sovereign);
  });

  it("lists what was left out with its reasons", () => {
    expect(ranking.excluded).toEqual([
      {
        accountId: "lci",
        name: "LCI 92% CDI",
        institutionLabel: "Inter (emissor presumido)",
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
      automaticInstitutionName: "Inter (emissor presumido)",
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

  const institutionOf = (position: ReservePositionRow) =>
    viewsOf(position).positions[0]?.institutionLabel;

  it("is the household's pick, then the provider's issuer, then the connection label", () => {
    expect(institutionOf({ ...btg, institutionId: "inter" })).toBe("Inter");
    expect(institutionOf({ ...btg, institutionId: "unlisted" })).toBe("BANCO BTG PACTUAL S.A.");
    expect(institutionOf(btg)).toBe("BTG Pactual");
    expect(institutionOf(brokered)).toBe("XP (emissor presumido)");
    expect(viewsOf({ ...btg, institutionId: "unlisted" }).ranking.excluded[0]?.reasonsLabel).toBe(
      "emissor fora da lista do Feudo, cobertura não conferida",
    );
  });

  it("is never the broker's when the provider names an issuer outside the list", () => {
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
    expect(institutionOf({ ...btg, type: "checking", productType: null })).toBe("XP");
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
      "FGC: ainda cabem pelo menos R$\u00a0239.749,25 (titular não informado)",
    );
  });

  it("says both that the holder is unknown and that the issuer is assumed", () => {
    expect(guaranteeOf({ ...anonymous, issuerCnpj: null })).toBe(
      "FGC: ainda cabem pelo menos R$\u00a0239.749,25 (titular não informado), supondo emissão de Inter",
    );
  });

  it("is the holder of the only accounts the same user connected", () => {
    const evidence = [
      {
        connectionId: "bank",
        userId: "user",
        holderDocumentHash: "holder",
        isCompany: false,
        connectionHasCompany: false,
      },
    ];
    expect(guaranteeOf(anonymous, evidence)).toBe("FGC: ainda cabem R$\u00a0239.749,25");
  });

  it("only says the limit may be reached", () => {
    const { ranking } = buildPlacementViews(
      [{ ...anonymous, balanceCentavos: 30_000_000 }],
      RATES,
      TODAY,
      [],
    );
    expect(ranking.excluded[0]?.reasonsLabel).toBe(
      "o limite do FGC pode estar atingido (titular não informado)",
    );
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

describe("a headroom that is only a minimum for a known holder", () => {
  const known = { ...CDB, issuerCnpj: "30306294000145" };
  const unknown = {
    ...known,
    accountId: "anon",
    connectionId: "other",
    connectionUserId: "other",
    holderDocumentHash: null,
  };
  const rowOf = (rows: ReservePositionRow[]) => {
    const { ranking } = buildPlacementViews(rows, RATES, TODAY, []);
    return [...ranking.top, ...ranking.excluded].find((entry) => entry.accountId === "cdb");
  };

  it("says at least, and why", () => {
    expect(rowOf([known, unknown])).toMatchObject({
      guaranteeLabel:
        "FGC: ainda cabem pelo menos R$\u00a0229.498,50 (há saldo sem titular informado no mesmo banco)",
    });
  });

  it("says both why and that the issuer is assumed", () => {
    expect(
      rowOf([
        { ...known, issuerCnpj: null },
        { ...unknown, issuerCnpj: null },
      ]),
    ).toMatchObject({
      guaranteeLabel:
        "FGC: ainda cabem pelo menos R$\u00a0229.498,50 (há saldo sem titular informado no mesmo banco e há aplicação com emissor presumido no mesmo banco), supondo emissão de Inter",
    });
  });

  it("names the cooperative under FGCoop", () => {
    expect(
      rowOf([
        { ...known, institutionId: "sicoob" },
        { ...unknown, institutionId: "sicoob" },
      ]),
    ).toMatchObject({
      guaranteeLabel:
        "FGCoop: ainda cabem pelo menos R$\u00a0229.498,50 (há saldo sem titular informado na mesma cooperativa)",
    });
  });

  it("says the limit may be reached because of the other position", () => {
    expect(rowOf([known, { ...unknown, balanceCentavos: 30_000_000 }])).toMatchObject({
      reasonsLabel:
        "o limite do FGC pode estar atingido (há saldo sem titular informado no mesmo banco)",
    });
  });

  it("reaches the AI facts as a minimum", () => {
    const { positions, ranking } = buildPlacementViews([known, unknown], RATES, TODAY, []);
    const facts = reserveAnalysisFacts({
      hasAccounts: true,
      multiple: 6,
      tiles: null,
      awaitingSinceLabel: null,
      positions,
      ranking,
    } as unknown as ReservePageProps);

    expect(facts.find((fact) => fact.key === "reserve.ranking.1")?.value).toContain(
      "FGC: ainda cabem pelo menos R$\u00a0229.498,50",
    );
  });
});

describe("a LIG", () => {
  const { positions, ranking } = buildPlacementViews(
    [{ ...LCI, accountId: "lig", productType: "LIG", liquidity: "daily", isReserve: false }],
    RATES,
    TODAY,
    [],
  );

  it("is left out as not covered, keeping its tax and yield", () => {
    expect(ranking.top).toEqual([]);
    expect(ranking.excluded[0]?.reasonsLabel).toBe(t.ranking.reasons.not_covered);
    expect(positions[0]).toMatchObject({
      institutionLabel: "Inter (emissor presumido)",
      taxLabel: t.tax.exempt,
      realYieldLabel: "8% a.a.",
      advice: null,
    });
    expect(positions[0]?.edit.asksInstitution).toBe(false);
  });
});

describe("an issuer the household picked as outside the list", () => {
  const picked = { ...CDB, institutionId: "unlisted", connectionLabel: "XP Investimentos" };
  const viewsOf = (position: ReservePositionRow) => {
    const { positions, ranking } = buildPlacementViews([position], RATES, TODAY, []);
    return [positions[0]?.institutionLabel, ranking.excluded[0]?.reasonsLabel];
  };

  it("names the connection as a connection, never as the bank, nor asks for the same choice again", () => {
    expect(viewsOf(picked)).toEqual([
      "XP Investimentos (conexão)",
      "emissor fora da lista do Feudo, cobertura não conferida",
    ]);
    expect(viewsOf({ ...picked, connectionLabel: "MeuPluggy" })[1]).toBe(
      "emissor fora da lista do Feudo, cobertura não conferida",
    );
    expect(viewsOf({ ...picked, issuerName: "Banco Desconhecido S.A." })[0]).toBe(
      "Banco Desconhecido S.A.",
    );
  });

  it("speaks of the institution for a deposit", () => {
    expect(viewsOf({ ...picked, type: "checking", productType: null, liquidity: null })).toEqual([
      "XP Investimentos (conexão)",
      "instituição fora da lista do Feudo, cobertura não conferida",
    ]);
  });
});

describe("a bank shown from the connection label alone", () => {
  const brokered = { ...CDB, connectionLabel: "XP Investimentos" };
  const excludedOf = (position: ReservePositionRow) =>
    buildPlacementViews([position], RATES, TODAY, []).ranking.excluded[0];

  it("is said to be assumed on a left-out row", () => {
    expect(excludedOf({ ...brokered, liquidity: null })?.institutionLabel).toBe(
      "XP (emissor presumido)",
    );
  });

  it("is not said twice when the reason already says it", () => {
    expect(excludedOf({ ...brokered, balanceCentavos: 30_000_000 })).toMatchObject({
      institutionLabel: "XP",
      reasonsLabel: "limite do FGC atingido para este titular, supondo emissão de XP",
    });
  });

  it("is named as the connection when it matches no institution", () => {
    expect(excludedOf({ ...brokered, connectionLabel: "MeuPluggy" })).toMatchObject({
      institutionLabel: "MeuPluggy (conexão)",
      reasonsLabel: t.ranking.reasons.institution_unknown,
    });
  });

  it("is what an all-zero CNPJ with no name leaves", () => {
    expect(
      excludedOf({ ...brokered, issuerCnpj: "00000000000000", liquidity: null })?.institutionLabel,
    ).toBe("XP (emissor presumido)");
  });

  it("is not used for a CNPJ outside the list that came without a name", () => {
    expect(excludedOf({ ...brokered, issuerCnpj: "11222333000181" })).toMatchObject({
      institutionLabel: "Outra instituição",
      reasonsLabel: t.ranking.reasons.issuer_unlisted,
    });
  });
});

describe("a headroom made a minimum by another position's issuer", () => {
  const known = { ...CDB, institutionId: "inter" };
  const assumed = { ...CDB, accountId: "assumed", name: "CDB DA MARIA" };
  const lost = { ...assumed, accountId: "lost", connectionLabel: "MeuPluggy" };
  const anonymous = {
    ...known,
    accountId: "anon",
    connectionId: "other",
    connectionUserId: "other",
    holderDocumentHash: null,
  };
  const viewsOf = (rows: ReservePositionRow[]) => buildPlacementViews(rows, RATES, TODAY, []);
  const rowOf = (rows: ReservePositionRow[], accountId = "cdb") => {
    const { ranking } = viewsOf(rows);
    return [...ranking.top, ...ranking.alsoRanked].find((entry) => entry.accountId === accountId);
  };

  it("names an assumed issuer at the same bank", () => {
    expect(rowOf([known, assumed])?.guaranteeLabel).toBe(
      "FGC: ainda cabem pelo menos R$\u00a0229.498,50 (há aplicação com emissor presumido no mesmo banco)",
    );
  });

  it("names an unidentified issuer, whose own row says so too", () => {
    expect(rowOf([known, lost])?.guaranteeLabel).toBe(
      "FGC: ainda cabem pelo menos R$\u00a0229.498,50 (há aplicação sem banco emissor identificado)",
    );
    expect(viewsOf([known, lost]).ranking.excluded[0]?.reasonsLabel).toBe(
      t.ranking.reasons.institution_unknown,
    );
  });

  it("joins every reason, in order", () => {
    expect(rowOf([lost, assumed, anonymous, known])?.guaranteeLabel).toBe(
      "FGC: ainda cabem pelo menos R$\u00a0208.997,00 (há saldo sem titular informado no mesmo banco, há aplicação com emissor presumido no mesmo banco e há aplicação sem banco emissor identificado)",
    );
  });

  it("names the cooperative under FGCoop", () => {
    expect(
      rowOf([
        { ...known, institutionId: "sicoob" },
        { ...assumed, connectionLabel: "Sicoob" },
      ])?.guaranteeLabel,
    ).toBe(
      "FGCoop: ainda cabem pelo menos R$\u00a0229.498,50 (há aplicação com emissor presumido na mesma cooperativa)",
    );
  });

  it("says the limit may be reached and names why", () => {
    const { ranking } = viewsOf([known, { ...lost, balanceCentavos: 30_000_000 }]);

    expect(ranking.excluded.find((entry) => entry.accountId === "cdb")?.reasonsLabel).toBe(
      "o limite do FGC pode estar atingido (há aplicação sem banco emissor identificado)",
    );
  });

  it("stops once the household says who issued it, or that it is outside the list", () => {
    for (const institutionId of ["unlisted", "btg"]) {
      expect(rowOf([known, { ...lost, institutionId }])?.guaranteeLabel).toBe(
        "FGC: ainda cabem R$\u00a0239.749,25",
      );
    }
  });

  it("reaches the AI facts with its reasons and no account names", () => {
    const { positions, ranking } = viewsOf([known, assumed, lost]);
    const facts = reserveAnalysisFacts({
      hasAccounts: true,
      multiple: 6,
      tiles: null,
      awaitingSinceLabel: null,
      positions,
      ranking,
    } as unknown as ReservePageProps);

    expect(JSON.stringify(facts)).toContain(
      "há aplicação com emissor presumido no mesmo banco e há aplicação sem banco emissor identificado",
    );
    expect(JSON.stringify(facts)).not.toContain("CDB DA MARIA");
    expect(JSON.stringify(facts)).not.toContain("MeuPluggy");
  });
});
