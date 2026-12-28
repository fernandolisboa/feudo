# Feudo — Product

A PWA for households that pool their income. The first household is the owner's, but the product
is multi-tenant from day one: anyone can register, connect their own banks and invite their
partner.

Its centre is one decision: which bank the household should use for its joint account, and what
that would cost. Bank connections, spending and balances exist to answer it with the household's
own figures.

## Who it is for

Couples and small households that share income and want one calm place to see where the money
goes, how much of it to keep as an emergency reserve and where, and whether their banks are
serving them or trapping them.

## The three jobs

### 1. Ledger and visibility

Accounts, cards and transactions synced from each person's own bank connection (Meu Pluggy today),
never through a shared credential. Categorized spending,
monthly evolution, savings rate. Per household, with shared and individual accounts. Transfers
between the household's own accounts are recognized and never counted as spending.

### 2. Emergency reserve

Compute the target reserve as multiples of the household's average fixed cost. Rank where to
keep it across the household's connected accounts using: % of CDI, real yield versus IPCA, daily
liquidity, FGC coverage.

### 3. Banking intelligence

Evaluate which banks fit the household's profile: card benefits, access to investment products,
app and tech quality, security features, fees, and especially how much a bank locks you in
(arbitrary limits, forced products, friction to move money out). Output is a scored comparison
with reasoning, refreshed periodically.

## Core screens

1. Onboarding and household setup: registration, verification, create or join a household,
   consent, connect banks.
2. Nosso banco, the first screen: which bank the AI chose for the joint account and why, the
   household's picture and what could change the answer. Its parts are Bancos (every reviewed bank
   and what each card would cost the household), Critérios (account types and weights) and Análises
   (the analyst's readings).
3. Finanças: Visão geral (spending by category, monthly evolution, savings rate), Contas (balances
   and bank connections) and Reserva (target, current coverage, ranked placement options with
   trade-offs).
4. Transações, to check and correct that picture: Todas (the ledger), Categorizar (the uncategorized
   ones, one at a time), Vínculos (suggested links) and Regras (categories and rules).
5. Configurações: Pessoas, Preferências, IA and Privacidade.

## Principles that shape the product

- AI interprets; it never calculates or invents numbers. Every number on screen comes from
  deterministic code over synced data.
- Tenant isolation is absolute. A household never sees another household's data.
- Privacy by design (LGPD): consent before connecting banks, minimal storage, export and deletion.
- Money is exact: integer centavos, Brazilian formatting.
- Calm and trustworthy. No gamification, no upsell, no fintech-landing-page energy.

## Platform reality

~90% Windows PC (Edge/Chrome), ~6% Android, rest Apple. Installable PWA on all of them.
Offline: read-only shell and last-known data.

## Out of scope for now

Native builds, risk investing, options, backtests, billing and plans.
