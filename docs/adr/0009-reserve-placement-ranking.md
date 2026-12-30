---
status: accepted
date: 2026-09-08
---

# Reserve placement: hard filter, then net real yield, with honest tax and liquidity assumptions

Ranking "where to keep the emergency reserve" has to be explainable to a household that will not audit a formula, and the inputs available from the provider are incomplete (rates and due dates, but no explicit "redeemable any day" flag). We therefore rank in two stages, a hard filter and an ordering, and we make the two uncertain assumptions, tax bracket and liquidity, deterministic and visible rather than blended into a score.

## Decision

- **Hard filter first**: a position or option qualifies as reserve placement only if it is redeemable in at most one business day (D+1) and either covered by the FGC or FGCoop or a Tesouro Selic position (FGCoop added 2026-10-02, #21: Sicoob is covered by FGCoop, whose limit is per associated cooperative, CMN Resolution 4,933). Whatever fails the filter is listed apart with the reason ("not liquid", "not covered"), never silently ranked low.
- **Then order by net real yield**: the position's rate, whatever its rate type (percentage of CDI, fixed annual, inflation-linked, or other, where poupança and Tesouro Selic are resolved from the product type), converted to an annual nominal rate with the 252-business-day convention, minus income tax, compared against the 12-month accumulated IPCA. "As % of CDI" is one input form, not the comparison basis. Ties break by remaining FGC headroom for the holder's CPF in that financial conglomerate (R$ 250,000 per CPF per conglomerate, or per cooperative under FGCoop; one holder hash per account, joint accounts are a later refinement if ever needed).
- **Tax bracket**: an existing position is taxed at the regressive-table bracket for its real holding age today, the number the household would pay if it redeemed now; a hypothetical new placement is taxed at the worst bracket (22.5%); when the acquisition date is unknown, the position is taxed at the worst bracket (22.5%) and labelled "acquisition date unknown". LCI/LCA and poupança are exempt. The interpretation layer may explain that the bracket falls with time; the ranking does not anticipate it.
- **Liquidity**: decided by product type where the type settles it (poupança, Tesouro Selic and provider "savings box" products are liquid; a CDB with a due date is liquid only if the household marks it so). When the product cannot tell, the position is shown as "liquidity unknown, confirm" and excluded from the ranking until marked.
- Criteria, thresholds and the FGC constants are data in `packages/core`, covered by unit and property-based tests; no weight is tuned in code branches.

## Considered options

- **Single weighted score mixing yield, liquidity and coverage**: compact but opaque; a household cannot tell why an illiquid CDB with a great rate ranks where it does. Rejected.
- **Always assume the worst tax bracket**: comparable across positions but wrong for the household's actual money; it would understate every position older than six months. Rejected in favour of the "if redeemed today" number.
- **Reference data for liquidity per bank and product**: the most accurate, but a maintenance burden with no source of truth today. Deferred; the household's mark is the fallback until then.

## Consequences

- The `reserve` module depends on the `institutions` reference dataset (ADR-0006) for conglomerate and FGC participation, and on the SGS market data for CDI and IPCA; it never depends on `banking-intel`.
- Every rejection by the hard filter is a first-class output, so the screen and the AI interpretation can state it.
- `getLatestIndicators()` surfaces the Selic **target** rate (series 432), already an annual figure, and (since #22) the effective Selic, the daily series (11) annualised over 252 business days.

## Amendment 2026-10-02 (#22): what the first implementation settled

- **Tesouro Selic earns the effective Selic** (series 11, annualised), not the target: the bond accrues the daily Selic, and the target sits a few basis points above it, which would hand Tesouro Selic an edge over CDI-linked positions it does not have. Poupança keeps the target (432), because its legal rule is written on the target; TR is not fetched, so poupança is understated by the period's TR, and the screen says "Poupança sem TR".
- **Which institution guarantees a position.** A deposit (checking or poupança) is covered by the institution that holds the account, and is not covered at all when that is a payment institution; a bank-issued instrument (CDB, RDB, LC, LCI, LCA, LIG) is covered by its issuer's conglomerate. The issuer defaults to the institution the connection's own label names (`matchInstitutionByLabel` in `packages/core`, which the bank comparison is meant to reuse), and the household's reserve mark can name another or say it is outside the reference list. An unidentified institution excludes the position ("institution not identified"); it is never assumed covered.
- **Product types** are data in `packages/core/src/reserve/products.ts`: each says how liquidity, guarantee, yield and tax are settled. A provider product type that is neither a known covered instrument nor a known uncovered one (funds, equities, corporate debt, COE) is "product not recognised", never assumed uncovered. Tesouro Selic is told apart from other Tesouro bonds by its name, since the provider types them all as `TREASURY`.
- **FGCoop** limits are per cooperative, which the provider does not name, so all of a holder's Sicoob positions share one limit (understating headroom, never overstating it). For the same reason an issuer name that carries the system's brand ("Sicoob Credicitrus") identifies Sicoob, even with a CNPJ the list lacks (amended 2026-12-30).
- **FGC headroom is computed within the household.** It sums only the holder's positions in accounts assigned to this household; reading the same holder's accounts in another household, or unassigned ones, would cross the tenant boundary (ADR-0001). A holder whose accounts are split across households can therefore see more headroom here than they really have; it is a figure for this household's positions, and the interpretation layer must not present it as definitive.
- **Holder with no headroom left** in a conglomerate fails the filter ("FGC limit reached"); the next reais there would not be covered.
- **Tax in the ranking** is each existing position's own bracket today, the "if redeemed now" number, as #22 asks: the ranking compares the household's positions, it does not price a hypothetical new placement (that worst-bracket rule stays for when options the household does not hold are ranked). A product whose tax treatment Feudo cannot tell (an unrecognised or uncovered type) shows no yield at all rather than a gross rate presented as net.
- **Other exclusions**: a position in a currency other than BRL is excluded ("foreign currency"), shows no yield (the IPCA measures inflation in reais only) and never counts toward coverage, which sums BRL balances only; a contract rate the provider did not send excludes the position ("rate unknown"), and so does a missing Central Bank series it depends on, IPCA included for every position ("market data unavailable").
- **The screen** shows the top three as the ranking and the rest under "também avaliados", ranked ones with their place, excluded ones with every reason that applies.
- **Closed positions** (amended 2026-10-22, #102): a position a successful sync stops listing, such as a fully redeemed investment, is closed (`bank_account.closed_at`, CONTEXT.md "Closed account"). It leaves the positions, the ranking and the coverage, and cannot be marked; its existing mark is kept and applies again if the provider lists it again.

## Amendment 2026-12-29: how the two provider rate fields yield

Pluggy quotes fixed income in two fields: `rate` is the percentage of the index and `fixedAnnualRate` the fixed yearly part ("100% CDI + 5%" is 100 and 5; "IPCA + 10%" is 100 and 10). Feudo had read `rate` as the IPCA spread and dropped the CDI spread. The formulas, with `CDI`, `IPCA` and the spread as yearly fractions and `p` as the share of CDI:

- Percentage of CDI: `(1 + p × ((1 + CDI)^(1/252) − 1))^252 × (1 + spread) − 1`, where the spread (`bank_account.spread_ppm`) is zero when the provider sends none.
- Inflation-linked: `(1 + IPCA) × (1 + spread) − 1`, where the spread is `bank_account.rate_ppm`.

A shape Feudo cannot read is unknown rather than guessed: a percentage of IPCA other than 100, an IPCA position with no fixed part, or a CDI position with no percentage stores no rate and is excluded as "rate unknown". Stored rows are corrected by the next sync.

## Amendment 2026-12-30: whose limit, and who issued it

**Holder.** Pluggy sends no holder document on investments, so giving each such position its own limit overstated the headroom. A position's holder is now its own document hash; else the only distinct hash among the accounts of the same connection; else the only distinct hash among the accounts connected by the same user (a Meu Pluggy login is per CPF, ADR-0005, which covers a broker connection listing only investments). Evidence comes from this household's accounts alone, of every type, closed ones included (ADR-0001). Otherwise the holder is unknown and the position may be anyone's: a known holder's headroom is the limit minus their positions and every unknown one; an unknown position's is the limit minus every unknown one and the largest known holder's total. It errs low, except in two cases that can still overstate it: a holder whose accounts are split across households (each sums only its own), and an inferred holder that is wrong, since a joint account can carry the other person's document. The screen and the AI facts say the holder is not informed, and an exhausted limit is only "may be reached" unless the holder's own positions exhaust it.

**Issuer.** This replaces the label as the default issuer of the 2026-10-02 amendment. The order is: the household's pick (including "outside the list"); for a bank-issued instrument with an `issuer` or `issuerCNPJ` from the provider, that entity, matched by CNPJ base and, only without a CNPJ, by name, and unknown (excluded, never the broker's) when it matches nothing, a cooperative system's brand being the exception described under FGCoop above; else the connection's label, which for a bank-issued instrument is said to be assumed. Deposits keep using the label. The provider's free text is shown on screen and never reaches the AI facts (ADR-0004). A name matches a listed legal name once company-form words (S.A., SCFI, "Sociedade de Crédito, Financiamento e Investimento" and the like) are dropped from both, else an institution's name or Open Finance brand whose remaining words are the same; containing one is not enough ("Porto Seguro Financeira" is not Porto Bank). In a name match the word "Brasil" alone does not identify Banco do Brasil when other words come with it.
