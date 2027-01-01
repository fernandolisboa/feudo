# Feudo

Household finances for people who pool their income: a shared ledger synced from their banks, an emergency-reserve target with placement ranking, and a scored view of how well banks serve the household.

## Language

### People and tenancy

**Household**:
The tenant. A group of people who pool income and manage money together. Every piece of financial data belongs to exactly one household.
_Avoid_: family, couple, team, workspace, tenant (in user-facing text)

**User**:
A person with a login. A user can belong to several households at once and works inside one at a time, the active household.
_Avoid_: account (reserved for bank accounts), customer

**Membership**:
The link between a user and a household, carrying the user's role in it.

**Terms acceptance**:
A user's recorded acceptance of the terms of use and the privacy policy, which share one version and are accepted together: at sign-up, and again before using Feudo whenever a newer version is published. It is also cleared, and asked again, when a password reset or magic link, not the sign-up's password, confirms the e-mail. A user who has not accepted the current version can still delete their account, and export their data when they have an active household, without accepting it (ADR-0008).
_Avoid_: consent (that is the bank-connection consent), agreement

**Data export**:
A user downloading their own data as one JSON file: their login identity with sign-in sessions and terms acceptance, preferences and tutorial state, memberships (each with the person's **Own start** there), provider-credential dates, consents, connections, the Arca connection (app, household, scopes and date, never a token), accounts (positions included), transactions of those accounts, the annotations they authored and their own access-log entries. Household-wide data (settings, invites, analyst readings) and short-lived usage controls stay out, with one exception: a household's chosen AI model families and whether it has a key registered export too, but only to the member who last changed them (never the key itself, ADR-0013). It needs an active household, because the access log records each export in one. It never carries another user's data, credentials or document hashes; it is limited to 3 per user per rolling 24 hours and each one is recorded as a financial-data access of kind export (ADR-0008).
_Avoid_: backup, download (as a noun in code), report

**Arca summary**:
A small versioned JSON file a member downloads from Configurações > Privacidade to open in Arca, a separate app: the balances of the accounts and investments they connected in the active household (no credit cards, closed accounts or negative balances) and their average monthly income per income subcategory. It holds no transaction, description, document hash, e-mail or other member's account, Feudo sends the file to no one, it needs accepted terms, it is limited to 10 per user per rolling 24 hours and each one is recorded as a financial-data access of kind arca_summary (ADR-0015).
_Avoid_: data export (that is the LGPD JSON file), sync, integration

**Arca connection**:
A person's authorization for Arca to read their Arca summary directly, without a file (ADR-0016). It belongs to one user, one household (the one active when they authorized it, whatever they open later) and one app; there is at most one per user and app, and authorizing again replaces it. The person picks what Arca may read: checking and savings balances, investments, average monthly income, and bank and account names (null when not allowed). It lasts 365 days at most, ends at once with "Desconectar", on resetting the password, on leaving the household or on asking to delete the account or the household, and never comes back by itself. Arca reads up to 24 times per user per rolling 24 hours, each recorded as a financial-data access of kind arca_connection. Code calls Arca a connected app and keeps the connection in the plugin's `oauth_consent` table, which is not a bank-connection consent.
_Avoid_: bank connection (that reads a bank), integration, sync, linked account

**Transactions spreadsheet**:
A member downloading, from Transações, exactly the rows the screen lists for its current month or De/Até period and filters (every page, not just the one shown) as an Excel (.xlsx) or CSV file: household day, description, amount as a signed number (money out negative), currency, account, bank, category, subcategory and kind, and a last column marking a scheduled transaction "Agendado". It holds nothing the screen does not already show that member, is generated on request and never stored, and is recorded as a financial-data access of kind transactions, after the read (ADR-0008). Unlike the data export, it covers the whole household's listed rows and has no quota.
_Avoid_: report, data export (that is the LGPD JSON file)

**Role**:
What a membership allows. `Owner` administers people and settings and is the only one who can transfer ownership or delete the household. `Admin` administers people and settings. `Member` manages only their own bank connections. A household has exactly one owner.
_Avoid_: permission level, tier

**Active household**:
The household a user is currently working in. Everything the user sees and does is scoped to it.
_Avoid_: current workspace, selected tenant

**User deletion**:
A user asking to leave Feudo. Their login is hidden and signed out, and their provider credentials are destroyed at once; for a 7-day grace they can sign in only to cancel it. At the end of the grace the user, their bank connections and everything those connections brought are erased from every household, and ownership of any household they owned passes per ADR-0001. Code calls it account deletion (`privacy` slice), as CLAUDE.md names the E2E path; copy says "excluir cadastro".
_Avoid_: closing the account, cancelling the account (in user-facing text)

**Household deletion**:
The owner asking to erase a household, either directly or by leaving it as its last member. It is hidden from every member at once and its invitations are withdrawn; for a 7-day grace only the owner can restore it unchanged, under Configurações > Privacidade or on the create-household screen; there the other members see a notice with its name, the owner's and the last day to restore it. During the grace, whoever had it and is now in another household, owner or member, also sees a dismissible notice on every other screen of the signed-in shell, naming both households and linking to Privacidade. At the end of the grace the household and everything scoped to it is erased; bank connections stay with their users and their accounts become unassigned.

**Invite**:
An offer, sent to an email address, to join a household with a given role.

### Banks and accounts

**Bank connection**:
A user's authorization for Feudo to read data from one institution through a data provider. It belongs to the user who authorized it; no other user can see, update or remove it. Meu Pluggy has no endpoint that lists a user's connections, so the user identifies the one to bring into Feudo by pasting its **Item ID**, Pluggy's own identifier, which is kept verbatim in copy for that reason. The connection's institution name is its owner's own label, typed when connecting or later through "Renomear"; left blank, it falls back to the provider's connector name, which Pluggy reports as "MeuPluggy" for every Meu Pluggy connection, never the underlying bank (ADR-0005). It is free text, not a reference to an **Institution**; the reserve reads it only as a default for which institution holds or issued an account, which the household can override (**Reserve mark**). An authorization granted again can come back under another Item ID; the connection's owner then replaces it ("Trocar Item ID"), and the connection keeps its accounts, transactions and everything chosen on them; it asks for consent again, since the new item can bring another bank. An item is refused when no account is proven to be the same by its id or its transactions while the connection holds transactions, when an open account with transactions is left unmatched and the new item brings an unmatched account of its type, when a closed account left unmatched shares a transaction with an unmatched account of its type that the new item brings, when, with no id kept and no stored transactions, an open account finds no pair or the new item brings an unmatched account other than an investment, or when such an account is left unmatched while a closed one of its type would reopen. Otherwise an unmatched account closes and keeps its history, as in any sync; an investment that cannot be told apart from another closes, and the one the new item brings arrives unmarked. Replacing counts against the five connection attempts per 15 minutes of its owner, not against the household's manual syncs.
Adding a connection whose accounts the user already has through another one asks for confirmation when their transactions say so; when they only look alike it is added, and Contas asks if both are in the same household (ADR-0005, 2026-12-30).
_Avoid_: item (Pluggy's term) to mean the connection itself, link, integration

**Bank-connection consent**:
The recorded acceptance that precedes every bank connection: the timestamp, the version and the exact text the user saw. It is user-scoped, backs exactly one connection, is deleted with it or when replacing its Item ID records a new one, and is honoured for a new connection only within 24 hours of acceptance; an accepted-but-abandoned consent is pruned by the daily job (ADR-0008).
_Avoid_: terms (that is the registration acceptance), authorization (ambiguous with the bank's own)

**Data provider**:
The service through which Feudo reads bank data on a user's behalf. Each user brings their own provider credentials; Feudo never pools several users' data under one credential.
_Avoid_: aggregator (in user-facing text), Pluggy (as a generic term)

**Provider credentials**:
The secret a user obtains from the data provider and hands to Feudo so it can read that user's data. Stored encrypted, shown to nobody, removable by the user at any time.

**Account**:
A checking, savings, credit-card or investment position that a bank connection exposes. An account is assigned to at most one household, always one its connection's owner belongs to, and is visible to every member of that household. The owner can move it, with its transactions and their manual categorizations and internal-transfer marks, to any other household they belong to; the source household's rules stay behind, and a transfer paired with an account that stays behind is no longer paired (ADR-0001). New accounts a connection starts listing land in the household its owner last chose for it (their active household when connecting, then wherever they last moved one of its accounts), and unassigned if they are no longer a member there. A credit card's balance is its used limit, as Open Finance reports it (not the bill): stored positive when owed and negative when paid in excess. Only Contas flips the sign, to show what is owed as negative; the export keeps the stored value.
_Avoid_: wallet, balance

**Unassigned account**:
An account in no household, visible only to its connection's owner, who sees it flagged under "Suas conexões" and can move it into a household. An account becomes unassigned when its household is deleted, or when its connection's owner leaves or is removed from that household: the household stops seeing it, and its transactions, in the same transaction that ends the membership (ADR-0001). A **Repeated account** left out of a household is in none either, but says which one and why.
_Avoid_: orphan account, hidden account

**Repeated account**:
One account that reached the household through more than one connection, such as a joint account both people connected or a bank connected twice (ADR-0005, 2026-12-30). Only one copy counts: an open one before a closed one, then one that is up to date (when none is, the latest read), then the oldest. When the transactions prove it, the other copy is left out of the household and its row under "Suas conexões" says whose account it is. When it only looks the same (a quiet account, an investment), both count and Contas asks the household, until a member answers "É a mesma conta", which leaves one out, or "São contas diferentes", which is remembered and can be asked again from Contas. The owner of a copy left out can undo it with "Contar como outra conta". A copy left out still counts as its owner having an account there, and "Sincronizar agora" reads its connection. The copy that counts changes by itself when it closes, goes out of date while another is current, is deleted, moves or its owner leaves, and the household's choices (reserve marks, the account's kind and people, manual categories, internal-transfer marks, links) go with it.
_Avoid_: duplicate account; in prose, held account (the code says "held out")

**Closed account**:
An account a successful sync no longer lists (an expired authorization is not a successful sync and closes nothing: see **Sync**): a fully redeemed position, a closed account, or one Meu Pluggy stops returning (#102). Its balance becomes zero and it is stamped with the first sync that missed it; it leaves every balance, the reserve positions and the Reserva placement, and "Contas" lists it last as "Encerrada em" that date instead of a frozen update. It is never deleted: its transactions and marks stay, and so does its household, unless an open copy of the same **Repeated account** takes its place. It stays a ledger filter, since its history does, and still counts as a bank the household uses in the bank comparison. If the provider lists it again, it reopens with the new balance. A failed sync closes nothing; a successful one that lists nothing at all closes every account of that connection (ADR-0005, 2026-10-22).
_Avoid_: deleted account, redeemed account (in code)

**Pooled account**:
An account its connection's owner marked as not only their own, of one of two kinds they pick: a **Joint account** ("Conta conjunta", several holders at the bank) or a **Shared account** ("Conta compartilhada", one holder, others use it). Nobody else has to be picked. Code keeps one label, `shared`, for both, and the kind beside it; an account marked before the kind existed reads as joint. It carries the date it has been pooled since, a fact shown to the household: it cuts no transaction: when an account starts counting comes from the **Analysis start** and its people's **Own start**. The date can be unknown (an account marked before it existed). Relabelling the account individual clears kind, date and people. Neither label nor kind restricts visibility. Only the connection's owner sets them by hand; they follow the copy that counts. No calculation reads the kind.

**Account people**:
The household members an account belongs to, any number of them: its connection's owner (always, never stored), the members the owner picked, and the owner of any copy left out as the same **Repeated account**. An individual account is its owner's alone. A picked person who leaves or is removed from the household drops out, and the picks count only while the account is in the household they were made in. Nobody else picked is valid: the other holder may not be a member. When another copy becomes the counted one, it takes the kind, and the people and owner of the one it replaces.
_Avoid_: holder (the bank's own notion, which the provider gives as a document), participant

**Individual account**:
An account the household treats as one member's own, for reporting purposes. Every member still sees it in full. Default label for a newly assigned account.
_Avoid_: private account, personal account

**Analysis start**:
The day from which a household's calculations and analyses count, for example the day its members started sharing money. None by default: everything counts. Set on Configurações > Pessoas by an owner or admin, never after today. The start day itself counts. Every member follows it unless they have an **Own start**. Transactions before an account's start stay visible, searchable, categorizable and exportable, but count in no total, average, reserve target, suggestion queue, link suggestion or analyst reading; suggestions may still learn from the earlier ones already categorized. A series keeps the partial start month, and the month in which a person starts says so by name and date. Changing a start, or a person entering or leaving, never notifies anyone by itself (ADR-0003, 2027-01-01).
_Avoid_: cutoff date, start date (ambiguous)

**Own start** (data própria):
The day one member's money starts counting, when it is not the household's. An account counts once, from the earliest start among its **Account people**. A transfer between accounts that started on different days is internal only once both sides count; before that it is spending or income for the side that does, so a leg only a product default rule or the provider called a transfer is uncategorized meanwhile.
_Avoid_: join date (when the membership began, which cuts nothing)

**Averages basis** and **previous group** (grupo anterior):
Monthly averages use only complete months in which everyone counts. The basis of a month is the latest start, among the people who have an account, with a complete month behind it, and the accounts that had started by then. Until a newcomer has one complete month the averages stay the previous group's, and every screen showing one says so.

**Sync**:
The daily read of every bank connection with its owner's own credentials, one connection at a time: its accounts, positions and transactions are read from the provider and stored. Feudo never asks the provider to re-read the bank; Meu Pluggy does that on its own every 24 hours (ADR-0005). The first sync of a connection reads from the first day of the month twelve months back, unless a narrower start is already remembered for it. Windows are per account: one whose ledger already holds rows reads what was created since a week before the last successful sync and then what is dated since then, so late or revised postings are picked up without duplicates (nothing created before the connection, or before its Item ID was last replaced, is asked for by creation, and that read alone is given up on when too long); one with no rows, new ones on old connections included, reads the whole first-sync window. Once a week the dated read of an account with rows goes back 90 days, so a transaction removed or recreated long after its date is noticed; a failed one waits for the next week. An operator can ask one connection to re-read from a given date once. Before reading anything, the connection is described: if its authorization expired or the bank refused it, nothing is read, closed or removed, the last sync time stays and the connection fails as `reauthorization_required`. A failed sync records why on the connection and leaves its data and last sync time untouched. The run has a deadline (the route's function limit minus headroom); a connection with too little time left to start is left `unreached`, one already deleted mid-run counts as `gone`. An error other than a tenant-ownership violation raised while attempting a connection is caught for that connection alone, counted `failed` and logged by the connection's id, so one connection's trouble does not fail the whole run. The connection queue (`listConnectionsToSync`) orders strictly by when a connection was last attempted (`bank_connection.last_sync_attempted_at`, stamped from the run's own clock at the start of every attempt, before any provider call, oldest/never-attempted first), never by how that attempt ended: ordering by error or last success instead would let a connection stuck failing the same way every day sort first forever. Each connection also gets its own abort budget, at most half the run's total, so even several connections stuck at once can cost at most half a run each, not the whole run between them; the rest still get their turn, since the queue rotates round-robin regardless of outcome (degraded throughput when connections are stuck, not starvation). A connection cut short by its own budget is recorded `too_slow` when it got its full half-run slice and still didn't finish (its own listing is the likely reason), or `timed_out` when the run itself was close enough to its deadline that the connection got less than its full slice (simply its turn in the queue, not its own doing). A sync reading the first-sync window for at least one account that fails `too_slow` or a listing too long to page through (`listing_too_long`) sets its own sticky narrowing memory (`bank_connection.first_sync_since`) to the previous month, unless it already holds that month or a later one. A lone `timed_out` does not narrow on its own, since it says nothing about this connection's own size; but two deadline aborts in a row for the same connection, this run's `timed_out` following a `too_slow` or `timed_out` from its previous attempt, do narrow, since that pattern means the connection keeps losing its slice to something else in the queue rather than to its own history. `first_sync_since` only ever moves later, is never cleared, and is read only for accounts with no rows yet. When the connection wizard hits a too-long listing on a brand-new connection, it retries once with that narrowed window and, on success, persists the narrowed date as `first_sync_since` right away, so the daily job starts from it too instead of retrying the same twelve months.
_Avoid_: refresh (that is Meu Pluggy's own step, outside Feudo), import

**Manual sync**:
A member's "Sincronizar agora": the same read as the daily sync, limited to the connections with an account in their active household, counted or left out as a **Repeated account**, each under its own owner's credentials; those whose accounts there are all left out are read last, and their failure makes the run neither partial nor failed. A household gets three per calendar day in its own time zone, shared by all its members; a press spends one whether the read succeeds or not, and a household with no account spends none. It only re-reads Meu Pluggy's snapshot: how fresh that is still depends on Meu Pluggy's own daily refresh (ADR-0005).

**Freshness**:
When Meu Pluggy last updated an account's connection from the bank (when Feudo last read it, if the provider does not say), shown in the household's time zone as "hoje, 06:10", "ontem, 22:15" or a date. An account whose data is more than 48 hours old is stale and the household is told so (a closed account never is); a connection whose last sync failed says why, in plain language, and offers a retry through the manual sync.

**Institution**:
A bank or financial company a user can connect. Referenced by name, Open Finance identifier, financial conglomerate and FGC participation. The legal entity that holds the account can differ from the entity that carries the deposit guarantee: a payment institution (Nubank, PicPay, Mercado Pago) is not an FGC member, and the guarantee belongs to the bank or financing company in the same financial conglomerate. Distinct from a bank connection's institution name, which is a label its owner types and may not match.
_Avoid_: bank (in code; "bank" is fine in user-facing text), connector

### Ledger

**Transaction**:
A single movement on an account, synced from the bank: a purchase, a payment, a transfer, a yield credit. Amounts are integer centavos with a currency code. The stored sign depends on the provider (a card purchase arrives positive), so the screens and the transactions spreadsheet take the sign from the direction: money out is negative, money in positive. The data export keeps the stored value beside the type, and a rule's amount is unsigned. A transaction's day is its calendar day in the household's time zone, resolved at read time from the provider's instant when it gave one; a provider timestamp at exact midnight UTC carries no time-zone information and is read as a plain date instead. An international card purchase is held in the account's currency when the bank gives the converted amount.
_Avoid_: entry, movement, record

**Scheduled transaction**:
A transaction dated after today in the household's time zone, such as a card installment or a payment the bank already lists. Visão geral leaves it out of the month's totals, category bars, chart and uncategorized notice and shows the count and the amounts going out and coming in apart (internal transfers not counted); Transações tags it "Agendado" and leaves it out of the month's income and spending and out of its uncategorized notice; its totals line says how many (internal transfers not counted, as on Visão geral, though only Visão geral limits it to household-currency rows), and a scheduled transfer counts among the transfers that line says were left out of the totals. Guided categorization and the pending counts in Transações' section row and on Nosso banco do include it, since it can be categorized ahead. It counts normally from its day on.
_Avoid_: future entry, pending (that is a bank's own unsettled state)

**Removed transaction**:
A transaction the provider no longer has: missing from a read of the window it is dated in and not found when asked for by id. It is stamped, never deleted, and leaves the ledger, categorization, links and suggestions; its category and marks return with it if the same id reappears, and so do its links if they did not move to a replacement, unless the other leg was linked again meanwhile, which replaces the hidden link. Replacing a connection's Item ID also removes the stored rows from the new item's first day on that it does not match, without asking for them by id; rows dated before the account's `reconcile_from` belong to the replaced item and are never asked about. A sync also looks for a replacement's original up to a week either side of a newly created row dated near or before the start of its window, and asks again for the 200 most recently removed rows of the last 60 days. When exactly one new transaction of the same account, direction and amount, dated at most five days away and similarly described, replaces it, the sync carries its category, internal-transfer mark, deferral and link dismissals to the replacement and moves its link there; a choice already on the replacement wins, and any ambiguity carries nothing, except that k removed and exactly k new transactions that nothing tells apart are paired in a stable order, once the last of them has arrived. The data export keeps it, with the date it was removed.
_Avoid_: deleted transaction

**Internal transfer**:
A pair of transactions moving money between two accounts of the same household, including a credit-card bill payment. Never spending, never income. Detected by pairing (same amount and currency, opposite direction, at most two business days apart, confirmed by the counterpart's document when the bank sends one), or marked by a member. Distinct from a **Transaction link**, which only ever joins two transactions of the same account. Detection never takes a credit-card debit, which is a purchase unless a member marks it, and pairs spending or income that Feudo already recognizes only when the counterpart's document confirms it. Between accounts that started on different days it is detected only once both sides count (**Own start**); a member's mark still wins.
_Avoid_: own transfer, self transfer

**Internal-transfer mark**:
A member's manual statement about one transaction: it is an internal transfer, or it is not. A mark of true beats detection, every categorization and a confirmed transaction link. A mark of false beats detection and categorization too, but never blocks a confirmed `offset` transaction link: it only ever means "do not pair this as an internal transfer," not "never force this into transfer." The member can clear a mark to go back to detection. Travels with the transaction when its account moves.
_Avoid_: flag, tag

**Transaction link**:
A member's confirmed statement that one debit and one credit on the same account belong together: not two legs of money moving between the household's own accounts (that is an **Internal transfer**), but a single account's own plumbing, or a charge and its reversal. A transaction is in at most one link. Two kinds, fixed when confirmed: `offset`, where both sides are forced into kind transfer, categorized as the product subcategory **transfers.pass-through**, so neither is income nor spending; or `funding`, an annotation only, which changes neither side's categorization nor kind. A transaction in a confirmed `offset` link cannot be given a category until the link is undone; a `funding` link does not restrict it. Feudo only ever recommends a link, computed as a **Link suggestion**; a member confirms or dismisses it. Undoing a confirmed link deletes it, so the pair may be suggested again; dismissing never links.
_Avoid_: pairing (reserved for internal-transfer detection), match

**Link suggestion**:
Feudo's recommendation that a debit and a credit on the same account be linked: same currency, equal non-zero absolute amount, same household-local day, opposite directions. Neither side may already be an internal transfer (a mark of either value, or a detected pair), already linked, or part of a pair the household dismissed; no suggestion when both sides already resolve to the same subcategory, since a charge and its refund categorized alike already net out. One-to-one and deterministic regardless of input order: when several candidates compete for the same transaction, the closest `occurredAt` wins when both legs have one, then the transaction ids. Its kind is `offset` when neither side resolves to kind transfer on its own, `funding` otherwise. Computed over the same window as guided categorization and the household currency only; never applied until a member confirms it. Confirming all of one kind acts on every suggested pair of that kind, across every page of the table, never on a pair the server no longer suggests.

**Income**:
An inbound transaction whose category is of kind income: salary, fees, rent received, yields. Internal transfers and refunds are never income.
_Avoid_: revenue, earnings, inflow

**Spending**:
An outbound transaction whose category is of kind fixed or variable. A credit-card purchase is spending on its purchase date, each installment on its own date; the bill payment is an internal transfer.
_Avoid_: expense, outflow, cost

**Category**:
A top-level classification of transactions defined by the product (for example Housing). Households cannot create categories.

**Subcategory**:
A finer classification under a category (for example Rent). The product ships a default set; a household can add its own, each with a kind.

**Kind**:
What a subcategory means for the calculations: `income`, `fixed`, `variable` or `transfer`. Calculations read kinds, never category names.

**Categorization rule**:
A household's instruction that assigns a subcategory to transactions whose description contains a pattern, optionally only credits or only debits, and optionally only those of one absolute amount in one currency (an amount-bound rule; amount and currency are those of the transaction the member was categorizing, never typed, and a transaction of zero cannot bind a rule). Two amounts in the same currency are the same amount when they are equal or differ by installment rounding (at most 10 centavos and at most 1% of the larger); a rule or a suggestion with exactly the amount always wins over one that is only near. The count of pending transactions that share an amount is what the amount-bound rule would take: every one within that tolerance. A household may have several rules on the same pattern and direction as long as their amounts differ (an any-amount rule and one or more amount-bound ones, or several amount-bound ones at different amounts); saving a second rule at the exact same pattern, direction and amount replaces the first. Applies to past and future transactions alike; manual recategorization always wins, and an amount-bound rule wins over one that covers any amount. The pattern names the counterparty, not the bank's operation words: a text too broad to mean anything on its own (only operation words, company suffixes and numbers) is refused unless bound to an amount, and a stored one covering any amount stays listed but is never applied.

**Uncategorized**:
A transaction that no internal-transfer mark, confirmed `offset` transaction link, manual choice, detected pair, household rule, product default or provider category places in a subcategory. It has no kind, counts in no total, and is shown with its count and amount until a member categorizes it. A `funding` link never categorizes a transaction on its own, since it changes nothing about either side's categorization. A provider category that means income is ignored on a debit. A transaction before the **Analysis start** is never counted here. Visão geral shows the month's count and amount in a notice.

**Guided categorization**:
The screen that walks a member through the uncategorized transactions of the overview's window (the current month and the six before it), one at a time and largest amount first. The uncategorized are counted on Nosso banco (under "O que pode mudar a resposta"), beside Categorizar in Transações' section row, in the screen's title and in the month notices of Visão geral and Transações, which lead to it. For a month or period that starts before the window, or whose uncategorized rows include another currency, both notices open the transaction list filtered to the uncategorized instead, since the screen would not hold those transactions. The screen is not kept as an offline copy, since it exists to write. Each transaction comes with a categorization suggestion; saving it is a manual categorization, optionally with a categorization rule on the proposed text, which then takes every other transaction that matches. The rule is offered already ticked, and bound to the amount, only when another uncategorized transaction shares both the text and a non-zero amount; a description that repeats with other amounts leaves it for the member to tick. A member can instead leave a transaction for later: it stays uncategorized (still counted on Nosso banco, in the title and in the Transações month notice) but moves behind every other one, for the whole household and on every device, and the screen counts how many were left for later. When only those remain, the screen stops and offers to go through them; leaving one for later again during that pass only moves on, on that screen. A deferral belongs to the household that made it, not to the transaction, so it stays behind when the account moves to another household. Categorizing does not clear it: a transaction that becomes uncategorized again (its category reset, the rule that caught it removed) comes back still left for later. Transactions from before their account starts counting are never offered, though they can still be categorized from Transações.

**Categorization suggestion**:
What Feudo proposes for an uncategorized transaction. First from the household's own history, deterministically: among the transactions its proposed rule text matches, in the same direction, the subcategory the household most often gave to those of the same absolute amount and currency (ties go to the most recent); when none shares the amount, the subcategory they all agree on, and nothing from history when they disagree, because a generic description (a Pix, a boleto, a person's name) covers unrelated payments. With nothing from history, an AI category suggestion when the household asked for one; then income for money coming in, and nothing for money going out. Money coming into a credit card is never suggested as income, neither by that last step nor by the AI. Money coming in whose description reads as a refund (estorno, devolução, reembolso) skips that last step too. The screen says why there is no suggestion. A suggestion from the household's own history always stands. Never applied until a member saves it. A description that yields no proposed rule text is compared only with identical descriptions.

**AI category suggestion** (ADR-0014):
A subcategory proposed by the household's AI model for an uncategorized transaction that history cannot place, shown on guided categorization as "Sugestão da IA" and only pre-filling the choice. Asked for only when a member presses "Sugerir categorias com IA": one call sends the description, amount and direction of up to 40 such transactions (one per distinct description, amount and direction) through the household's own Anthropic key, at the family chosen for category suggestions (Haiku by default); five presses per household per household-local day, one at a time; a press Anthropic turned away for the household's key or credit does not count (**Analyst reading**). Only Feudo's own subcategories can be suggested, or none. A transaction is never sent twice for the same prompt version, and one that shares description, amount and direction with an asked one takes its answer. Belongs to the household that asked, like a deferral.
_Avoid_: auto-categorization, AI categorization (nothing is categorized until a member saves)

**Fixed cost**:
Spending in subcategories of kind fixed. The product marks the usual ones as fixed by default and a household can override the kind per subcategory. Detected recurring spending is suggested as fixed, never applied silently. A household can answer that a suggested subcategory is not a fixed cost, and it is not suggested to that household again; the answer changes no kind.
_Avoid_: essential spending, mandatory expense

**Savings rate**:
Income minus spending, as a share of income, for a month.

### Reserve

**Reserve target**:
The amount the household should hold as an emergency reserve: the reserve multiple times the average monthly fixed cost, floored at zero (a negative average, from fixed-cost refunds exceeding fixed-cost debits, is a fact worth showing but never a negative target). The Reserva page always shows the live target, computed the same way and from the same six-month window as the Visão geral tile, so the two numbers can never disagree. Once a day, the daily job also records the target for the household-local month that just closed (the month before the household's own current month, resolved in its time zone); this recorded history is what a notice compares against, not what the page displays.
_Avoid_: emergency fund goal, safety net

**Reserve multiple**:
How many months of fixed cost the target covers. Default 6, adjustable per household between 3 and 12. Changing it recomputes the live target at once; it never records a month-close entry or triggers a notice by itself. Only the household's owner or admin can change it (Role); a member sees it read-only.

**Reserve target notice**:
A household-wide notice, created only when a month close moves the recorded target by strictly more than 10% from the latest earlier recorded one. The previous record's average fixed cost is rescaled to the household's _current_ reserve multiple before the comparison, so a household that only changed its multiple is never notified for that reason alone. Any member can dismiss it, for the whole household. Shown as a dismissible panel on Finanças > Reserva and, compactly, as a banner on Finanças > Visão geral; each member who turned notifications on also gets a push notification when it is created (ADR-0012). A previous record computed with another **Averages basis**, other people or other starts counts as no previous record, and a notice whose closed month was recorded that way is no longer shown.
_Avoid_: reserve alert, target warning

**Reserve position**:
An account, including an investment position, that the household marks as part of its reserve. Any member can mark or unmark one; the mark belongs to the household, so an account moved to another household arrives unmarked there, unless it takes the place of a marked copy of the same **Repeated account**. The product suggests liquid, protected accounts that are not marked yet and warns when a marked position is not liquid or its liquidity is unknown. A marked position in a foreign currency gets a third warning, which takes precedence over those two, because it is not added up at all. Coverage is the sum of the BRL balances of the household's reserve positions, shown in reais, as a share of the reserve target and in months of average fixed cost, each floored so it never claims more than there is.
_Avoid_: reserve account, emergency fund holding

**Reserve mark**:
What one household says about one of its accounts for the reserve: whether it is a reserve position; whether it can be redeemed within one business day, asked only where the product type cannot tell (a CDB, LCI or fund can; a checking account, poupança and Tesouro Selic always can); and which institution issued it, asked only for deposits and covered bank-issued instruments (not a LIG, which no fund covers). For a bank-issued instrument the issuer defaults to the one the provider names, and to unidentified when that one is not in the reference list; only when the provider names none, and for deposits, does it default to the institution the connection's label names (`matchInstitutionByLabel`), which for a bank-issued instrument is said to be assumed. The household can pick another or say it is outside the reference list, which leaves its FGC coverage unverified.
_Avoid_: reserve flag, reserve setting

**Placement ranking**:
The answer to "where should the next reais of the reserve go" (ADR-0009): every account of the household that can hold money (not a credit card) is evaluated; those redeemable within one business day and covered (FGC or FGCoop with headroom left for the holder, or Tesouro Selic) are ranked by net real yield, ties broken by FGC headroom, Tesouro Selic first; the top three are shown as the ranking and the rest under "também avaliados", each ranked one with its place and each excluded one with every reason that applies. A balance at a payment institution (Nubank, PicPay, Mercado Pago) is not covered, while what the same conglomerate's bank issues is.
_Avoid_: recommendation, best investment

**Net real yield**:
What a reserve position earns after income tax, compared against the 12-month accumulated IPCA. The number the placement ranking orders by. The rate is first converted to an annual nominal rate: % of CDI compounded over 252 business days (with the contract's fixed spread, when it has one, compounded on top), a fixed annual rate as is, IPCA+ over the 12-month IPCA, Tesouro Selic at the effective Selic (the daily series, annualised), poupança by its legal rule on the Selic target without TR, and nothing for a checking account. Income tax is the regressive bracket for the position's real holding age today, the worst bracket when the acquisition date is unknown, and none for LCI, LCA, LCD, LIG and poupança.
_Avoid_: real return, net rate

**FGC headroom**:
How much more a CPF can hold in one financial conglomerate (as the Central Bank publishes it) while staying inside the FGC coverage limit. For a credit cooperative covered by FGCoop, the limit applies per cooperative instead; since the provider does not name the cooperative, every Sicoob position of a holder shares one limit, which can only understate the headroom. Computed over the household's own covered BRL positions. A position's holder is its own document; without one, the only one among the accounts of the same connection, else among the accounts the same user connected, in this household. A company's document is never taken for a person's: in a connection that has a company's account, in this household or not (ADR-0001), the holder stays unknown, and a company's account on another connection is no evidence. A position whose holder stays unknown may be anyone's, so it counts against every holder; a bank-issued one whose issuer is not identified at all may be any bank's, so it counts against every bucket, for its own holder (ADR-0009). Wherever such money, or money placed by an assumed issuer, was subtracted, or the position's own holder is unknown, the screen says "pelo menos" and names every reason. The headroom can still be overstated when a holder's accounts are split across households, or when the inferred holder is wrong (a joint account can carry the other person's document). A position with no headroom left is excluded: as reached when the position and others whose holder and issuer are both known fill the limit, as possibly reached otherwise.
_Avoid_: FGC room, remaining coverage

**Average fixed cost**:
The mean monthly fixed cost over the last six complete months, computed with at least three; with fewer, the target is an estimate labelled with the months used. A month counts toward this history only if it has at least one categorized transaction; a month with nothing categorized yet is a gap, not a zero, and is left out rather than silently pulling the average down. Only the accounts and months of the **Averages basis** are read: months not complete since its start are left out, and the start month counts only when the start is its first day.

### Market data

**Market data**:
Reference rates (CDI, Selic, IPCA) synced daily from Bacen's SGS API. Shared across every household, never scoped to one; the only domain table that belongs to no household and no user. Feudo's own annualised CDI and 12-month accumulated IPCA are computed values, distinguished from a rate Bacen itself publishes.
_Avoid_: indicators (ambiguous with dashboard stat tiles), rates table

### Banking intelligence

**Bank profile**:
Reference data about an institution: scored criteria (card benefits, investment access, app quality, security, fees, ease of leaving, public customer reviews on Reclame Aqui and consumidor.gov.br), each an integer from 0 to 100 with cited evidence and a review date, or marked as insufficient evidence when no source backs a score, plus the **Account type** data below. Higher is always better for the household. Maintained by the product, not by households. Each criterion and account type also carries a pt-BR summary of its evidence for the bank's page. A household can put its own **Bank data correction** or **Account-type correction** on top, never edit the profile itself.
_Avoid_: bank rating, bank review

**Bank data correction**:
A household's own score for one criterion of one bank, with a required note on what changed and an optional https source link, made by the owner or an admin on the bank's page. It replaces the profile's score in that household's comparison only, and a profile update never overwrites it: the correction remembers the review date of the profile it corrected, and when the profile is reviewed again later the household is asked whether to use the new version (dropping its correction) or keep its own (which silences the question until the next review). Members see corrections but cannot make them.
_Avoid_: override (code name only), manual edit, bank edit

**Ease of leaving**:
How easy an institution makes it for a customer to leave or move money out, judged by arbitrary limits, pushed products, friction on transfers, portability and account closure. A property of the bank, scored from evidence so that 100 means the easiest to leave; Feudo itself only reads data.
_Avoid_: lock-in (code name `lockIn` only), aprisionamento (the number reads backwards under that name), stickiness, retention tactics

**Account type**:
Whether an institution offers a joint account ("conta conjunta"), a shared account ("conta compartilhada", a procurador/representante or a shared balance without a true joint account), a joint investment account ("conta de investimento conjunta"), or an MEI account: `offered`, `not-offered`, or `not-found` when no source settles it, each with its own evidence, an optional condition (e.g. "only on Ultravioleta") and a review date, maintained the same way as a bank-profile criterion but never scored. The joint account is always required by **Bank comparison**; the joint investment and MEI accounts are read by the **Account-type filter** below; the shared account is information only. No account type is scored.
_Avoid_: jointBanking criterion, Dinheiro a dois score (retired 2026-10-16, see ADR-0006)

**Account-type correction**:
A household's own `offered`/`not-offered` answer for one account type of one bank, with a required note and an optional https source link, made by the owner or an admin on the bank's page. Mirrors **Bank data correction** in every other way: household-scoped, never overwritten by a reference update, and the household is asked to keep or drop it once Feudo reviews that account type again.

**Bank comparison**:
What answers "which bank for our joint account, and what would it cost us": a ranked list of candidate institutions for a household (1 to 5, `candidateCount`, default 3), each with pros and cons, weighted by the household's own criteria weights, among institutions that have a true joint account and pass the household's **Account-type filter**. An institution's score is the mean of its evidenced criterion scores weighted by the household's weights, rounded to an integer from 0 to 100; a weighted criterion with insufficient evidence is left out of the mean and named, never guessed. Candidates are the top-scored institutions that pass, including ones the household already uses, which are marked. A pro or a con is a weighted criterion where the candidate is at least `proConMinDifference` points (5 to 30, default 10) above or below the best score the household's other institutions reach on it; a candidate with no other to compare with is set against the median bank. The institutions a household uses are inferred from the institution names of the connections behind its accounts, matched to an **Institution** by name or Open Finance brand; a name that matches none ("MeuPluggy") is shown as unrecognised. Every profiled institution is also listed in score order with its score, place and review date ("Todos os bancos avaliados"): institutions that pass first, then the others, unscored institutions last; the household's own and the candidates are marked, and a bank that fails shows which account type it is missing. If no institution passes, the page says so instead of naming a candidate. The page also shows each passing bank's **Household bank cost**. Computed deterministically in `packages/core`; nothing is stored but the weights, the filter and the settings.
_Avoid_: bank ranking, recommendation engine

**Bank pricing** (preço do banco):
Reference data on a bank profile: the monthly fee of the Central Bank standardized package I (or why there is none) and one reference card, the most accessible one with points and lounge access, with its annual fee and waivers (a minimum monthly card spend, a minimum invested at the bank, or both, and the discount). Cited and reviewed like a criterion, never scored, and required for every bank with a joint account.
_Avoid_: fees score (the `fees` criterion is a score), tariff table

**Average income** (renda média):
The household's money in per month, averaged over up to six complete months ending at the last closed one, from the first that has income, over the accounts and months of the **Averages basis**; a later month without income counts as zero. Unknown when no complete month has income.

**Average card spend** (gasto médio no cartão):
The household's mean monthly credit-card spend over the six months ending at the last complete one, counted from the first with a purchase, over the accounts and months of the **Averages basis**; months without spend count as zero. Every purchase counts whatever its kind, except interest and fees; a categorized refund is subtracted; a purchase and its refund linked as an offset on the card net to zero; bill payments and unknown credits are ignored; a month never goes below zero.
_Avoid_: card bill, card average

**Household bank cost** (custo do banco para a casa):
What a bank's reference card would cost the household a year: the annual fee less the best waiver met, assuming all the household's card spend goes to that card and counting only what is already saved or invested at that bank. Discounts never add up. Unknown until there is a complete month of card spend.
_Avoid_: total cost of ownership, estimate of fees

**Criteria weights**:
How much each bank-profile criterion counts for a household: a level from 0 ("não conta", the criterion is left out) to 5 ("muito alto"). The product ships defaults; the household's owner or an admin can adjust them or go back to the defaults, and at least one criterion must count. Weights are normalised, so only their proportions matter. A household also tunes two comparison settings alongside its weights, `candidateCount` and `proConMinDifference`, and its **Account-type filter** (see **Bank comparison**). A household that never changed any of this has no stored row; a setting added later starts at its default. (Until 2026-10-16, a weight could also be the special level `essential` or `required`, and `jointBanking` was an eighth criterion gated by `required`; see ADR-0006's amendment for why that was retired. A stored `essential` or `required` level now simply reads as 5, and a stored `jointBanking` weight or correction is ignored, same as any criterion the product no longer scores.)

**Account-type filter**:
A household setting, alongside criteria weights, for whether a joint investment account and an MEI account are `optional` or `required` for a bank to be a candidate. The joint account is not part of it: it is always required, and a shared account does not stand in for it. It never affects the score: it is purely a pass/fail gate read by **Bank comparison**. The product ships both `optional`; the household's owner or an admin can set either to `required`. (Until 2026-12-27 it also held `jointBanking` and `jointOnly`; stored values are ignored.)

### Analysis

**Bank choice** (escolha do banco):
The analyst's pick of the bank for the household's joint account, part of an **Analyst reading** (ADR-0004, 2026-12-28): the bank, a one-sentence verdict, the reasons, the best argument against, the runner-up and what would put it first, what to confirm at the branch and the figures used. It is chosen among every bank that meets the household's requirements, banks in use included; the AI computes nothing. A starting point: the household decides. Nosso banco shows the newest reading that chose a bank, so a later one with nothing to choose from does not hide it; Análises says when that reading's bank stopped being an option. It is stale when a newer month has closed or when what it rests on changed (the options, the banks in use, the weights, the account types required, a score or position, a card cost, or the date calculations count from). A balance movement by itself does not count; one that changes a card's cost does.
_Avoid_: recommendation, best bank

**Section** and **Part**:
One of the four menu destinations (Nosso banco, Finanças, Transações, Configurações) and the screens grouped under it. Every part has its own address and loads only its own data, except the pending counts in Transações' row, which every part of it reads; a row of links above the page header moves between them. Transações' parts are Todas, Categorizar, Vínculos and Regras, with the pending count beside Categorizar and Vínculos. Old addresses redirect permanently to the new ones.

**Nosso banco**:
The first screen (`/`): the deterministic headline or the **Bank choice**, the household's picture (average income, average card spend, saved and invested, checking) and what could change the answer (uncategorized transactions, members without an account in the household (a **Repeated account** left out of it still counts as one), unrecognized banks). It never calls the model by itself, and works with the analyst off. It is the first part of the Nosso banco **Section**, beside Bancos, Critérios and Análises. The month's overview lives at `/financas`.
_Avoid_: home, dashboard (in copy)

**Analyst reading**:
A short written interpretation of the household's own figures, produced by the AI layer (ADR-0004) and shown only on Análises, whole, beside the household's earlier readings. It reads the last closed month of the ledger and the reserve and bank comparison as they stand, quotes only figures the household can find on screen, names the trade-offs (liquidity × yield × risk) and always gives the counter-argument to whatever it leans towards. A **monthly reading** is written once per household per closed month by the daily cron with the deeper model; an **on-demand reading** is asked for with "Gerar nova leitura", three per household per household-local day, shared by every member, each press counting whether the reading succeeds or not, except when Anthropic turned the household's key or account away before any model ran (a refused key, no credit, a spend limit): that says so, points at Configurações > IA, spends neither the day's readings nor the month's attempts, and is capped at five an hour until the key settings are saved again (category suggestions follow the same rule, counted on their own). Since analyst-v2 a reading also has a one-sentence summary; analyst-v2 added a bank paragraph, which analyst-v3 replaced with the **Bank choice**, shown on Nosso banco and on Análises; readings written before keep what they had. Every reading is stored with the exact facts it was given, the prompt version and the model, and the newest successful one is shown. It never changes a number and is not investment advice; with the analyst turned off, every screen works as before. A reading of either kind waits until every owner of an account assigned to the household, closed accounts included, has accepted the current terms (**Terms acceptance**): nothing is sent or spent meanwhile (ADR-0008). No reading is written while the last closed month ends before the earliest start, and none is spent; when a date applies, the reading is told one date its numbers count from, without names: the shared one, or the **Averages basis** while starts differ.
_Avoid_: AI advice, insight, recommendation

**Household Anthropic key** (ADR-0013):
The household's own Anthropic API key, registered on Configurações > IA by an owner or admin, verified against Anthropic before it is ever stored and encrypted at rest under its own purpose label (never the deploy's, never another household's). Every member sees whether one is registered and its last 4 characters; only an owner or admin can register, change or remove it. A household with no key simply has no analyst — the monthly reading is skipped for it and "Gerar nova leitura" is off — which is the product default, not an outage. A key this deploy's own encryption secret cannot open (a rotated secret, a tampered row) counts as no key everywhere, never shown as a working one. Registering or changing a key is rate-limited (5 attempts per household per rolling hour, 10 per submitting member per rolling day) before Anthropic is ever called.
_Avoid_: API key, deploy-wide key, ANTHROPIC_API_KEY

**Model family** (ADR-0013):
Haiku, Sonnet or Opus — the household's choice of which Anthropic model line answers a reading kind (monthly and on-demand are chosen separately; Opus and Sonnet by default) or, since ADR-0014, answers category suggestions (chosen the same way, Haiku by default; not a reading). The household never pins a version: the newest qualifying version of the chosen family is resolved at reading time and recorded on that reading, so a new Anthropic release changes nothing the household has to do.
_Avoid_: model version, model name (for the family choice itself)

### Audit log

**Financial-data access**:
One row per server-side read of financial data — who, which household, what kind (overview, transactions, categories, reserve, export, analyses, category_suggestions, banks, arca_summary, arca_connection), when (ADR-0008). Written at the server boundary of each read, only after that read has already succeeded; a failed read records nothing, and a failed write still fails the call that read the data. Holds no amounts, descriptions, documents or filters; kept 12 calendar months, then purged by the daily job. `user_id` is cleared, not cascaded, when the user who read is deleted, so the household's record of the read outlives them. Each member sees only their own recent access, on Configurações > Privacidade ("Seus acessos recentes"), never another member's. A read of the same kind by the same person in the same household within a minute of a recorded one is the same access and adds no row, so the offline copy fetched right after a navigation does not show twice; an export, a summary for Arca or a read by Arca is always its own row.
_Avoid_: access log content describing what was read, beyond its kind

### Offline

**Offline copy**:
The last page of a signed-in screen (Nosso banco, Bancos and each bank's page, Critérios, Análises, Visão geral, Contas, Reserva, Transações, Regras, Como usar, Configurações > Pessoas) that the browser keeps on the device, so the installed app can show it without network, with "Última atualização" saying when the server read it (ADR-0007). Shown for at most 24 hours (an older one is deleted the next time Feudo opens), scoped to one person in one household, and erased on sign-out, household switch, account-deletion request, on reaching a signed-out or household-less screen and whenever the signed-in person or household changes. Offline, every write is refused with "Nada foi salvo: você está sem conexão."; nothing is queued. A screen with no copy shows "Sem conexão".
_Avoid_: offline mode with editing, sync queue, cache (in copy)

### Notifications

**Push notification**:
A message the browser shows outside Feudo, on a device where the person turned notifications on in Configurações > Preferências ("Receber notificações neste aparelho"; ADR-0012). Opt-in per person and per device, and off again on sign-out. Three events send one: the reserve target notice (to every member of the household), the monthly analyst reading being ready (every member), and one of the person's own bank connections failing three attempts in a row (only its owner, once per streak). It names the household or the bank and says what happened, never an amount, and opens the screen it is about. Nobody whose account deletion is pending, and no household pending deletion, gets one. A device that receives also offers "Enviar notificação de teste", which sends a fixed message to that device only, at most once a minute. On iPhone it needs Feudo added to the Home Screen.
_Avoid_: alert, push (alone, in copy), any amount in the message
