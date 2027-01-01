# Sync runbook

The `sync` module (`apps/web/src/modules/sync`) owns bank-connection consent, the Meu Pluggy
wizard, provider credentials, bank connections and the accounts they expose (#12, ADR-0005,
ADR-0008). Its public surface is `apps/web/src/modules/sync/index.ts`:

- Components: `ConnectBankWizard` (`/conectar-banco`) and `AccountsSection`, the whole of
  Finanças > Contas at `/financas/contas`: page header, accounts, foreign-currency section and the viewer's own connections panel.
- Page-level data assembly: `getAccountsSectionProps(session)`.
- `t` and the daily housekeeping entry point `runDailyPruneStep`.

Everything else (`service.ts`, `repository.ts`, `actions.ts`, `validation.ts`, `scope.ts`,
`document-hash.ts`, `provider/`) is module-private.

## Two scopes, one invariant (ADR-0001)

- **User-scoped**: `provider_credential`, `bank_connection_consent`, `bank_connection`,
  `provider_auth_attempt`. Reached only
  through `createSyncUserRepository(userScope(session))`; every method closes over the session's
  user id and a connection id is honoured only after the row is re-read under that scope.
- **Household-scoped**: `bank_account` (read through
  `createHouseholdAccountsRepository(householdScope(session))`). `household_id` is nullable only to
  mean "unassigned": its household was deleted (foreign key `on delete set null`), or its
  connection's owner left or was removed from it (`member_departure_trigger` on `member`, migration
  `0012`, same transaction as the delete). An unassigned account is visible only to its owner, flagged
  under "Suas conexões", until they move it (`moveAccount`) to a household they belong to (ADR-0001,
  2026-09-25). New accounts land in `bank_connection.default_household_id` only while the owner is
  still a member there (`households.lockMembershipScope`, share-locked in the insert's transaction);
  the trigger clears that default too. Writes to `bank_account` go only through the user-scoped
  connection repository (`upsertAccounts`), and the label is changed only by the household member
  who owns the connection. An account left out as a repeated one also has a null `household_id`, with
  `held_out_household_id` and `same_as_account_id` saying of what; leaving it out, bringing
  back the copy that takes a place and recording two accounts as different (`separate_account_pair`,
  household-scoped) are the household repository's.

`repository.integration.test.ts` proves both: user A never reads, reuses or deletes user B's
credential, consent or connection; household A never lists or relabels household B's accounts.

## The wizard

1. **Consent** (`acceptConsentAction`): the checkbox records a `bank_connection_consent` row with
   the scope version (`CONSENT_SCOPE_VERSION`) and the exact text shown (`consent-text.ts`). The
   row's id travels to step 3 as a hidden field; a connection is refused without a consent that
   belongs to the session's user, is at most 24h old (`CONSENT_MAX_AGE_MS`) and does not already
   back a connection (one consent, one connection). Consents that never backed a connection are
   pruned daily once older than that.
2. **Guide**: the two Pluggy sites the member uses. At `meu.pluggy.ai` they create the account and
   connect their banks. At `dashboard.pluggy.ai` (a separate signup) they create an application,
   whose Application tab holds the client id and secret, then create one connection per bank with
   the **MeuPluggy** connector; that connection's Item ID is what Feudo asks for. Meu Pluggy itself
   has no developer area. Pluggy's API has no list-items endpoint, so the wizard asks for the Item
   ID instead of listing the user's connections.
3. **Credentials** (`connectProviderAction` → `sync.connectProvider`): authenticates against the
   provider first (`invalid_credentials` saves nothing), stores the credentials as one AES-256-GCM
   envelope bound to the user's id (`enc:v2:<keyId>:…`, `platform/crypto.ts`; the 16-byte tag and
   the user id as additional authenticated data mean a ciphertext copied into another user's row
   never opens; an `enc:v1` envelope from before 2026-10-22 is refused and reads as
   `credentials_unreadable`, #152), reads the item and its accounts and investment
   positions, then creates the connection and upserts the accounts into the active household with
   the default label `individual`. Every provider read happens before the first write, so a
   provider failure after the credential check leaves no half-synced connection. Pluggy exposes no
   field with the underlying bank for a MeuPluggy item — every real connection's connector name is
   "MeuPluggy" — so this step's optional "Nome do banco" field lets the member type the actual bank;
   left blank, the connection is stored under the provider's own name (#69). An item whose
   status is `LOGIN_ERROR` is refused (`reauthorization_required`) before anything else is read, and
   the item's `lastUpdatedAt` is stored as `provider_updated_at`.

More banks: "Adicionar conexão" (`addConnectionAction`) reuses the stored credentials and records a
fresh consent row for the new connection; it takes the same optional bank name.

The three entry points that reach the provider (the wizard, "Adicionar conexão" and "Trocar Item ID") are rate-limited per user, since Server Actions never pass
through Better Auth's limiter: at most `AUTH_ATTEMPTS_PER_WINDOW` (5) attempts per
`AUTH_ATTEMPT_WINDOW_MS` (15 minutes), counted in `provider_auth_attempt` before any request leaves
for Pluggy; the sixth returns `rate_limited`. The connection, its accounts and the sync stamp are
written in one transaction: a failure after the provider answered leaves no connection row, and a
concurrent submit of the same Item ID is reported as already connected (the wizard: credentials
saved).

## The same account twice (ADR-0005, 2026-12-30)

| outcome                | meaning                                                                          |
| ---------------------- | -------------------------------------------------------------------------------- |
| `same_connection`      | the user's own connections hold some of these accounts; confirming adds the rest |
| `credentials_saved`    | wizard only: the Item ID is already on a connection, which syncs again           |
| `already_in_household` | the household counts it through another connection; confirming moves it anyway   |
| `still_loading`        | the item is `UPDATING`: not added, try again in a few minutes                    |

An account that only looks like one already there never stops a connection: it is added, the message
names it, and Contas asks.

Which copy counts is `pickCountedCopy` (`@feudo/core`): open before closed, then up to date (read in
the last 48 hours), the latest read among the out of date, then the oldest. Every write of a
connection marks it read and then settles each household it reaches (`settleRepeatedAccounts`): the
rule is applied to each counted account and its copies, and two counted accounts proven the same by
their transactions are reduced to one. The one left out has `household_id` null,
`held_out_household_id` and `same_as_account_id` set, and "Suas conexões" says on its row whose
account it is a copy of. "Sincronizar agora" reads its connection too; if every account of that
connection there is held out, its failure is recorded on the connection but does not count against
the run's outcome.

What the household chose (reserve marks, the account's kind and people, manual categories, internal-transfer marks,
deferrals, links and link dismissals) is copied to the copy that counts from then on, by
`bank_account_carry_choices` (migration `0049`). The originals stay on the copy that left. An account
moved in from another household only has its gaps filled: its own categories, internal-transfer
marks and links stay, since they hold one value across households, while the reserve mark the
destination already has on the copy it replaces wins over an older one of its own.

A pair that only looks the same counts twice until a member answers (`mergeRepeatedAccounts`,
`separateAccounts`). Contas lists the "different" answers with "Perguntar de novo"
(`askAgainAboutAccounts`), which deletes the answer. The owner of a copy left out undoes it with
"Contar como outra conta" (`countHeldAccount`), and so does a confirmed move. Both also take back a reserve
mark one copy got from the other: the account leaves the reserve and keeps its liquidity and
institution. `reserve_mark.carried_from_account_id` says which copy put it there; saving the mark on
that account clears it, and then it stays.

A copy left out also returns when the counted one is deleted, moves or its owner leaves: the
triggers of migration `0046` do it in the same transaction, through the functions migrations `0048`
and `0049` now hold. For a deleted connection, `bank_connection_deleted_trigger` (`0049`) first puts
its owner among the people of the accounts that have a copy to hand over to. To see who is out and why:

```sql
select id, held_out_household_id, same_as_account_id, closed_at
from bank_account where held_out_household_id is not null;
```

Writes lock, in this order: the owner's `user` row (adding a connection only); every `member` row of
the households the write reaches, in household and member id order (`for key share`); the connection
row; `pg_advisory_xact_lock` of `household-accounts:<household id>`; and only then account rows.
A write of one connection may change the household of another person's copy,
never what was read from their bank. Deleting a connection takes the same locks; deleting a user
cascades without them, and a deadlock there fails one of the two, to be retried. The wait is capped
at 5s (`lock_timeout`): adding, swapping, moving and deleting then return `failed`, and a sync
records `failed` for that connection, with nothing written.

## Removal

- **Remover credenciais** (`removeCredentials`): deletes the `provider_credential` row and nothing
  else. Sync stops (nothing left to authenticate with); connections and accounts stay until deleted.
- **Excluir conexão** (`deleteConnection`): deletes the connection, its accounts (cascade) and, in
  the same transaction, its consent row (a consent backs exactly one connection). It also erases the
  accounts' transactions, hand-picked categories, internal-transfer marks, links and reserve marks;
  none can be restored, except what was copied to another copy of the same account, which returns to
  the household with it.
- **Renomear** (`renameConnection`): "Suas conexões" also offers a rename action at any time, for
  the same reason the wizard offers the field: a MeuPluggy connection's own name is never the bank.
  Only `bank_connection.institution_name` changes; nothing is sent to Meu Pluggy.

## Replacing the Item ID (ADR-0005)

"Trocar Item ID", in "Suas conexões", for an authorization that came back as another item
(`replaceConnectionItem`, user-scoped). Same per-user rate limit as adding a connection. Every read
happens first; one transaction then locks the connection, matches the new item against the stored
accounts and rows of the whole twelve-month window, records the new consent in place of the old one,
swaps the ids and writes the read as a sync would. The dialog asks for consent like "Adicionar
conexão". A swap does not count against the household's three manual syncs a day, only against the 5
attempts per 15 minutes per user.

- Matching (ADR-0005): transactions by id, by day, amount and description, by day and amount when
  both sides have as many (a similar description on the same day going first), then by similar
  description up to 5 days apart. Accounts by id, by shared
  transactions, by product, name and dates, and identical investments in order of balance.
- The item is refused when no account is proven by id or rows while stored rows exist, when an
  open account with rows is unmatched and the new item has an unmatched account of its type, when
  an unmatched closed account shares a paired transaction with an unclaimed account of its type
  (it would arrive as new and count those rows twice), when, with no id kept and no stored row, an
  open account finds no pair or the new item brings an unmatched account that is not an
  investment, or when an open account with rows is unmatched while a closed one of its type was
  matched. Otherwise an unmatched account closes and keeps its history, as in any sync.
- An investment that cannot be told apart closes, and the new one arrives unmarked. Twin positions
  pair by balance, so a redemption that changes their order swaps their marks.
- Unmatched stored rows from the new item's first day on are marked removed, without asking by id.
  Rows dated before `bank_account.reconcile_from` are the replaced item's: never asked about, never
  removed, and unknown ones the provider lists are not inserted.

| outcome                    | meaning                                                    |
| -------------------------- | ---------------------------------------------------------- |
| `ok`                       | ids swapped; accounts, rows and choices kept               |
| `different_accounts`       | the accounts do not pass the rules above; nothing written  |
| `still_loading`            | the item is `UPDATING`; try again in a few minutes         |
| `already_connected`        | the Item ID is on another of the user's connections, named |
| `current_item`             | it is already this connection's Item ID                    |
| `item_not_found`           | no such item for these credentials                         |
| `reauthorization_required` | the new item is itself `LOGIN_ERROR`                       |

`not_found`, credential, rate-limit and provider outcomes are the ones adding a connection has. The
refusal is deliberate when in doubt, so some genuine items are refused too: the only account's
stored rows are all older than the new item's first day; a sole account with one row whose name
changed; an account with old rows whose new counterpart lists none; one or two stored rows in the
listed days with one gone and not revised. For another bank the member uses "Adicionar conexão"; for the
same bank they delete this connection first, so nothing counts twice. A member who already added
the new item as a second connection deletes that one and swaps here with the same Item ID, which
keeps the history and choices. The same deposits in another bank do not match: a swap needs three
different amounts, or two exact times, in common, or the same account data and balance with rows that are not one deposit
repeated.
The success message counts the accounts and investments closed and
created.

## Providers (ADR-0005)

`DataProvider` (`provider/provider.ts`) has one method, `authenticate(credentials)`, returning a
`ProviderClient` with `describeConnection`, `listAccounts`, `listInvestmentPositions`,
`listTransactionsSince`, `listTransactionsCreatedSince` and `findTransactions`; every payload is normalized into `normalizedAccountSchema` /
`normalizedTransactionSchema` before anything else touches it. Investment positions are accounts
of type `investment`. The interface reads only: asking Pluggy to update a Meu Pluggy connection
answers 400, and Meu Pluggy refreshes it every 24 hours anyway (ADR-0005).

- `pluggy`: `provider/pluggy-provider.ts`, `https://api.pluggy.ai`, `POST /auth` → `X-API-KEY`,
  `GET /items/{id}`, `GET /accounts?itemId`, `GET /investments?itemId`,
  `GET /v2/transactions?accountId` with one of `dateFrom`, `createdAtFrom` or `ids` (chunks of 100),
  which pages by cursor: the `after` value inside the
  response's `next` is what the following request carries, and a cursor that repeats or is missing
  raises `ProviderResponseShapeError`. The paged `GET /transactions` it replaces was retired by
  Pluggy and answers 410. Shapes in
  `provider/pluggy-schemas.ts` are deliberately loose: unknown fields pass, a missing required one
  raises `ProviderResponseShapeError`. Rates arrive as percentages and are stored as ppm. Pluggy's
  `rate` is the percentage of the index and `fixedAnnualRate` the fixed yearly part: CDI stores
  `rate` as the rate and `fixedAnnualRate` as the spread; IPCA stores `fixedAnnualRate` as the rate,
  only when `rate` is 100 or absent; a prefixed one stores `fixedAnnualRate`. Anything else is left
  unknown (ADR-0009). Investments carry no holder document (Pluggy sends none); their `issuer` and
  `issuerCNPJ` are stored as `issuer_name` and `issuer_cnpj` (14 digits or null), and a strange value
  is dropped, never failing the sync. Rows synced before this get them on the next sync.
- `fake`: `provider/fake-provider.ts`, fixtures in `provider/fake-fixtures.ts` shaped like real
  Pluggy payloads. Any client id and secret are accepted except the secret `invalid`; the item ids
  exported there resolve to "Banco Fixture", "Corretora Fixture" and "Banco Reserva Fixture", and one
  more is "Banco Fixture" under new account and transaction ids, for "Trocar Item ID". Used by
  integration tests, the E2E run and Vercel Preview.

`DATA_PROVIDER=pluggy|fake` (default `pluggy`) selects the implementation; `fake` is refused when
`VERCEL_ENV=production` (`env.ts`).

## Reading a connection

The daily and the manual sync do the same for each connection:

1. `describeConnection`. Item status `LOGIN_ERROR` (a Meu Pluggy authorization that expired, after a
   year, or that the bank refused) records `reauthorization_required` and reads nothing else: Pluggy
   answers every read of such an item with an empty list, which would close every account. An item
   that no longer answers records `item_not_found`: its owner makes the connection again at Meu
   Pluggy and uses "Trocar Item ID". Otherwise the item's `lastUpdatedAt` is
   stored as `bank_connection.provider_updated_at` (an absent one keeps the previous value), which is
   what "Atualização" and the 48h stale notice read.
2. Accounts and investment positions, then transactions per account (`accountReadWindow`,
   `transactions-window.ts`). An account with rows in the ledger (removed ones included) reads
   `createdAtFrom` = the later of last sync minus 7 days and the connection's creation
   (`item_replaced_at` when the item was replaced: nothing created before the connection, or before
   its Item ID was last replaced, is asked for by creation), then
   `dateFrom` = last sync minus 7 days, the dated read winning on the same id. Once a week
   (`wide_read_attempted_at` empty or 6.5 days old) `dateFrom` is 90 days before now instead, or
   earlier if the normal window or a re-read reaches further; the attempt is stamped before the read,
   so one that fails waits for the next week. A created-since listing
   past the page cap is logged and skipped; the dated read still runs. An account with no rows reads
   `dateFrom` = the later of `first_sync_since` and twelve months, with no created-since read. A
   connection that never synced but has rows reads `dateFrom` twelve months back only.
3. Removal and return. These stored rows that neither read returned are asked for by id:
   - live rows dated inside the `dateFrom` window (none dated before `reconcile_from`, here or in the
     next item: those are never asked about);
   - live rows dated within 7 days of a newly created row dated before the window or in its first 7
     days, which is how a replacement under a new id is caught;
   - separately, the 200 most recently removed rows of the last 60 days, so one that comes back
     outside the windows is noticed.

   Found, it is stored again (clearing `removed_at`); a live row not found gets
   `bank_transaction.removed_at` in the same transaction as the upserts; a removed one not found keeps
   its date. The two lookups are separate: a provider failure on one changes nothing for that step on that
   account this run and logs the connection id. Rows are never deleted, so categories and marks come back with them, and
   so do links that did not move to a replacement, unless the other leg of a link was linked again
   meanwhile, which replaces the hidden link.

4. Carrying choices. In the same transaction, a removed row and the live one that replaced it
   (`findReplacedTransactions`, ADR-0005, 2026-12-29) have their category, internal-transfer mark,
   deferral, link dismissals and link carried over, when the pair is unique and one side is new in
   this run. Ambiguity carries nothing and a member chooses again, except that k removed rows and
   exactly k live ones that nothing tells apart are paired in a stable order, all of them in the run
   that completes the group.

An international purchase arrives in its original currency; when Pluggy sends
`amountInAccountCurrency`, that is what is stored, in the account's currency.

### Re-reading further back

`bank_connection.reread_since` is null unless an operator sets it. It only moves the next sync's
`dateFrom` earlier (the earlier of that date and the account's normal window, the backfill of an
account with no rows included); the created-since read happens as usual, so a date later than the
normal window changes nothing and leaves no gap. Removals are reconciled over the whole window, and
the column is cleared in the same transaction. `listing_too_long` or `too_slow` clear it too, so the
daily read goes back to normal (pick a later date and ask again); other failures leave it for the
next run. A failed re-read never narrows a first sync. On a connection whose item was replaced it
never touches rows before `reconcile_from`: none is looked up or removed, and no unknown row dated
before it is inserted.

It rewrites stored transactions, so it needs the owner's yes. It is the one operator write to
production outside migrations (`database.md`).

1. Right before, create a Neon branch of production named `before-reread-<date>`, with an expiry of
   at most 7 days. It holds financial data and would otherwise outlive an account deletion.
2. Run `update bank_connection set reread_since = '<yyyy-mm-dd>' where id = '<connection id>';`.
3. After the next sync, check the result. Delete the branch as soon as it is no longer needed.

## The daily run (`/api/cron/sync`, `syncAllConnections`)

The cron route's response is `{ ok, steps: { connections: { ok, synced, failed, gone, unreached } } }`
(or `{ error }` if the step itself threw before returning a count). Reading the counts:

- `synced` / `failed`: connections attempted this run and how each ended; a failed one's
  `bank_connection.last_sync_error` names why (`item_not_found`, `provider_unavailable`, `listing_too_long`,
  `too_slow`, `timed_out`, `invalid_credentials`, `reauthorization_required`, `no_credentials`,
  `credentials_unreadable`, `failed`).
- `gone`: the connection was deleted, or its Item ID replaced (by its owner, through the app), while
  this run was reading it;
  nothing was recorded for it, nothing to act on. Recording a failure and counting a connection as
  `failed` happen in that order, so a delete racing the failure write is counted `gone`, never both.
- `unreached`: the run's deadline (`runConnectionsSyncStep`'s `budgetMs`, from the route's own
  `maxDuration`, minus `RUN_HEADROOM_MS`; ADR-0005) left too little time to start it; it is
  untouched and picked up by tomorrow's run, sooner if it is one of the connections ordering keeps
  near the front (see below).
- `ok` is true unless at least one connection was attempted and every attempted one failed — a run
  that only found deleted or unreached connections is not an incident.
- An error other than `ConnectionNotOwnedError` or `ConnectionItemChangedError` raised while a connection is being attempted (a
  transient database failure, a bug in a provider implementation) is caught for that connection
  alone: counted `failed` and logged (`console.warn`) with the error's name and the connection's id
  only, nothing else. The run moves on to the next connection instead of the whole step coming back
  as `{ error }` for every connection in it.

`bank_connection` carries two columns just for the daily job (migration
`0011_sync_connection_attempt_and_narrowing.sql`, additive, both nullable), neither ever read
anywhere else: `last_sync_attempted_at`, stamped at the start of every attempt — before any provider
call, so even a connection that fails before it gets that far still moves — from that connection's
own reading of the run's clock rather than the run's one shared instant, so two connections attempted
in the same run keep their real order — and `first_sync_since`, the sticky narrowing memory described
below.

`listConnectionsToSync` orders strictly by `last_sync_attempted_at asc nulls first, created_at asc`
and nothing else. Every connection rotates round-robin regardless of how its last attempt ended.
Attempt-time ordering ensures this structurally and combines with the per-connection slice below so
that even several stuck connections at the head of the queue cost the rest of it at most half a run
each, not a turn that never comes.

Every connection also gets its own abort budget, at most half the run's total (a local
`maxConnectionSliceMs`, derived from the run's own deadline, not a second hard-coded number): it caps
how long any single connection's reads — including authenticating, itself a provider read — can run
before that connection's own `AbortController` cuts it. Without this bound a single slow connection
could hold the whole run's clock by itself. Bounded per connection, a stuck connection costs at most
half a run — the other half still rotates through the rest, so throughput degrades when one or more
connections are stuck, it does not stop; every connection still gets its own turn on the next run,
and the one after that.

Three statuses are about running out of time or bandwidth, not the bank, and each means something
different for what to do next:

- `too_slow`: this connection's own abort budget ran out before its read finished, and it got its
  full slice (half the run) to itself — its own listing is the likely reason.
- `timed_out`: the same cut, but the run itself was close enough to its deadline that this
  connection got less than its full slice — about where it landed in the queue, not its own size.
- `listing_too_long`: a listing kept offering more pages than the provider paginators' cap.

All three clear `last_sync_error` on the next successful sync like any other error. A sync reading
the first-sync window for at least one account (one with no rows in the ledger yet) that fails `listing_too_long` or `too_slow`
sets `first_sync_since` to the previous month, unless it already holds that month or a later one. A lone
`timed_out` does not narrow by itself, since on its own it says nothing about this connection's own
size; but two deadline aborts in a row for the same connection, this run's `timed_out` following a
`too_slow` or `timed_out` read off the row before this run's own outcome overwrites it, do narrow,
since that pattern means the connection keeps losing its slice to something else in the queue rather
than to its own history — otherwise a first sync queued behind a stuck connection would land just
under its slice every single run and never make progress. `first_sync_since` only ever moves later and is never cleared: an intervening `timed_out` or provider outage, or even a narrowed sync that succeeds with zero
new transactions, leaves it as is. It is only read for accounts
with no rows in the ledger yet. A connection whose first sync is already narrowed and still comes back
`too_slow` or `listing_too_long` cannot narrow any further: there is no month narrower than the one
already set, so it keeps failing visibly at up to half the run's budget every run and needs a human,
not another retry — an operator signal that its own history, not the run's clock, is the problem. The
wizard's own first sync
(`connectProvider`/`addConnection`) gets a one-shot narrowed retry inline on `listing_too_long`; on
success it persists that narrowed date as `first_sync_since` in the same transaction that creates the
connection, so the daily job starts from it too instead of reverting to the full twelve months if the
narrowed month turns out to have had no transactions.

## Environment

| variable            | where                                        | notes                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ENCRYPTION_KEY`    | Vercel env (Production, Preview), ≥ 32 chars | Key material for the credential envelope; rotating it invalidates stored credentials (key id mismatch surfaces as a decrypt error, users re-enter)                                                                                                                                                                                                                                            |
| `DOCUMENT_HASH_KEY` | Vercel env (Production, Preview), ≥ 32 chars | HMAC secret for holder documents; separate from the encryption key on purpose (ADR-0008). Rotate only if it leaked: the next sync re-hashes account holders, but transactions older than the sync window keep counterpart hashes under the old key, and internal-transfer pairing then rejects those transfers as payments to a third person (ADR-0003, 2026-09-28) until a member marks them |
| `DATA_PROVIDER`     | Vercel env (Preview: `fake`); unset in prod  | Production always uses the real provider                                                                                                                                                                                                                                                                                                                                                      |

Both secrets go in through `vercel env add <NAME> <environment> --sensitive`, never through chat or
the repo. Integration tests set their own throwaway values in-process; the E2E run reads them from
the preview deployment.

## Manual smoke test (real Meu Pluggy)

Meu Pluggy has no sandbox, so the real provider is checked by hand on a preview or production
deployment with `DATA_PROVIDER` unset: sign in, `/conectar-banco`, accept the consent, paste the
client id, client secret and one MeuPluggy Item ID from `dashboard.pluggy.ai`, and confirm the accounts
land at `/financas/contas` with the right balances. Record the result in the PR that changes the provider.
