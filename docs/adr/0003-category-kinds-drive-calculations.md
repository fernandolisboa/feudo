---
status: accepted
date: 2026-09-02
---

# Calculations read subcategory kinds, never category names

Fixed cost, savings rate and the reserve target all depend on telling income, fixed spending, variable spending and internal transfers apart, and households will rename, add and reassign subcategories over time. We therefore give every subcategory exactly one kind, `income | fixed | variable | transfer`, and every calculation in `packages/core` reads only the kind. Category and subcategory names exist for people; no rule, sum or ranking ever branches on a name.

## Decision

- Categories are fixed by the product; households cannot create them. Subcategories are shipped by the product with a default kind, and a household may add its own subcategories and override the kind of any subcategory for itself.
- Credit-card purchases are spending on the purchase date, each installment on its own date; the card bill payment is an internal transfer, never spending.
- Internal transfers are detected by pair matching: same amount, opposite direction, at most two business days apart, both accounts assigned to the household, confirmed when the counterpart document hash stored on the transaction matches the keyed hash of one of the household's synced account holders (see ADR-0008; the document itself is never stored). Pairing belongs to the `ledger` module and is re-run whenever an account joins the household. A user can always mark a transaction as an internal transfer by hand.
- Precedence: manual categorization beats household rules, household rules beat product defaults, product defaults beat the provider's own category. Recurring-spend detection only suggests a `fixed` kind; nothing changes kind silently.
- Fixed cost is the sum of spending in subcategories of kind `fixed`. Average fixed cost is the mean over the last six complete months, computed with at least three; with fewer, the value is labelled an estimate that names the months used. Reserve target = reserve multiple (default 6, range 3 to 12) × average fixed cost, recomputed at month close; the household is notified only when it moves by more than 10%.

## Consequences

- Unit tests for every calculation use fixtures keyed by kind, so renaming a subcategory can never break a test or a number.
- Any new kind is a domain change that touches every calculation; it needs a new ADR, not a migration.
- A transaction with no subcategory has no kind and is reported as uncategorized; it counts in no total until categorized. This makes gaps visible instead of silently miscounting them.

## Amendment 2026-09-26 (#15): only manual choices are stored

The taxonomy ships as data in `packages/core/src/ledger/categories/` (thirteen fixed categories, each subcategory with its default kind), together with the mapping from Pluggy's category names and a short list of product default rules for unambiguous statement descriptions (card bill payment, condominium, IPTU, IOF, and similar). A provider category that is too generic to guess (a plain PIX or TED transfer, "Other", a bare top-level bucket) maps to nothing, so the transaction is reported as uncategorized instead of landing in a catch-all.

Categorization is resolved by one pure function each time transactions are read, in the precedence above; only a member's manual choice is persisted (`transaction_categorization`, keyed by transaction and scoped through its account like the transaction itself). Household rules, subcategories and kind overrides are household-scoped tables. Consequences: a rule applies at once to every past and future transaction, so "apply on sync" and "apply on demand" are the same thing; an account moved to another household keeps its manual choices, as ADR-0001 requires, while the destination's rules replace the source's (a manual choice pointing at a subcategory only the source household has falls back to the destination's rules); and nothing needs re-running after a sync, a rule change or a move. A rule matches when its normalized pattern appears as a whole-word sequence in the normalized description (upper case, accents and punctuation stripped); when several rules match, the most specific (more words, then longer) wins, then the newest. Recurring-spend detection runs over the last three complete months and only lists subcategories a member may mark as fixed.

## Amendment 2026-09-28 (#16): internal transfers are paired at read time

Pairing runs where categorization runs: each time transactions are read, one pure function in `packages/core/src/ledger/transfers/` pairs the household's transactions and resolves each one's categorization and kind. Only a member's internal-transfer mark is persisted (`internal_transfer_mark`, keyed by transaction and scoped through its account, so it travels with a moved account). "Re-run when an account joins the household" therefore holds by construction: the next read pairs over the accounts the household has now, and a pair whose other account left is simply not found again.

- A pair is a debit and a credit on two different accounts of the household, same currency and same absolute amount (direction comes from the transaction type, never from the sign, because Pluggy signs card amounts the other way round), at most two business days apart. Business days are weekdays; national holidays are not modelled, and a miss is what the manual mark is for. The counterpart document on each leg is evidence, read against the other leg's account holder: the same document confirms; a different CPF rejects (the money went to or came from another person) unless that CPF is itself one of the household's account holders, which covers a joint account reported under the other partner's document; a different CNPJ says nothing, because a card bill paid by Pix or boleto names the card issuer and a move to a broker names the broker. When the other leg's holder is unknown (a bank that does not send it), a document that belongs to any of the household's account holders confirms and anything else says nothing, so a missing holder never hides a real transfer. A candidate with a confirming leg and no rejecting one is confirmed; one with no evidence either way still pairs, unconfirmed.
- When one transaction could pair with several, candidates are ranked (confirmed first, then fewer business days, then fewer calendar days, then transaction ids) and taken greedily, so the result does not depend on read order and no transaction is in two pairs.
- Precedence, highest first: internal-transfer mark, manual categorization, detected pair, household rule, product default, provider category. A mark of "not a transfer" also drops a transfer-kind categorization, leaving the transaction uncategorized for the member to choose. A manual categorization of a non-transfer kind keeps the transaction out of pairing.
- An internal transfer's kind is always `transfer`, whatever kind override the household set; its subcategory is the one it already resolved to when that is of kind transfer (an investment movement, a card bill caught by the default rule), else "Pagamento de fatura" when either account is a credit card, else "Entre contas da casa".
- A month is read with a margin on each side of twice the longest calendar span two business days can cover (eight days, `pairingReadRange`), so a transaction near the month boundary is read together with its own candidates and with the candidates that compete for them, and pairs the same way in both months. A longer chain of equal amounts days apart can still pair differently in the two months; the manual mark settles such a case.
- Credit cards: Pluggy lists each installment as its own transaction, dated on its own day with the installment's amount (the original purchase date and total live in `creditCardMetadata`, which Feudo does not read), so storing the transaction date is what "each installment on its own date" means. The bill payment is a checking debit paired with the card's credit; when the card is not connected, the product default rule for "PAGAMENTO FATURA" already gives it kind transfer.
- Income is the sum of transactions of kind income (credits add, debits subtract) and spending the sum of kinds fixed and variable (debits add, credits such as refunds subtract), per currency. Internal transfers and uncategorized transactions count in neither.

## Amendment 2026-10-01 (#20): the reserve target is recorded once a day and notifies above a 10% move

The reserve target (reserve multiple × average fixed cost) needs two different things from the same calculation: a page that always shows the live number, and a notice that only fires on a real move, not on every daily recomputation's small wobble. We keep `packages/core` the single source for both and split "live" from "recorded" at the web layer.

- `packages/core/src/ledger/dashboard.ts` exports `averageFixedCost({ month, lines })`, the average fixed cost calculation made public, alongside a per-window-month breakdown (`fixedCentavos: number | null`, `null` a gap). `buildLedgerDashboard` is rewritten to call it, so the Visão geral tile and the Reserva page read the exact same number from the exact same function; neither can drift from the other by having its own copy of the window logic.
- `packages/core/src/reserve/` adds `computeReserveTarget(average, multiple)` (the reserve multiple's `3..12` range constants move here from `households/validation.ts`, the single source now; the Reserva page and onboarding form import them from `@feudo/core`) and `shouldNotifyReserveTargetChange`, comparing a newly computed target against the previous one **rescaled to the current multiple** (`previousAverage × currentMultiple`) before asking whether it moved by more than 10% (`RESERVE_TARGET_NOTICE_THRESHOLD_BASIS_POINTS = 1000`, integer basis-point math, strictly greater than, not at or above). Rescaling first is what makes a multiple change alone unable to trigger a notice: the household's own average fixed cost did not move, so the rescaled comparison never does either. Both the live target and the rescaled previous target are floored at zero before anything is compared or shown as a target (`max(0, average) × multiple`); the record keeps the raw, possibly negative average (`averageFixedCostCentavos`), only the stored `targetCentavos` is floored — so a household whose fixed-cost refunds outran its fixed-cost debits sees that fact on the average tile without ever being notified about a swing away from a negative target that never existed as a number to defend.
- The web layer (`apps/web/src/modules/reserve/`) adds two household-scoped tables: `reserve_target_record` (one row per household per closed month: the average, months used, estimate flag, multiple, target and currency used) and `reserve_target_notice` (created only when the rule above fires: the rescaled previous target, the new target, and a per-household `dismissed_at`). The daily job (`runReserveMonthCloseStep`, composed into `/api/cron/daily`) closes the household-local month before the current one (resolved in the household's own time zone, default America/Sao_Paulo) for every household, skipping a household already closed for that month (idempotent) or with no categorized month in its window at all. The Reserva page itself never reads these tables for its own numbers: it computes the same live window the job would use right now, through the same `readHouseholdDashboardLines` entry point the ledger slice exports (shared with the overview), so a member never sees the page disagree with what the next month close will record. The record and notice tables exist only to back that one comparison — "did the target move enough since last time to say something" — and the dismissible notice itself; a month-close history view is not built yet (future work).

### Consequences

- A household that only changes its reserve multiple sees the Reserva page's live numbers update immediately, with no record written and no notice created, even though the multiple is itself a household-settings write.
- The month-close job is append-only and per-household error-isolated (one household's failure, caught, counted and logged, never fails the run for the rest), matching the shape `sync.syncAllConnections` already established for the same reason.

## Amendment 2026-11-25: the amount is part of what makes two transactions the same

A generic statement description ("Transferência enviada pelo Pix", "Pagamento de boleto", a person's name) covers unrelated payments, while two transactions with the same description and the same amount usually are the same payment again. Matching by description alone therefore dragged unrelated transactions into one category, both through rules and through suggestions.

- A household rule may be bound to an amount: `categorization_rule.amount_centavos`, a positive integer of centavos, always together with `amount_currency` (ADR-0002: an amount carries its currency); both `null` means any amount, as before. The rule matches when the transaction's absolute amount and its currency both equal the rule's (direction still comes from the transaction type, never the sign). Neither is read from the form: the member only ticks "only this amount", and the rule takes the absolute amount and currency of the transaction being categorized, read under the household's scope. A transaction of zero has no amount to bind to: the option is not offered, and if the flag arrives anyway the category is saved and no rule is created. Product default rules stay unbound.
- The schema change shipped in two steps (docs/runbooks/database.md, expand first): the first migration only added the columns, their checks and a unique key on (household, pattern, direction, amount, currency), and kept the older unique key on (household, pattern, direction) for the release still running during that deploy, whose upsert still named it; during the minutes both releases served traffic, or after a rollback to it, an amount-bound rule applied to any amount at read time until the new code served again, and nothing persisted was affected, because only manual choices are stored. The contract step (2026-11-25, the pull request that introduced the transaction link) drops the older key now that no running release upserts on it: a household may hold several rules on the same pattern and direction as long as their amounts differ.
- "The same amount" tolerates installment rounding: two absolute amounts in the same currency count as the same when they differ by at most 10 centavos and at most 1% of the larger (integer math, one helper in `packages/core/src/ledger/categories/same-amount.ts` shared by rules and suggestions). Exact beats near: among matching amount-bound rules the nearest amount wins, and a suggestion uses the near amounts only when no history has exactly the amount. The count of pending transactions that share the amount is what the amount-bound rule would take: every one within tolerance, exact or near. The rule still stores and shows the exact amount it was created from.
- Precedence among household rules: amount-bound rules come before unbound ones, then the 2026-09-26 ordering (more words, then longer, then newest) applies within each group. The rest of the chain (mark, manual choice, pair, household rule, product default, provider category) is unchanged.
- The categorization suggestion prefers the same amount: among categorized history matching the proposed pattern in the same direction (pairing-only categorizations still excluded), the subcategory most often given to the rows of the same absolute amount and currency; with no such row, the subcategory every matching row agrees on; when they disagree, no suggestion from history, and the screen says so apart from having no history at all (credits keep the income fallback). Guided categorization pre-ticks "create rule" only when another uncategorized transaction shares both pattern and a non-zero amount, and then pre-ticks the amount binding too.

## Amendment 2026-11-25: taxonomy additions, more product default rules, installment-marker normalization

The product taxonomy had no home for a one-off purchase or sale of an asset, for profit
distributions as distinct from salary, for domestic services, for regular support to relatives, or
for games mixed with betting; a long tail of common, recognisable merchants resolved only through
whatever category the provider guessed. All additive: no id removed or renamed.

- Five new product subcategories: `investments.assets` (transfer), `income.profit-distribution`
  (income), `housing.domestic-services` (variable), `other.family-support` (variable),
  `leisure.betting` (variable). Two label changes, ids unchanged: `leisure.gaming` is now "Jogos"
  (games only), `financial.taxes` is now "Impostos e taxas". The Pluggy categories `Gambling`,
  `Lottery` and `Online bet` now map to `leisure.betting` instead of `leisure.gaming`.
- `PRODUCT_DEFAULT_RULES` gained 85 patterns for recognisable Brazilian and international merchants
  (streaming and AI subscriptions, pharmacies, delivery apps, marketplaces, personal care,
  clothing, travel, gaming platforms, vehicle taxes, fuel, tolls, utilities, health insurers,
  groceries), still all `direction: "debit"`.
- Product default rules carry exactly one precedence: declaration order. The first rule in
  `PRODUCT_DEFAULT_RULES` whose pattern matches wins, nothing else; there is no sort by word count
  or length. Every more specific pattern (a merchant's own card-bill prefix, an operation marker,
  a longer merchant name that contains a shorter one) is declared before the pattern it would
  otherwise be shadowed by, and a structural test over the whole array checks that no earlier
  pattern's tokens form a contiguous run inside a later, differently-categorized one. Three things
  change among the rules that existed before this amendment as a result: an operation marker
  (`CONDOMINIO`, `IPTU`, `IPVA`, `IOF`, `TARIFA`, `CESTA DE SERVICOS`) now also wins over `IFOOD`,
  `UBER`, `99APP`, `NETFLIX` and `SPOTIFY` on a statement line that carries both (for example,
  "IOF DE NETFLIX" becomes `financial.taxes`); among the card-bill family and the operation markers
  themselves, the earlier-declared one wins on a line that carries two (for example, a line with
  both `TARIFA` and `IPTU` is now `housing.property-tax`, because `IPTU` is declared first); and an
  earlier-declared merchant wins over a later one when both could match the same line. The
  pharmacy rules (`DROGASIL`, `DROGARIA`, `DROGARIAS`, `DROGA RAIA`, `RAIADROGASILSA`,
  `PAGUE MENOS`, `FARMACIA`) are declared before every delivery rule, old and new, so a delivery
  app's own pharmacy line (`IFOOD FARMACIA X`, `UBER EATS DROGARIA X`) resolves to
  `health.pharmacy`. This does not touch `orderRules`, which still breaks a household rule's
  token-count tie with the longer pattern, by design (a household's own, more specific rule should
  win).
- `normalizeDescription` (`description.ts`) strips a trailing installment marker from a
  transaction description: `PARC` plus exactly two digits, followed by a second two-digit group
  (the card issuer's "/10"), either as its own token or glued to the truncated merchant name it
  follows ("SOME STOREPARC03" normalizes the same as "SOME STORE PARC03/10"). Only at the end of
  the text, and only with two-digit numbers on each side, so a merchant name that happens to
  contain "PARC" elsewhere is left alone; stripping runs in a loop so several installments
  restated on one line reach their final shape in one call, and a text that is only the marker is
  left as it normalizes rather than stripped to nothing. The total is required here because a
  description always carries one. A rule pattern stored before this normalization existed can
  carry only the counter, with no total (`rulePatternFromDescription` already dropped the total as
  a purely numeric token, leaving "SOME STORE PARC03" on the stored row); a second function strips
  that optional-total shape, called once by `orderRules` while it prepares every rule's pattern for
  ranking, never at match time and never on a transaction description. Stripping that would leave
  a pattern shorter than `RULE_PATTERN_MIN_LENGTH` (owned by `packages/core`, imported by the web
  form validation rather than duplicated) keeps the stored pattern as it is, so a stored "XPARC03"
  never becomes the one-letter "X" and a stored "PARC03" never becomes empty. A stored pattern
  kept as stored by this floor (a merchant name of one or two characters followed by the counter)
  no longer matches new installments, whose descriptions lose the marker; the household's next
  categorization of that merchant proposes a rule on the description as it is now. The ledger
  search folds a query and a row's description the same way, without the marker-stripping step, so
  a member can still find an installment by its marker.
- Known limitation: a merchant token on a transfer line (a Pix to a person or company whose name
  contains it, or a co-branded card's bill paid under a description outside the card-bill family)
  is filed as that merchant's category; a household rule or a manual choice overrides it.

## Amendment 2026-11-25: the transaction link, recommended, never silent

Pairing (the 2026-09-28 amendment, #16) only ever joins two **different** accounts, and does it without asking. Two more shapes turned up in real households: a savings-pot withdrawal that only exists to fund a bill paid moments later on the same account, and an inflow and an outflow on the same account and day that cancel each other (a reimbursement, a payment and its refund). Neither is a transfer between the household's own accounts, so pairing cannot and should not claim them; both are common enough, and ambiguous enough, that Feudo only ever recommends joining them, and a member decides.

- A **transaction link** is a member's confirmed statement that one debit and one credit on the _same_ account belong together, of one of two kinds fixed at confirmation: `offset` (the two cancel each other; both are forced into kind `transfer`, categorized as the product subcategory `transfers.pass-through`, so neither counts as income nor spending) or `funding` (one side only moved money to cover the other; categorization and kind stay exactly as they already resolved, and the link is an annotation both rows carry). A transaction is in at most one link (`transaction_link`, unique on each of `debit_transaction_id` and `credit_transaction_id`, scoped through the two transactions' accounts like `internal_transfer_mark`: every read and write proves both are currently in the session's household, and confirming re-checks, inside the write, that the pair is still a valid suggestion shape so a crafted request cannot join arbitrary transactions). Undoing a link deletes it, so the pair may be suggested again; a household's "this is not a link" is recorded separately (`transaction_link_dismissal`, household-scoped like `categorization_deferral`) and never links.
- A **link suggestion** is pure and deterministic (`packages/core/src/ledger/transfers/links.ts`): a debit and a credit on the same account, same currency, equal non-zero absolute amount, same household-local day, where neither is already an internal transfer (a mark of either value, or a detected pair), neither is already linked, and the pair was not dismissed; no suggestion when both sides already resolve to the same subcategory, since a charge and its refund categorized alike already net out. One-to-one regardless of input order: competing candidates for the same transaction are ranked by the closest `occurredAt` when both legs have one, then by transaction id, and taken greedily. Its kind is `offset` when neither side resolves to kind transfer on its own, `funding` otherwise. Computed over the same window and household currency as guided categorization; never applied until a member confirms it.
- Precedence at read time, highest first: a mark of `true`, confirmed `offset` link, manual categorization, detected pair, household rule, product default, provider category. A mark of `false` keeps its own, narrower precedence (beats detection and categorization, drops a transfer-kind categorization) but never blocks a confirmed `offset` link: it only ever meant "do not pair this as an internal transfer," not "never force this into transfer," so both legs of a confirmed offset link still resolve into kind transfer whatever mark either one carries, unless a leg is itself marked `true`. A linked transaction, either kind, is never a candidate for automatic pairing. An `offset` link's forced categorization carries the distinct source `link` (`CategorizationSource`), never `internal_transfer`: the transaction did not detect as a transfer on its own, a member's confirmed link made it one, and the row must read that way rather than as if Feudo had detected a transfer between the household's own accounts. A `funding` link changes no categorization and so carries no source of its own.
- A `link`-sourced categorization is excluded from guided categorization's suggestion history, the same way a `internal_transfer`-sourced one is: it says "this is plumbing for another transaction," not anything about the description's own meaning, so it must not teach a rule or a suggestion to miscategorize an unrelated transaction that merely shares the text.

## Amendment 2026-12-27: rules name the counterparty, known spending is not paired away

On real statements four things went wrong. A proposed rule kept the bank's operation words
("TRANSFERENCIA ENVIADA PELO PIX"), so saving it captured every outgoing Pix. Card purchases and
recognized spending were paired with an unrelated credit of the same amount and vanished from the
totals as transfers. Money going out could become income because the provider said so. And common
statement words had no product default.

- **Patterns name the counterparty.** `description.ts` lists the operation prefixes banks put
  before a name (Pix, transfer, QR payment, debit or credit purchase wordings) and strips one, so
  the several wordings of one payee yield the same pattern. A pattern made only of operation words,
  company suffixes and numbers is **generic**. FATURA, DEPOSITO, SALDO, RESERVADO, RETIRADO,
  RESGATE and APLICACAO are not generic: each names a specific movement. The proposal is the
  longest run of non-numeric tokens that is not generic, taken after removing the city and country
  one card issuer appends; when there is none, nothing is proposed. That location is removed only
  from the proposal, never by `normalizeDescription`, so stored patterns that contain it still
  match. A line with no proposal is compared to others by its exact normalized description, both
  for history suggestions and for recurring spend.
- **Stored rules are read the same way.** `orderRules` strips the operation prefix from a stored
  pattern when the rule has a direction and what remains is at least `RULE_PATTERN_MIN_LENGTH` and
  not generic. A rule with no direction keeps its pattern, since dropping "ENVIADA" would extend it
  to money received. Stored rows are not rewritten, so two of them reduced to the same text are both
  listed; the newest wins, and removing it revives the older one.
- **A generic text is too broad only without an amount.** A rule with a generic pattern that covers
  any amount is never applied (the matching in `categorize` skips it, which corrects existing rows
  with no data migration); it stays listed, marked as too broad, and the form refuses to create new
  ones. Bound to one exact amount the same text is narrow, so it applies and can be saved.
- **The merchant outranks the issuer's location.** Amount-bound rules still come first, nearest
  amount winning. Among unbound rules on a line with an appended location, the one naming more of
  the merchant (the description without the location) wins, then the newest; the length that comes
  from the city counts for nothing, and a rule that is only the city still applies when no merchant
  rule matches. Lines without a location keep the `orderRules` order.
- **Pairing needs more than an equal amount.** A debit on a credit-card account is a purchase (the
  bill payment is a credit on the card), so it is never a pairing candidate unless a member marked
  it. A leg that already resolves to a non-transfer kind through a household rule, a product default
  or the provider pairs only when the counterpart document confirms the pair. Unconfirmed pairs need
  both legs uncategorized, of kind transfer, or marked. Confirmed pairs still outrank rules.
- **The provider cannot turn a debit into income.** A provider category that maps to a subcategory
  whose product kind is `income` is ignored for money going out.
- **More product defaults**: further card-bill wordings, savings-pot and fund movements, federal and
  state tax collection, and common words for rent, condominium, utilities, telecom, subscriptions,
  parking, fuel, care, health, pets, restaurants, groceries and retail. Declaration order remains
  the only precedence: card bill and operation markers first, older merchant rules before the new
  ones, so delivery, pharmacy and marketplace lines still win. Among the new ones, pets and dentist
  come before the broader "CLINICA", and groceries before restaurants ("PADARIA E CONFEITARIA").
- Known limits: product defaults match single words, so a person's or company's name containing one
  ("SALAO", "PET", "MODAS") is filed there until a rule or manual choice says otherwise; a transfer
  between own accounts whose line carries a recognized word, or whose provider category is not a
  transfer, pairs only with a confirming document or a member's mark; operation wordings and issuer
  location formats not listed here are not stripped; an installment marker glued to a merchant name
  and followed by an appended location shortens the proposal to the words before it.

## Amendment 2026-12-27: a household chooses the day calculations count from

A household that started pooling its money on some day gets nothing true out of a total, average or reading that mixes in what came before, while the history itself is still worth keeping.

- `household_settings.analysis_start` (nullable date, null meaning everything counts) is the single cutoff for every household calculation and analysis. It is not per account: individual accounts count from the same day as joint ones. `bank_account.shared_since` is a separate fact shown to the household and cuts nothing.
- The cut is on the transaction's household-local day, applied after internal transfers and links are resolved over everything read, so a pair whose legs straddle the start stays a transfer.
- Core receives `analysisStart` as a required input. The average fixed cost leaves out, rather than counting as gaps, every month not complete since the start; a monthly series keeps the partial start month.
- Transactions before the start stay listed, searchable, categorizable and exportable. Categorization suggestions may learn from them, since naming a payee is not a financial calculation.
- `reserve_target_record.analysis_start` keeps the start each recorded average was computed with. A previous record with another start counts as no previous record, so changing the start never notifies by itself, the same principle as the reserve multiple.

## Amendment 2026-12-29: scheduled rows count from their day

A bank lists some transactions before they happen (a card installment, a payment set for later in the month), and counting them made a month "so far" include money that had not moved.

- A row dated after today in the household's time zone is scheduled. It counts in no total of the current month (Visão geral's tiles, category bars and chart, Transações' totals line, the uncategorized notices) until its day.
- The scheduled count leaves internal transfers out on both screens, and a scheduled transfer is counted only among the transfers left out of the totals.
- The split is done by the caller with core's `splitScheduled`. `readHouseholdDashboardLines` still returns scheduled rows, because guided categorization, its counts and link suggestions offer them.
- Averages and the reserve target are unaffected: they read closed months only, which hold no future day.

## Amendment 2026-12-29: links of removed transactions

2026-12-29: a link with a leg the provider removed (ADR-0005) is hidden and returns with the leg, unless confirming a new pair with the surviving leg replaced it.

## Amendment 2026-12-29: what is never suggested, and what a member can turn down

- A credit on a credit-card account never gets the "money coming in is income" suggestion, and an AI suggestion of kind income is dropped for it, since the model is not told the account type (ADR-0014). A credit whose description has one of the words ESTORNO, ESTORNADO, ESTORNADA, DEVOLUCAO, DEVOLVIDO, DEVOLVIDA, REEMBOLSO or REEMBOLSADO does not get the income suggestion on any account. The household's own history still decides first. This changes suggestions only, never a categorization or a number.
- A transaction in a visible confirmed `offset` link cannot be categorized: the link outranks a manual choice, so the write is refused instead of stored with no effect.
- A household can dismiss a fixed-cost suggestion for a subcategory (`fixed_suggestion_dismissal`, household-scoped, no author kept). It hides the suggestion and changes no kind.

## Amendment 2027-01-01: a calculation start per person (#231)

People do not all begin sharing money on the same day. One household date either counts what a newcomer spent before joining or drops what the others already shared. This replaces the first, third and fifth points of the 2026-12-27 amendment, and its second point now holds only between accounts that share a start.

- Each member follows `household_settings.analysis_start` unless they have a date of their own (`member_analysis_start`, one row per household and member, removed with the membership). The owner or an admin sets it, never after today.
- An account counts once, from the earliest start among its people (`bank_account_person`, the owner included; ADR-0005). No date at all is earlier than any date. A person without a member row follows the household.
- A transfer between accounts with different starts is paired only when both legs count, each on its own day. Before that it is ordinary spending or income for the side that counts, even when the documents would confirm the pair: a leg left without its pair this way, which only a product default rule or the provider's category called a transfer, is uncategorized until someone categorizes it. A manual choice and a household rule stand. A member's internal-transfer mark on either leg still wins and carries to the other.
- Month totals and series count every counted row from the earliest start.
- An average uses only complete months in which everyone counts. The basis of a reference month is the latest start, among the people who have an account, whose first complete month is before it; the average reads the accounts that had started by then, from that first complete month. Until a newcomer has one complete month, the previous group's average stands and the screen says so. No basis means no average.
- `reserve_target_record.analysis_start` keeps the basis start, and `analysis_group_hash` a hash of who had accounts and from when. A previous record with another basis start or another hash counts as no previous record, so a date change or a person entering or leaving never notifies by itself. A record from before this amendment has no hash and counts as before, except once someone has a date of their own. A notice already raised is hidden when the basis start moves; a change of people alone hides it only when someone has a date of their own.
- The analyst receives one date and no names (ADR-0004, 2027-01-01).
