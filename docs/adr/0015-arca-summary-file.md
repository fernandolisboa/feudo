---
status: accepted
date: 2026-12-28
---

# A summary file for Arca: the person's own balances and average income

Arca, a separate app for planning a move abroad, needs each person's balances, investments and
income, which Feudo already holds. A member downloads them from Configurações > Privacidade as a
small versioned JSON file and opens it in Arca (fernandolisboa/arca#630). Feudo sends nothing to
Arca.

## Decision

- **Not the LGPD export.** The export (ADR-0008) holds every transaction with its description, far
  more than Arca needs, and lacks the computed category, so it cannot give income. It is unchanged.
- **Format.** `feudo-arca-summary`, version 1, a strict schema in
  `packages/core/src/arca-summary/`, with a synthetic example document beside it that Arca copies.
  Any change to the shape, or to the list of income categories, is a new version.
  - Positions: the Feudo account id as an opaque reference, kind (`cash` for checking and savings,
    `investment`), product type, institution, account name, balance in minor units, currency, the
    household day it was last read and whether it is joint. Credit cards, closed accounts and
    negative balances are left out; a zero balance stays.
  - Incomes: one entry per product `income.*` subcategory, with the monthly average in the household
    currency and the months used.
  - Never: transactions, descriptions, document hashes, e-mail, sessions, other members' accounts.
- **Whose.** The accounts the person connected that are assigned to the active household.
- **Income rules.** All deterministic, in `packages/core`:
  - The whole household's ledger is read the way every other figure reads it, so internal transfers
    and links are resolved over everyone's accounts and the analysis start applies. Only then are
    the rows on the person's own accounts kept, closed and card accounts included, since their past
    income was real.
  - The window is the income average's (up to six complete months, from the first with income), and
    every category divides by those same months, so the entries add up to the person's average
    income apart from rounding.
  - A category is netted: a reversal debit subtracts. One left at zero or below is omitted.
  - Any other subcategory that counts as income (a household's own, or a product one the household
    set to income) is sent as `income.other`.
  - Income in another currency is omitted: a household aggregates only its own (ADR-0002).
  - Income on a joint account counts in full for whoever connected it. Feudo does not know the
    split; Arca asks the person for their share.
- **Download.** `POST /api/export/arca`, with the export's protections (cross-site refusal, quota
  taken atomically with the access-log write, never cached). It needs accepted terms, unlike the
  export, which is a data-subject right. 10 per user per rolling 24 hours, recorded as a
  financial-data access of kind `arca_summary`, without amounts.

## Consequences

- Another app depends on this shape: the example document is a contract test on both sides.
- A new income subcategory in the taxonomy fails a test until the format decides about it.
