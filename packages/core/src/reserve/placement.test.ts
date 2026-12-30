import { describe, expect, it } from "vitest";

import {
  rankReservePlacements,
  reservePositionAdvice,
  type HeadroomReason,
  type PlacementEvaluation,
  type ReservePositionInput,
} from "./placement";
import { percentageOfCdiToAnnual, type ReserveMarketRates } from "./yield";

const TODAY = "2026-10-02";
const HOLDER = "holder-hash-a";
const OTHER_HOLDER = "holder-hash-b";

const RATES: ReserveMarketRates = {
  cdiAnnualPpm: 149_000,
  selicAnnualPpm: 150_000,
  selicTargetPpm: 150_000,
  ipca12MonthPpm: 52_000,
};

function position(overrides: Partial<ReservePositionInput> & { id: string }): ReservePositionInput {
  return {
    name: overrides.id,
    accountType: "investment",
    productType: null,
    balanceCentavos: 100_000,
    currency: "BRL",
    rateType: null,
    ratePpm: null,
    spreadPpm: null,
    acquisitionDate: null,
    holderDocumentHash: HOLDER,
    institutionId: null,
    issuerCertainty: "known",
    liquidityMark: null,
    ...overrides,
  };
}

// Shaped like the fake provider's fixtures (sync's fake-fixtures.ts), which
// mirror what Pluggy sends for a bank item and a brokerage item.
const CDB = position({
  id: "cdb",
  name: "CDB Fixture 110% CDI",
  productType: "CDB",
  balanceCentavos: 1_025_075,
  rateType: "percentage_of_cdi",
  ratePpm: 1_100_000,
  acquisitionDate: "2025-02-01",
  institutionId: "inter",
  liquidityMark: "daily",
});
const LCI = position({
  id: "lci",
  name: "LCI Fixture 92% CDI",
  productType: "LCI",
  balanceCentavos: 400_000,
  rateType: "percentage_of_cdi",
  ratePpm: 920_000,
  institutionId: "inter",
});
const TESOURO_SELIC = position({
  id: "tesouro",
  name: "Tesouro Selic 2029",
  productType: "TREASURY",
  balanceCentavos: 1_500_040,
  rateType: "other",
  ratePpm: 1_000_000,
  acquisitionDate: "2024-08-12",
});
const SAVINGS = position({
  id: "poupanca",
  name: "Poupança",
  accountType: "savings",
  balanceCentavos: 50_000,
  institutionId: "caixa",
});
const CHECKING_BANK = position({
  id: "checking-inter",
  name: "Conta Inter",
  accountType: "checking",
  balanceCentavos: 200_000,
  institutionId: "inter",
});
const CHECKING_PAYMENT_INSTITUTION = position({
  id: "checking-nubank",
  name: "Conta Nubank",
  accountType: "checking",
  balanceCentavos: 300_000,
  institutionId: "nubank",
});
const FUND = position({
  id: "fund",
  name: "Fundo Multimercado",
  productType: "MULTIMARKET_FUND",
  liquidityMark: "daily",
});
const CDB_UNKNOWN_ISSUER = position({
  id: "cdb-xp",
  name: "CDB Banco Desconhecido",
  productType: "CDB",
  rateType: "fixed_annual",
  ratePpm: 130_000,
  liquidityMark: "daily",
});
const USD_ACCOUNT = position({
  id: "usd",
  name: "Conta Global",
  accountType: "checking",
  currency: "USD",
  institutionId: "inter",
});

function byId(evaluations: readonly PlacementEvaluation[], id: string): PlacementEvaluation {
  const found = evaluations.find((evaluation) => evaluation.position.id === id);
  if (!found) throw new Error(`no evaluation for ${id}`);
  return found;
}

describe("rankReservePlacements", () => {
  it("counts a CDB's fixed spread on top of its share of CDI", () => {
    const spread = { ...CDB, id: "cdb-spread", spreadPpm: 50_000 };
    const { ranked } = rankReservePlacements([CDB, spread], RATES, TODAY);

    expect(ranked.map((entry) => entry.position.id)).toEqual(["cdb-spread", "cdb"]);
    expect(ranked[0]?.yield?.grossAnnualPpm).toBe(
      percentageOfCdiToAnnual(RATES.cdiAnnualPpm ?? 0, 1_100_000, 50_000),
    );
  });

  const all = [
    CHECKING_PAYMENT_INSTITUTION,
    CHECKING_BANK,
    SAVINGS,
    CDB,
    LCI,
    TESOURO_SELIC,
    FUND,
    CDB_UNKNOWN_ISSUER,
    USD_ACCOUNT,
  ];
  const { ranked, excluded } = rankReservePlacements(all, RATES, TODAY);

  it("ranks the liquid, covered positions by net real yield", () => {
    expect(ranked.map((entry) => [entry.position.id, entry.place])).toEqual([
      ["cdb", 1],
      ["tesouro", 2],
      ["poupanca", 3],
      ["checking-inter", 4],
    ]);
    expect(ranked.map((entry) => entry.yield?.realAnnualPpm)).toEqual([
      80_018, 71_768, 9_200, -49_430,
    ]);
  });

  it("shows the tax bracket each ranked position was taxed at", () => {
    expect(byId(ranked, "cdb").tax).toEqual({
      kind: "bracket",
      basisPoints: 1750,
      holdingDays: 608,
    });
    expect(byId(ranked, "tesouro").tax).toEqual({
      kind: "bracket",
      basisPoints: 1500,
      holdingDays: 781,
    });
    expect(byId(ranked, "poupanca").tax).toEqual({ kind: "exempt" });
    expect(byId(ranked, "checking-inter").tax).toEqual({ kind: "none" });
  });

  it("states every reason a position is left out", () => {
    expect(
      Object.fromEntries(excluded.map((entry) => [entry.position.id, entry.exclusions])),
    ).toEqual({
      "checking-nubank": ["payment_institution_balance"],
      lci: ["liquidity_unknown"],
      fund: ["not_covered", "rate_unknown"],
      "cdb-xp": ["institution_unknown"],
      usd: ["foreign_currency"],
    });
  });

  it("claims no yield for a foreign-currency position, which the IPCA says nothing about", () => {
    expect(byId(excluded, "usd").yield).toBeNull();
  });

  it("reaches no guarantee limit with a foreign-currency balance alone", () => {
    const alone = rankReservePlacements([USD_ACCOUNT], RATES, TODAY);
    expect(alone.excluded[0]?.exclusions).toEqual(["foreign_currency"]);
  });

  it("keeps every position exactly once", () => {
    expect(ranked.length + excluded.length).toBe(all.length);
  });

  it("computes FGC headroom per holder and conglomerate", () => {
    const cdb = byId(ranked, "cdb");
    // Inter's conglomerate holds the CDB, the LCI and the checking balance.
    expect(cdb.guarantee).toEqual({
      kind: "fgc",
      institutionId: "inter",
      headroomCentavos: 25_000_000 - 1_025_075 - 400_000 - 200_000,
      headroomIsMinimum: false,
      minimumReasons: [],
      limitCertainlyReached: false,
    });
    expect(byId(ranked, "tesouro").guarantee).toEqual({ kind: "sovereign" });
  });

  it("covers what a payment institution's conglomerate issues, not its balance", () => {
    const rdb = position({
      id: "rdb",
      productType: "RDB",
      rateType: "percentage_of_cdi",
      ratePpm: 1_000_000,
      institutionId: "nubank",
      liquidityMark: "daily",
    });
    const result = rankReservePlacements([rdb, CHECKING_PAYMENT_INSTITUTION], RATES, TODAY);
    expect(result.ranked.map((entry) => entry.position.id)).toEqual(["rdb"]);
    expect(result.excluded[0]?.exclusions).toEqual(["payment_institution_balance"]);
  });

  it("excludes a holder whose conglomerate is at the FGC limit, but not another holder", () => {
    const big = position({
      id: "big",
      productType: "CDB",
      balanceCentavos: 25_000_000,
      rateType: "fixed_annual",
      ratePpm: 140_000,
      institutionId: "itau",
      liquidityMark: "daily",
    });
    const sameHolder = { ...big, id: "same", balanceCentavos: 0 };
    const otherHolder = {
      ...big,
      id: "other",
      balanceCentavos: 0,
      holderDocumentHash: OTHER_HOLDER,
    };
    const result = rankReservePlacements([big, sameHolder, otherHolder], RATES, TODAY);
    expect(result.excluded.map((entry) => [entry.position.id, entry.exclusions])).toEqual([
      ["big", ["fgc_limit_reached"]],
      ["same", ["fgc_limit_reached"]],
    ]);
    expect(result.ranked.map((entry) => entry.position.id)).toEqual(["other"]);
  });

  const anonymous = position({
    id: "anon-1",
    productType: "CDB",
    balanceCentavos: 10_000_000,
    rateType: "fixed_annual",
    ratePpm: 140_000,
    institutionId: "itau",
    liquidityMark: "daily",
    holderDocumentHash: null,
  });
  const fgc = (
    headroomCentavos: number,
    minimumReasons: HeadroomReason[],
    limitCertainlyReached = false,
  ) => ({
    kind: "fgc",
    institutionId: "itau",
    headroomCentavos,
    headroomIsMinimum: minimumReasons.length > 0,
    minimumReasons,
    limitCertainlyReached,
  });
  const guaranteesOf = (positions: ReservePositionInput[]) => {
    const result = rankReservePlacements(positions, RATES, TODAY);
    return new Map(
      [...result.ranked, ...result.excluded].map((entry) => [entry.position.id, entry.guarantee]),
    );
  };

  it("counts an unknown holder's position against every other unknown one", () => {
    const guarantees = guaranteesOf([anonymous, { ...anonymous, id: "anon-2" }]);
    const both: HeadroomReason[] = ["own_holder_unknown", "other_holder_unknown"];
    expect(guarantees.get("anon-1")).toEqual(fgc(5_000_000, both));
    expect(guarantees.get("anon-2")).toEqual(fgc(5_000_000, both));
  });

  it("counts unknown positions against every known holder", () => {
    const known = { ...anonymous, id: "a", balanceCentavos: 6_000_000, holderDocumentHash: HOLDER };
    const other = {
      ...anonymous,
      id: "b",
      balanceCentavos: 1_000_000,
      holderDocumentHash: OTHER_HOLDER,
    };
    const guarantees = guaranteesOf([anonymous, known, other]);
    expect(guarantees.get("a")).toEqual(
      fgc(25_000_000 - 6_000_000 - 10_000_000, ["other_holder_unknown"]),
    );
    expect(guarantees.get("b")).toEqual(
      fgc(25_000_000 - 1_000_000 - 10_000_000, ["other_holder_unknown"]),
    );
    expect(guarantees.get("anon-1")).toEqual(
      fgc(25_000_000 - 10_000_000 - 6_000_000, ["own_holder_unknown"]),
    );
  });

  it("says the limit is only possibly reached when unknown positions are what exhaust it", () => {
    const known = { ...anonymous, id: "a", balanceCentavos: 1_000_000, holderDocumentHash: HOLDER };
    const big = { ...anonymous, balanceCentavos: 30_000_000 };
    const result = rankReservePlacements([known, big], RATES, TODAY);
    expect(result.excluded.map((entry) => [entry.position.id, entry.guarantee])).toEqual([
      ["a", fgc(0, ["other_holder_unknown"])],
      ["anon-1", fgc(0, ["own_holder_unknown"])],
    ]);
    expect(result.excluded.map((entry) => entry.exclusions)).toEqual([
      ["fgc_limit_reached"],
      ["fgc_limit_reached"],
    ]);
  });

  it("says the limit is reached when the holder's own positions exhaust it", () => {
    const known = {
      ...anonymous,
      id: "a",
      balanceCentavos: 25_000_000,
      holderDocumentHash: HOLDER,
    };
    expect(guaranteesOf([known]).get("a")).toEqual(fgc(0, [], true));
  });

  it("shares one FGCoop limit across the cooperative system's positions", () => {
    const rdc = position({
      id: "sicoob-1",
      productType: "CDB",
      balanceCentavos: 10_000_000,
      rateType: "fixed_annual",
      ratePpm: 140_000,
      institutionId: "sicoob",
      liquidityMark: "daily",
    });
    const result = rankReservePlacements([rdc, { ...rdc, id: "sicoob-2" }], RATES, TODAY);
    expect(result.ranked[0]?.guarantee).toEqual({
      kind: "fgcoop",
      institutionId: "sicoob",
      headroomCentavos: 5_000_000,
      headroomIsMinimum: false,
      minimumReasons: [],
      limitCertainlyReached: false,
    });
  });

  it("calls a known holder's headroom a minimum only when unknown money was subtracted", () => {
    const known = { ...anonymous, id: "a", holderDocumentHash: HOLDER };
    const empty = { ...anonymous, balanceCentavos: 0 };
    expect(guaranteesOf([known, empty]).get("a")).toEqual(fgc(15_000_000, []));
    expect(guaranteesOf([known, empty]).get("anon-1")).toEqual(
      fgc(15_000_000, ["own_holder_unknown"]),
    );
    expect(guaranteesOf([known, anonymous]).get("a")).toEqual(
      fgc(5_000_000, ["other_holder_unknown"]),
    );
  });

  it("never covers, suggests or counts a LIG against its issuer's limit", () => {
    const lig = { ...anonymous, id: "lig", productType: "LIG", holderDocumentHash: HOLDER };
    const cdb = { ...anonymous, id: "a", holderDocumentHash: HOLDER };
    const result = rankReservePlacements([lig, cdb], RATES, TODAY);
    const evaluation = byId(result.excluded, "lig");

    expect(evaluation.exclusions).toEqual(["not_covered"]);
    expect(evaluation.guarantee).toEqual({ kind: "none" });
    expect(evaluation.tax).toEqual({ kind: "exempt" });
    expect(evaluation.yield).not.toBeNull();
    expect(reservePositionAdvice(evaluation, false)).toBeNull();
    expect(byId(result.ranked, "a").guarantee).toEqual(fgc(15_000_000, []));
  });

  describe("an assumed or unidentified issuer", () => {
    const known = { ...anonymous, id: "a", holderDocumentHash: HOLDER, balanceCentavos: 1_000_000 };
    const assumed = {
      ...known,
      id: "assumed",
      balanceCentavos: 2_000_000,
      issuerCertainty: "assumed" as const,
    };
    const unidentified = {
      ...known,
      id: "unidentified",
      balanceCentavos: 4_000_000,
      institutionId: null,
      issuerCertainty: "unidentified" as const,
    };
    const elsewhere = { ...known, id: "inter", institutionId: "inter" };

    it("makes a known row beside an assumed one a minimum, but not the assumed row itself", () => {
      const guarantees = guaranteesOf([known, assumed]);
      expect(guarantees.get("a")).toEqual(fgc(22_000_000, ["other_issuer_assumed"]));
      expect(guarantees.get("assumed")).toEqual(fgc(22_000_000, []));
    });

    it("does not carry an assumption to another bank's rows", () => {
      expect(guaranteesOf([elsewhere, assumed]).get("inter")).toMatchObject({
        headroomCentavos: 24_000_000,
        minimumReasons: [],
      });
    });

    it("counts an unidentified one against every bucket in use", () => {
      const guarantees = guaranteesOf([known, elsewhere, unidentified]);
      expect(guarantees.get("a")).toEqual(fgc(20_000_000, ["issuer_unidentified"]));
      expect(guarantees.get("inter")).toMatchObject({
        headroomCentavos: 20_000_000,
        minimumReasons: ["issuer_unidentified"],
      });
      expect(guarantees.get("unidentified")).toEqual({ kind: "none" });
    });

    it("counts it for its own holder only", () => {
      const other = { ...known, id: "b", holderDocumentHash: OTHER_HOLDER };
      const guarantees = guaranteesOf([known, other, unidentified]);
      expect(guarantees.get("a")).toEqual(fgc(20_000_000, ["issuer_unidentified"]));
      expect(guarantees.get("b")).toEqual(fgc(24_000_000, []));
    });

    it("counts it for everyone when its holder is unknown too, without placing it in the bank", () => {
      const anyones = { ...unidentified, holderDocumentHash: null };
      const other = { ...known, id: "b", holderDocumentHash: OTHER_HOLDER };
      const guarantees = guaranteesOf([known, other, anyones]);
      expect(guarantees.get("a")).toEqual(fgc(20_000_000, ["issuer_unidentified"]));
      expect(guarantees.get("b")).toEqual(fgc(20_000_000, ["issuer_unidentified"]));
    });

    it("gives every reason in a fixed order", () => {
      const anonymousAssumed = { ...assumed, id: "anon-assumed", holderDocumentHash: null };
      const row = { ...known, holderDocumentHash: null };
      expect(guaranteesOf([unidentified, anonymousAssumed, row]).get("a")).toEqual(
        fgc(18_000_000, [
          "own_holder_unknown",
          "other_holder_unknown",
          "other_issuer_assumed",
          "issuer_unidentified",
        ]),
      );
    });

    it("names only what was subtracted: the largest known holder's money for an unknown row", () => {
      const smaller = { ...assumed, id: "smaller", holderDocumentHash: OTHER_HOLDER };
      const larger = { ...known, balanceCentavos: 3_000_000 };
      const row = { ...known, id: "anon", holderDocumentHash: null };
      expect(guaranteesOf([row, larger, smaller]).get("anon")).toEqual(
        fgc(21_000_000, ["own_holder_unknown"]),
      );
    });

    it.each([
      ["no balance", { balanceCentavos: 0 }],
      ["a negative balance", { balanceCentavos: -100 }],
      ["another currency", { currency: "USD" }],
    ])("ignores one with %s", (_label, change) => {
      expect(
        guaranteesOf([known, { ...assumed, ...change }, { ...unidentified, ...change }]).get("a"),
      ).toEqual(fgc(24_000_000, []));
    });

    it("leaves a LIG with no identified issuer out of every limit", () => {
      expect(guaranteesOf([known, { ...unidentified, productType: "LIG" }]).get("a")).toEqual(
        fgc(24_000_000, []),
      );
    });

    it("ends the doubt once the issuer is picked or said to be outside the list", () => {
      const outside = { ...unidentified, issuerCertainty: "known" as const };
      const picked = { ...assumed, issuerCertainty: "known" as const };
      expect(guaranteesOf([known, outside, picked]).get("a")).toEqual(fgc(22_000_000, []));
    });

    it.each([
      ["assumed", assumed],
      ["unidentified", unidentified],
    ])("only says the limit may be reached when an %s issuer fills it", (_label, doubtful) => {
      const big = { ...doubtful, balanceCentavos: 25_000_000 };
      expect(guaranteesOf([known, big]).get("a")).toMatchObject({
        headroomCentavos: 0,
        limitCertainlyReached: false,
      });
    });

    it("says the limit is reached when the row and others without doubt fill it", () => {
      const rest = { ...known, id: "rest", balanceCentavos: 24_000_000 };
      expect(guaranteesOf([known, rest, unidentified]).get("a")).toEqual(
        fgc(0, ["issuer_unidentified"], true),
      );
      const own = { ...assumed, balanceCentavos: 25_000_000 };
      expect(guaranteesOf([own]).get("assumed")).toEqual(fgc(0, [], true));
    });
  });

  it("breaks yield ties by headroom, Tesouro Selic first, then by name", () => {
    const fixed = (id: string, institutionId: string, balanceCentavos: number) =>
      position({
        id,
        name: id,
        productType: "CDB",
        balanceCentavos,
        rateType: "fixed_annual",
        ratePpm: 150_000,
        acquisitionDate: "2020-01-01",
        institutionId,
        liquidityMark: "daily",
      });
    const tesouro = { ...TESOURO_SELIC, id: "t", acquisitionDate: "2020-01-01" };
    const result = rankReservePlacements(
      [
        fixed("b-itau", "itau", 1_000_000),
        fixed("a-bradesco", "bradesco", 1_000_000),
        fixed("c-santander", "santander", 0),
        tesouro,
      ],
      RATES,
      TODAY,
    );
    expect(result.ranked.map((entry) => entry.position.id)).toEqual([
      "t",
      "c-santander",
      "a-bradesco",
      "b-itau",
    ]);
  });

  it("excludes what it cannot compute without market data", () => {
    const result = rankReservePlacements(
      [CDB, SAVINGS, CHECKING_BANK],
      {
        cdiAnnualPpm: null,
        selicAnnualPpm: null,
        selicTargetPpm: null,
        ipca12MonthPpm: null,
      },
      TODAY,
    );
    expect(result.ranked).toEqual([]);
    expect(
      result.excluded.every((entry) => entry.exclusions.includes("market_data_unavailable")),
    ).toBe(true);
  });

  it("lets the household's mark settle liquidity only where the product cannot", () => {
    const notLiquid = rankReservePlacements(
      [
        { ...LCI, liquidityMark: "not_daily" },
        { ...TESOURO_SELIC, liquidityMark: "not_daily" },
      ],
      RATES,
      TODAY,
    );
    expect(notLiquid.excluded.map((entry) => [entry.position.id, entry.exclusions])).toEqual([
      ["lci", ["not_liquid"]],
    ]);
    expect(notLiquid.ranked.map((entry) => entry.position.id)).toEqual(["tesouro"]);
  });

  it("labels an unknown product rather than calling it uncovered", () => {
    const result = rankReservePlacements(
      [position({ id: "mystery", productType: "SOMETHING_NEW", liquidityMark: "daily" })],
      RATES,
      TODAY,
    );
    expect(result.excluded[0]?.exclusions).toEqual(["product_unknown", "rate_unknown"]);
  });

  it("shows no yield for a product whose tax it cannot tell, even with a readable rate", () => {
    const result = rankReservePlacements(
      [
        position({
          id: "fixed-income",
          productType: "FIXED_INCOME",
          rateType: "percentage_of_cdi",
          ratePpm: 1_100_000,
          liquidityMark: "daily",
        }),
        { ...FUND, id: "fund-with-rate", rateType: "fixed_annual", ratePpm: 120_000 },
      ],
      RATES,
      TODAY,
    );
    expect(result.ranked).toEqual([]);
    expect(result.excluded.map((entry) => [entry.position.id, entry.tax, entry.yield])).toEqual([
      ["fixed-income", { kind: "unknown" }, null],
      ["fund-with-rate", { kind: "unknown" }, null],
    ]);
  });
});

describe("reservePositionAdvice", () => {
  const { ranked, excluded } = rankReservePlacements(
    [CDB, LCI, { ...LCI, id: "lci-locked", liquidityMark: "not_daily" }, FUND],
    RATES,
    TODAY,
  );

  it("suggests a liquid, covered position outside the reserve", () => {
    expect(reservePositionAdvice(byId(ranked, "cdb"), false)).toBe("suggest");
    expect(reservePositionAdvice(byId(ranked, "cdb"), true)).toBeNull();
  });

  it("warns about reserve positions that are not liquid or not confirmed", () => {
    expect(reservePositionAdvice(byId(excluded, "lci"), true)).toBe("liquidity_unknown");
    expect(reservePositionAdvice(byId(excluded, "lci-locked"), true)).toBe("not_liquid");
  });

  it("warns that a reserve position in foreign currency is not added up, liquid or not", () => {
    const foreign = rankReservePlacements(
      [USD_ACCOUNT, { ...LCI, id: "lci-usd", currency: "USD", liquidityMark: "not_daily" }],
      RATES,
      TODAY,
    ).excluded;

    expect(reservePositionAdvice(byId(foreign, "usd"), true)).toBe("foreign_currency");
    expect(reservePositionAdvice(byId(foreign, "lci-usd"), true)).toBe("foreign_currency");
    expect(reservePositionAdvice(byId(foreign, "usd"), false)).toBeNull();
  });

  it("says nothing about excluded positions outside the reserve", () => {
    expect(reservePositionAdvice(byId(excluded, "fund"), false)).toBeNull();
    expect(reservePositionAdvice(byId(excluded, "fund"), true)).toBeNull();
  });
});
