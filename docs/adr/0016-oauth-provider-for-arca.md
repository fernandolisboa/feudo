---
status: accepted
date: 2026-12-28
---

# Arca reads the summary through OAuth, with Feudo as the provider

Arca can read the summary of ADR-0015 directly instead of receiving a file (#190). The connection is
optional, the person authorizes it in Feudo, and they choose what Arca may read.

## Decision

- **Better Auth's OAuth provider plugin** (`@better-auth/oauth-provider`, same version as
  `better-auth`), authorization code with PKCE S256 and rotating refresh tokens, under `/api/auth`.
  Feudo writes no protocol code. Access tokens are opaque, never JWTs, because a JWT cannot be
  revoked at once. Tokens and codes are stored as SHA-256 hashes.
- **Clients are code, not rows.** `auth/connected-apps/clients.ts` holds each client's id, name,
  redirect addresses and scopes, and the plugin resolves them through its client-discovery extension.
  Production has only `arca`;
  every other environment has only `arca-preview`. A second app would need its own scopes and its own
  minimum in the consent guard, which today names Arca's; nothing is built for one. The
  `oauth_client`, `oauth_resource`, `oauth_client_resource` and `oauth_client_assertion` tables exist
  because Better Auth checks for them on every request; nothing writes to them, and resource
  indicators and client assertions are refused.
- **Scopes**: `arca.balances`, `arca.investments`, `arca.income`, `arca.names` and `offline_access`.
  A consent needs at least one of the first three and always carries `offline_access`; the server
  refuses any other, whatever the page sent.
- **One connection is one `oauth_consent` row**, for a user, a household and an app. The household is
  the one active when the person consents and never moves afterwards. A user has at most one connection
  per app: a new consent deletes the old one, with its tokens, before the plugin writes the new one.
- **The database ends access, not the callers.** Tokens reference their consent, and a consent
  references its `member` row, both with cascading deletes. Leaving, being removed, a purge and
  "Desconectar" therefore remove every token, and a token cannot exist without a consent. Deletion
  requests, which keep the rows during the grace, delete the consents themselves, so cancelling a
  deletion does not bring a connection back.
- **Every use is checked again.** Exchanging a code, refreshing and reading all require a live
  connection: consent present and younger than 365 days, membership present, user and household not
  pending deletion. The scopes of a read are those of the token that the consent also holds.
- **Consent is always asked.** The provider would skip it when a consent exists, so Feudo forces
  `prompt=consent` on every request that arrives from outside.
- **Lifetimes.** Access tokens last one hour. Refresh tokens rotate on every use and last as long as
  the connection may, 365 days from the authorization, which no refresh extends. Reusing a spent
  refresh token ends the connection's tokens. A refresh may not ask for scopes other than the token's,
  because the plugin would then stop rotating it. The grace interval the plugin offers is off, because
  it would keep a usable response in the database.
- **Closed endpoints.** Only `authorize`, `consent`, `token` and `revoke` answer. Client registration
  and management, introspection, userinfo, logout, consent management, resources and the discovery
  documents answer 404.
- **`GET /api/arca/summary`** takes the bearer token and answers
  `{ "accepted": [...], "summary": {...} }`, always `no-store`. 401 has one body for every reason a
  token does not work; 403 `terms_required` when the person has not accepted the current terms, which
  leaves the connection alive; 429 with `Retry-After` past 24 reads per user per rolling 24 hours.
  Each read is recorded as a financial-data access of kind `arca_connection`.
- The endpoint has no session, so the scope is rebuilt from the token's user and household after the
  live-connection check, and everything below it goes through the same scoped readers as the file.

## Considered

- **A key the person pastes into Arca.** Simpler, but nothing limits what it reads, and a leaked key
  lasts until someone notices. Rejected by the owner in favour of OAuth.
- **A client row inserted by migration.** Migrations run in every environment, so previews would hold
  production's client.
- **A connection table of Feudo's own.** It would repeat the consent row; the last read already comes
  from the access log.

## Consequences

- Feudo now sends personal data to another app, when the person authorizes it: ADR-0008, ADR-0015 and
  the privacy policy say so, and everyone accepts the terms again.
- `member` gains a unique (user, organization) index, which the foreign key needs.
- Signing out of Feudo revokes the access token issued from that session; Arca refreshes and goes on.
  Resetting the password ends the connection, because whoever held the account may have made it.
- The daily cron deletes connections past 365 days, those left without a usable refresh token for a
  day, expired access tokens, and refresh tokens spent more than 30 days ago.
- An upgrade of the plugin may add endpoints; a test lists every one it registers and fails on a new
  one.
