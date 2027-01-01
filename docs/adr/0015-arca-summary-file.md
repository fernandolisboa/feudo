---
status: accepted
date: 2026-12-28
---

# A summary file for Arca: the person's own balances and average income

Arca, a separate app for planning a move abroad, needs each person's balances, investments and
income, which Feudo already holds. A member downloads them from Configurações > Privacidade as a
small versioned JSON file and opens it in Arca (fernandolisboa/arca#630). Feudo sends the file to no
one; since ADR-0016 the person can instead authorize Arca to read the same summary.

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
    and links are resolved over everyone's accounts and the calculation starts apply (ADR-0003,
    2027-01-01), with the months of the averages' basis. Only then are
    the rows on the person's own accounts kept, closed and card accounts included, since their past
    income was real.
  - The window is the income average's (up to six complete months, from the first in which the
    person's own accounts have income), and every category divides by those same months.
  - While the basis is still the previous group (ADR-0003, 2027-01-01), a newcomer's accounts are not
    in it, so their summary carries positions and no incomes.
  - A category is netted: a reversal debit subtracts. One left at zero or below is omitted, so the
    entries add up to the person's average income apart from rounding, except when a whole category
    nets negative (a debit filed by hand under an income subcategory with no credits to offset):
    then the entries add up to more. The person checks each line in Arca before saving.
  - A bank that stopped syncing counts as months without income, which lowers the average. An income
    entry carries no read date; a reader should warn when a position's `readOn` is older than the
    last month used.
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

## Amendment 2026-12-28: names may be null (#190)

`institution` and `name` accept null, still in version 1: the format had no reader yet when this
changed. The downloaded file always carries both names. A summary read by Arca without permission for
names (ADR-0016) carries null in both, and its positions are ordered by reference, because the usual
alphabetical order would hint at the hidden names. A second example document, without names, sits
beside the first and is part of the same contract.

## Amendment 2027-01-01 (#230): `joint` covers both kinds

A position's `joint` is true for any account labelled `shared`, whether its owner marked it joint or shared (ADR-0005, amendment of 2027-01-01). The kind and the account's people are not in format version 1, and the file does not change.
