---
status: accepted
date: 2026-09-18
---

# The app is organised as vertical slices inside one Next.js deployable

The owner found the tree hard to read: the HTTP surface (`app/api/*`) sits inside `apps/web`, which reads as "the frontend", while domain code is spread over `modules/`, `lib/`, `db/schema/` and route folders. The stack decision (CLAUDE.md, "Stack (closed)") keeps one Next.js app with Server Actions and Route Handlers as the only server-side surface, so a physically separate backend is not on the table: it would double deploys, lose Server Actions, and put Better Auth's cookies across two origins for no product gain. Legibility is therefore solved by slicing, not by splitting the deployable.

The current tree is already two thirds of the way there: `modules/auth`, `modules/households` and `modules/theme` each own their actions, service, repository, components, strings and tests behind an `index.ts`. What breaks the pattern is the remainder: `market-data` lives in `lib/`, every slice's tables live in `db/schema/`, the app shell lives in `components/`, the health probe and the daily-cron orchestration live inside `app/api/`, and nothing enforces that a slice is entered only through its `index.ts`.

## Decision

One deployable, `apps/web`, organised as **vertical slices**. A slice is one folder under `apps/web/src/modules/<slice>/` that owns everything about one capability, from table to pixel:

```
apps/web/src/
  app/                     Next.js routing only: pages, layouts, route handlers.
                           A file here wires a URL to a slice; it holds no logic.
  modules/
    <slice>/
      index.ts             the only import path other code may use
      schema.ts            Drizzle tables the slice owns (scope column per ADR-0001)
      repository.ts        scoped queries
      service.ts           use cases
      actions.ts           Server Actions ("use server")
      handlers.ts          Route Handler bodies, when the slice has an HTTP surface
      components/          React for this slice
      strings.ts           pt-BR copy
      *.test.ts            unit, *.integration.test.ts against a local Postgres
      test/                fixtures and helpers other slices may import for tests
  platform/                infrastructure with no domain meaning: db client and
                           migration tooling, cron auth, health probe, service
                           worker caching (platform/pwa, amended 2026-10-04, #28)
  ui/                      shadcn primitives and layout atoms (page header, section header)
  lib/                     tiny pure helpers with no domain (interpolate, format-date, cn)
```

The slice list is the module list already fixed in CLAUDE.md: `auth`, `households`, `sync`, `market-data`, `ledger`, `reserve`, `banking-intel`, `analysis`, plus two app-level slices, `shell` (navigation, sidebar, tab bar, user menu, guided tours; amended 2026-10-01, #95) and `theme`. Cross-cutting jobs compose slices rather than owning logic: the daily cron handler calls one exported step per slice.

`packages/core/src/<slice>/` keeps the deterministic layer (architecture principle 1) and mirrors the slice names, so a reader finds the maths for `reserve` in `packages/core/src/reserve` and everything else about it in `apps/web/src/modules/reserve`.

Boundaries are enforced by lint, not convention (`no-restricted-imports` and `no-restricted-syntax` in `apps/web/eslint.config.mjs`, since #63):

- code outside a slice imports it only via `@/modules/<slice>` (its `index.ts`) or `@/modules/<slice>/schema` (its Drizzle tables, for foreign keys and joins); inside `schema.ts` files the cross-slice reference is a relative `.ts` import (`../auth/schema.ts`) because drizzle-kit and the database reset scripts load the schema graph under plain Node, which has no path aliases; the only other exception is `@/modules/<slice>/test/*` from test files;
- `app/**` imports only from `@/modules/*`, `@/ui/*`, `@/platform/*` and `@/lib/*`;
- `modules/**`, `platform/**`, `ui/**` and `lib/**` never import from `app/`, and `app/**` never imports from `app/` either: a route file wires a URL to a slice and shares nothing;
- `ui/**` and `lib/**` never import from `modules/**` or `platform/**`;
- `platform/db/schema.ts` re-exports every slice's `schema.ts` and `drizzle.config.ts` reads that file; a new slice with tables registers its `schema.ts` there.

## Alternatives considered

- **Slices as workspace packages** (`packages/auth`, `packages/households`, …, with `apps/web` holding only routes). Makes the split visible at the top of the repo but costs a `tsconfig`, `vitest.config` and lint config per package, `transpilePackages` in Next for the React parts, and a workspace publish step for every change. The lint boundary above gives the same guarantee at zero ceremony; revisit if a second deployable ever appears.
- **A separate `apps/api`** (Hono or Fastify). Contradicts the closed stack, doubles hosting and CI, and turns every Server Action into a fetch with CORS and cookie forwarding. Rejected.
- **Keep the current layout and document it.** Cheapest, but leaves `market-data` in `lib/`, schema outside the slices and no enforcement, which is exactly what made the tree hard to read.

## Consequences

- Moves, no behaviour change: `lib/market-data` → `modules/market-data`; `db/schema/{auth,households,market-data,fake-sent-emails}.ts` → the owning slice's `schema.ts`; `components/app-shell` → `modules/shell`; `app/api/health/probe.ts` → `platform/health`; the cron step wrappers in `app/api/cron/daily/route.ts` → each slice exports its step and the route only composes; `db/{client,reset*,migrations-status,pool-error-logger}` → `platform/db`; `lib/cron-auth` and `lib/timing-safe-token` → `platform/`; `components/ui` and `components/{page,section}-header` → `ui/`.
- `modules/households/strings.ts` currently imports `@/modules/auth/strings` directly; the shared strings move to the `auth` index or to `households`.
- `apps/web/e2e/`, `apps/web/drizzle/` and `apps/web/scripts/` stay where they are: Playwright and drizzle-kit expect them at the app root.
- Every new slice ships with `index.ts`, `schema.ts` when it owns tables, and an isolation test (ADR-0001, ADR-0008). The reviewer-architecture lens checks the boundaries; ESLint blocks the imports.
- Docs that cite paths (`docs/runbooks/*.md`, `CLAUDE.md` architecture principle 4) are updated in the same PR as the move.

## Amendment 2026-10-01 (#94): a third app-level slice, `guide`

The "Como usar" page (`/como-usar`) is static help copy that describes every other slice without owning any of their data, so it lives in its own app-level slice, `guide`, next to `shell` and `theme`, instead of inflating `shell` (navigation only). It exports the page component and the anchors other slices deep-link to (the connect-bank wizard links to `#meu-pluggy`); a unit test checks that every "Ir para" link still resolves to a route under `app/(app)/`.

## Amendment 2026-10-01 (#95): `shell` owns the guided tours

The per-screen guided tour is part of the app frame, like the user menu that reopens it, so it lives in `shell` instead of a new slice: the overlay and its provider, the `user_tour` table with `user.tours_auto_start` (user-scoped, ADR-0001), and the server actions that record outcomes. The tour definitions (id, version, screen, steps and their copy) sit in one registry, `shell/tours.ts`, rather than in each screen's slice. The server validates a recorded tour id and stamps the tour's current version from that registry, and `shell` must not import domain slices to collect it. Owning slices only mark their elements with `data-tour="<tour>.<step>"` and keep a rendered test that every step's target exists on their screen, importing the registry through `@/modules/shell/test/tours`. A new tour (Reserva, Bancos) is added to the registry, never to the owning slice.

## Amendment 2026-10-03 (#26): a `privacy` slice for the account-level LGPD flows

Deleting an account touches `auth` (the user row, sessions), `households` (succession, households that go with their last member) and `sync` (credentials, connections, the data each household loses), and it belongs to none of them. It lives in its own domain slice, `privacy`, which owns `user.deletion_requested_at`, the `/exclusao-agendada` page's components, the deletion emails and the daily `purgeAccounts` step, and composes the other slices only through their public entry points: `households.planMembershipDepartures`, `households.releaseMembershipsForAccountPurge`, `households.deleteInvitationsForAccountPurge` (2026-10-22, #123) and `households.timeZoneForDepartingUser`; `sync.describeHouseholdDataLoss`, `sync.destroyProviderCredentials` and `sync.deleteConnectionsForAccountPurge`; and from `auth`, `revokeUserSessions`, the pending-deletion session reads (`getPendingAccountDeletion`, `redirectIfAccountDeletionPending`, `ACCOUNT_DELETION_PENDING_ROUTE`) and its transactional email (`getEmailSender`, `renderEmail`, `readAuthBaseUrl`). `auth` owns transactional email for now; when a third slice sends email it moves to `platform/email`. Household deletion stays in `households`, which already owns the household's lifecycle. Export (#25) is the natural next tenant of this slice. The daily unverified sign-up prune (2026-10-22, #123) also lives here and is the one place `privacy` reads another slice's tables beyond `auth/schema`: its guard joins `sync/schema`'s `bank_connection` and `provider_credential` so the job can never erase a user who holds bank data. A new sync table of user-held data must be added to that guard.

## Amendment 2026-10-03 (#27): a new slice, `audit`

Unlike `shell` and `guide`, the access log does not belong to an existing slice: it owns one table, `financial_data_access` (household- and user-scoped, ADR-0001, ADR-0008), and its public entry points are `recordFinancialDataAccess(session, kind)` — called by `ledger`'s overview, transactions and categories page-props, `reserve`'s page-props, `analysis`'s page-props and category suggestions, and `banking-intel`'s Bancos and bank page-props, each only after its own read has already succeeded, and by the account-data export this ticket's #25 adds next — the Casa page's "Seus acessos recentes" section, and `runDailyPruneStep`, composed into `GET /api/cron/daily` like every other slice's step. Putting the log in `households` (the Casa page's own slice) would make it depend on `ledger` and `reserve`'s read paths to know what a "kind" means; putting it in `ledger` or `reserve` would make either depend on the other just to log the other's reads. A cross-cutting concern written to by several slices earns its own slice rather than picking a reluctant owner among them, the same reasoning that keeps `market-data` and `analysis` separate from the slices that consume them.

## Amendment 2026-10-03 (#25): one export reader per slice

The account-data export lives in `privacy`, as the #26 amendment anticipated. It does not read other slices' tables: each slice that holds data about the person exports one reader scoped to the session, and `buildExportDocument`, internal to `privacy`, composes them. The readers are `households.getHouseholdMembershipsForExport`, `sync.getSyncExportData`, `ledger.getLedgerExportAnnotations`, `reserve.getReserveMarksForExport`, `shell.getTourExportData` and `audit.listFinancialDataAccessForExport`. The user row and the user's sessions are read directly off `@/modules/auth/schema`, the carve-out every slice already has for the schema entry point, so `auth` gains no export function. `audit` also gains `recordAccessWithinQuota(session, kind, quota, read)`, which counts, reads and logs under one lock on the user's row; the export is its first caller and goes through it rather than through `recordFinancialDataAccess`, as the #27 amendment had expected. The route (`POST /api/export`) only calls `privacy.handleExportRequest`, and `households.requireHouseholdSessionForDataRights` is the household session check without the terms redirect, so export and deletion stay reachable to someone who has not accepted new terms. A slice that later stores data authored by or about a person adds its own reader and is composed here, or the export silently stops being complete.

## Amendment 2026-10-04 (#114): error boundaries live in slices, not in client convention files

A slice's `index.ts` is a server-graph entry point: most indexes re-export something that touches the database or `next/headers`, so a Client Component that imports one breaks `next build` ("You're importing a module that depends on next/headers"). Next's `error.tsx` and `global-error.tsx` must be Client Components, so they cannot take copy or components from a slice. Route-group error states are therefore slice components built on `next/error`'s `catchError` and wired by a Server Component: the `(app)` group's page-level state is `shell.AppErrorBoundary`, wrapped around `{children}` in `app/(app)/layout.tsx` (keyed by the active household, since switching household keeps the URL), and section states use `ui/section-error-boundary` through a thin wrapper in the slice that owns the copy. `app/global-error.tsx` is the one `app/` file that owns its copy (`en`/`ptBR` in the file), because it replaces the root layout and can lean on nothing else. `lib/test/` holds test-only helpers shared by `app/` tests (today `resolveServerTree`); nothing outside a test file imports it, which review checks because lint does not yet.

## Amendment 2026-10-04 (#29): a `notifications` slice for web push

Push notifications (ADR-0012) get their own slice for the same reason `audit` did: three slices raise the events (`reserve` at month close, `analysis` when a monthly reading is stored, `sync` on a third failure in a row) and none of them should own the others' delivery. `notifications` owns `push_subscription`, the Preferências section, the opt-in actions and a `Notifier` that each job receives as a dependency (in `SyncDeps` and `AnalysisDeps`, and from the daily cron route for the reserve month close; a fake in tests), and the `DELETE /api/push-subscription` handler sign-out calls (`app/api/push-subscription` only routes to `handleForgetDeviceRequest`). It reads `member`, `organization` and `user` off `@/modules/auth/schema` to resolve recipients, like every slice may. The browser half (asking permission, subscribing, unsubscribing, remembering which person subscribed in `feudo.push.owner`, and the sign-out call `forgetThisDevice`) lives in `platform/pwa/push-device`, and the service worker's `push` and `notificationclick` handlers in `platform/pwa/push-handlers`, since they have no domain meaning; the payload shape both sides agree on, and the sign-out route's path and body, are `lib/push-payload`. `privacy` composes `getPushSubscriptionsForExport` into the export and calls `removePushSubscriptionsForAccountDeletion` when a deletion is asked for.

## Amendment 2026-10-13: guided categorization lives in `ledger`, its notice in the shell's slot

Guided categorization (`/categorizar`) and the app-wide uncategorized notice are `ledger` components: they read the overview's window through `readHouseholdDashboardLines`, and the suggestion logic is `packages/core`'s `buildCategorizationQueue`. `shell.AppShell` takes a generic `notice` slot, filled by `app/(app)/layout.tsx` with `ledger.CategorizationNudge` inside its own `Suspense`, so `shell` stays free of domain imports. Both are new `recordFinancialDataAccess(session, "transactions")` callers after their reads: the wizard's page props always, the notice whenever there is a count to show. The layout cannot see the path, so the notice is read on every signed-in screen and the browser hides it on Transações and the wizard, which have their own way in; a member can therefore find a "Transações" access recorded while on any screen.

## Amendment 2026-10-16: `crypto.ts` and the `ENCRYPTION_KEY` reader move to `platform/`

ADR-0013 gives the household Anthropic key its own encrypted secret, read with the same `ENCRYPTION_KEY` Meu Pluggy credentials already use. The envelope encryption (`encryptSecret`/`decryptSecret`, AES-256-GCM with an HKDF-derived key) lived in `modules/sync/crypto.ts`, named for its one caller; a second slice needing the same primitive is exactly the case platform code exists for (CLAUDE.md, architecture principle 4: infrastructure with no domain meaning lives in `platform/`). It moved to `platform/crypto.ts`, gained a required `purpose` parameter (HKDF's `info`) so the two slices' secrets derive different AES keys from one `ENCRYPTION_KEY` and can never decrypt each other's ciphertext even by accident, and `platform/encryption-key.ts` became the one place that reads and validates `ENCRYPTION_KEY` (≥ 32 characters), which `sync/env.ts` and `analysis/env.ts` both delegate to instead of each re-implementing the check. See ADR-0013 for the purpose labels and what each slice's ciphertext is for; its 2026-10-22 amendment adds a required `boundTo` (the row owner's id, as AES-GCM additional data). `platform/test/` holds test helpers only, under the same rule as `lib/test/`.

## Amendment 2026-12-28: the uncategorized notice and its slot are gone

The app-wide uncategorized notice, its cookie and `shell.AppShell`'s `notice` slot were removed: the count now lives on Nosso banco (`/`), under "O que pode mudar a resposta", read through `ledger.countUncategorizedTransactions`. Transações keeps its own month notice, and Visão geral shows one for the month on screen. Nosso banco itself belongs to `analysis` (its page props and components), which composes `banking-intel`'s bank-choice context, `ledger`'s count and `sync`'s list of members without an account. This supersedes the notice part of the 2026-10-13 amendment.

## Amendment 2026-12-28: menu sections are routes, owned by `shell`

The menu has four destinations, three of them with parts. Each part is a real route under a nested layout that renders `shell.SectionTabs`, a row of links with `aria-current`; `shell` owns the section definitions and their strings, and the address of every menu screen and of the screens they link to lives in `lib/routes.ts`. Client-side tabs were rejected: they would load every part's data on each visit, record accesses to financial data nobody looked at (ADR-0008) and leave the parts without addresses of their own to link, redirect or keep offline (ADR-0007). Old addresses are answered with a permanent redirect by `proxy.ts`, through the pure `platform/legacy-routes`. `sync` is now an audit writer too: its Contas page-props call `recordFinancialDataAccess` after their reads (ADR-0008).

## Amendment 2026-12-28: Transações is a section of four routes

Todas (`/transacoes`), Categorizar (`/transacoes/categorizar`), Vínculos (`/transacoes/vinculos`) and Regras (`/transacoes/regras`, formerly `/categorias`) replace the client tabs of the old `/categorizar`, which were the last use of `ui/page-tabs`. The pending counts in the section row are passed by the layout into `shell.SectionTabs` as nodes keyed by each part's address, so `shell` stays free of domain imports. All four destinations now have parts.

Every part therefore reads the categorization window for two numbers, a deliberate exception to "each part loads only its own data": the read is streamed, and shared with the page on Categorizar and Vínculos (`lib/request-now` plus `cache()`). The section has no `loading.tsx`, because Next prefetches a menu link down to the first loading boundary and would run that read for people who never open Transações. A layout is not rendered again when moving between its parts, so a change made by someone else shows in the row on the next action or reload.

## Amendment 2026-12-28: the readers behind the Arca summary

`privacy` composes the Arca summary (ADR-0015) the way it composes the export: `sync.getOwnHouseholdAccounts(session)` and `ledger.getHouseholdIncomeLines(db, scope, clock)` are each slice's reader, and `packages/core` turns their rows into the document.

## Amendment 2026-12-28: connected apps live in `auth`

The OAuth provider (ADR-0016) is a Better Auth plugin over the session, user and member tables, so `auth/connected-apps` owns its clients, tables, guards and tokens. `privacy` owns what a connected app may see: the consent page, the "Desconectar" control and `GET /api/arca/summary`, which asks `auth.resolveAppAccess` who a token belongs to and then uses the same readers as the file. The route handler under `app/` only delegates.

## Amendment 2026-12-29: sync calls ledger

The sync carries a replaced transaction's manual choices inside its own write transaction (ADR-0005), through `carryTransactionAnnotations` from `@/modules/ledger`: the annotation tables stay ledger's. It was then the one TypeScript call from `sync` into `ledger` (there are two since 2027-01-01, below; see the next amendment for the SQL one); ledger imports only `@/modules/sync/schema`, so there is no cycle.

## Amendment 2026-12-30: one carry in SQL crosses slices

When another copy of a repeated account starts to count, the household's choices are copied to it by `bank_account_carry_choices` (now in migration `0049`, ADR-0005 third and fourth amendments and that of 2027-01-01). It writes sync's own `bank_account` label and `bank_account_person` (which `bank_connection_deleted_trigger` also writes before a connection goes), ledger's annotation tables (`transaction_categorization`, `internal_transfer_mark`, `categorization_deferral`, `transaction_link`, `transaction_link_dismissal`) and reserve's `reserve_mark`. It is SQL because the counted copy can go by a cascade (a deleted connection, a departure, a deleted user) in which no service runs, and a second implementation in TypeScript for the other cases would drift from it. `sync` calls the same function, and `bank_account_take_back_reserve_mark`, which undoes a carried reserve mark, and `bank_account_drop_outdated_reserve_mark`, which lets the destination's mark win over an older one of an account moved back; nothing else writes those tables from outside their slices.

It is a second list of the choices a transaction can hold, next to `ledger/carry-annotations.ts`, which carries them inside one account when the provider recreates a row. A new choice table, or a renamed column, must be considered in both: the SQL is not type-checked, and a column it no longer finds fails the deletion that fired it. The schemas of those tables point here.

## Amendment 2027-01-01: who an account belongs to is read by ledger

`sync` now makes two calls into `ledger`: `carryTransactionAnnotations` and `readAccountPeople`, which resolves the people of each of the household's accounts. The reader lives in `ledger` because calculations need it to know when each account starts counting (ADR-0003, 2027-01-01) and `ledger` may not import `sync`'s entry point, which would close a cycle; `sync` reads the same rows through it, so the rules exist once. `ledger` still imports only `@/modules/sync/schema`.
