---
status: accepted
date: 2026-09-02
---

# The AI layer interprets computed numbers; it never computes or invents them

Language models are unreliable at arithmetic and eager to recommend, while a household finance tool must be exact and calm. We split the system into three layers, data → deterministic → interpretation, and give the AI layer a narrow contract: it receives numbers already computed by `packages/core`, returns an interpretation in a fixed structure, and is never the source of any figure shown on screen.

## Contract

**Input**: a structured, Zod-validated object built by the `analysis` module from deterministic outputs (for example: monthly income, spending by kind, savings rate, average fixed cost, reserve target and coverage, per-position net real yield, bank comparison scores) together with the reference constants those numbers rest on (the income-tax regressive table with its brackets and day thresholds, the FGC limit). Each input carries a label the model can cite. No raw transactions, no free-text bank descriptions, no personal identifiers.

**Model and persona**: `@anthropic-ai/sdk`, Sonnet by default, Opus only for the monthly deep analysis. The persona is a conservative analyst who states trade-offs explicitly (liquidity × yield × risk), cites the input labels it relied on, and may not recommend a product or institution without stating the counter-argument.

**Output**: a Zod-validated structure (sections of plain text, cited input labels, listed trade-offs). Any number that appears in the output must equal an input value; the validator rejects outputs that introduce numbers not present in the inputs. Output is rendered as text, never as HTML.

**Storage and attribution**: every analysis is stored with its full input object, prompt version, model id, household id and timestamp. Prompts are versioned files under `prompts/` with fixture tests; changing a prompt is a new version, never an edit in place.

**Limits**: AI endpoints are rate limited per household; the monthly deep analysis runs once per household per month from the cron, and on-demand analyses are capped per day (value set in the ticket that ships them).

## Consequences

- The deterministic layer must expose every number the analysis needs; if the AI "needs" a number that does not exist yet, the work is a `packages/core` ticket first.
- Analyses are reproducible: same inputs + same prompt version + same model can be re-run and compared, which is how prompt changes are reviewed.
- The AI is optional to the product's correctness: every screen works with the AI disabled, since no number comes from it.

## Amendment 2026-10-02 (#24): what the first implementation settled

- **Facts are the screens' own strings.** The input is a list of facts, each a stable key, a pt-BR label and a pt-BR value, built from the same view models Visão geral, Reserva and Bancos render (`getLedgerAnalysisFacts`, `getReserveAnalysisFacts`, `getBanksAnalysisFacts`) plus the reference constants (income-tax brackets, exempt products, FGC and FGCoop limits). A figure the analyst quotes is one the household can find on screen, or a count of rows a screen lists (how many reserve suggestions, positions needing attention or excluded placements there are). Account names and typed connection labels stay out, since they are free text the household wrote; an institution appears only once matched to the reference list.
- **What a reading covers.** Both kinds read the ledger for the household's last closed month, so a reading never rests on a month still filling in; the reserve and the bank comparison are read as they stand. A household with no account gets no reading and spends nothing. (2026-12-27: with an analysis start set, neither kind, on demand or monthly, reads a month before the one the start falls in; it writes no reading and spends nothing. When a start is set, the input also carries it as the `ledger.analysis_start` fact, which says when the month it falls in counts only in part.)
- **The validator.** Every run of digits in the output, read the Brazilian way (dot as thousands separator, comma as decimal, leading and trailing zeros ignored, a leading minus kept, so a deficit quoted without its sign is rejected), must appear in a fact's label or value or in the month label, and every cited key must exist in the input. A rejected answer gets one more attempt with the violations spelled out; a second rejection fails the reading, which is stored as failed and never shown. A number written out in words is not caught; the prompt forbids it.
- **Models.** `claude-sonnet-5-5` at medium effort for on-demand readings, `claude-opus-5-5` at high effort for the monthly one, with structured outputs (JSON schema) and the server-side fallback beta, so an overloaded model is answered by a fallback whose id is what gets stored. The SDK does not retry; the service gives each call a timeout inside the request's own budget (60 s for on-demand, the cron's 300 s for monthly).
- **Prompts live in the slice**, under `apps/web/src/modules/analysis/prompts/`, not a root `prompts/` folder, because Next compiles only the app's own tree. Each version is a file (`analyst-v1.ts`); its test pins the system prompt's hash, so changing it is a new version, and checks the rendering against fixtures.
- **Limits.** On-demand: three readings per household per household-local day, each press counting, checked under a lock on the household row like the manual sync quota; one reading at a time per household, a running one older than ten minutes being treated as abandoned. Monthly: the daily cron (`/api/cron/analysis`, 08:00 UTC) writes at most one successful reading per household per closed month (a partial unique index) and gives up on a month after three failures.
- **Switch.** `AI_PROVIDER` is `anthropic`, `fake` or `off`; unset, it is `anthropic` when `ANTHROPIC_API_KEY` exists and `off` otherwise. The fake client, a canned reading quoting the first facts, is refused in production. Off hides the panel and makes the cron a no-op.

## Amendment 2026-10-13: analyst-v2 and the Análises screen

- **Output.** analyst-v2 asks for two more fields: `summary`, one sentence, and `banks`, one paragraph reading the bank comparison against the household's month and reserve. `reading` keeps the month and the reserve. Both new fields are optional in `analysisOutputSchema`, which reads stored rows, because analyst-v1 readings have neither; a fresh answer is parsed with `currentAnalysisOutputSchema`, which requires them (as does the structured-output schema sent to the model), and the validator checks them like every other field. analyst-v2 changes only the field list: its rules are v1's word for word, and it reuses v1's user message.
- **Where readings show.** Análises (`/analises`) shows a reading whole, its figures used beside it, and the household's last twelve successful readings; Bancos shows the newest reading's bank paragraph with a link to it; Visão geral and Reserva show its summary (an analyst-v1 reading's first paragraph), counter-argument and figures used beside them, with the same link (amended 2026-10-24 at the owner's request: the figures used now appear beside the summary too), so no excerpt of a reading appears without its counter-argument or a way to the trade-offs. Every one of these is a read of stored rows: no page view calls the model, and the cost stays at the monthly reading plus the on-demand quota.

## Amendment 2026-10-16 (ADR-0013): household keys and model families

- **Switch, revised.** `AI_PROVIDER` stays `anthropic`, `fake` or `off`, but it no longer decides whether any household has an analyst: unset now means `anthropic`, which needs only `ENCRYPTION_KEY` (missing → `off`, since nothing could open a stored key). `isAnalysisEnabled` became per-household: `anthropic` with no key registered is off for that household alone; `fake` stays on for every household (it ignores keys) and is still refused in production; `off` is off for everyone. The server-wide `ANTHROPIC_API_KEY` is gone.
- **Models, revised.** Sonnet and Opus are no longer fixed per reading kind: each household picks a family (Haiku, Sonnet or Opus) for its monthly reading and another for its on-demand one, defaulting to Opus and Sonnet. The newest version of the chosen family is resolved at call time from `client.models.list()`, never pinned in code beyond a safety net (`claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`) used when resolution fails, finds nothing, or the API rejects a freshly resolved id. Effort still follows the reading's depth (medium for on-demand, high for monthly), not the family; the server-side fallback beta is sent for Sonnet and Opus but never for Haiku. See ADR-0013 for the full decision, including the household's own encrypted key.

## Amendment 2026-11-25 (ADR-0014): category suggestions narrow the input rule

- **The input rule is per use.** "No raw transactions, no free-text bank descriptions, no personal identifiers" remains the analyst reading's contract, and the default for any new AI use. ADR-0014 adds one exception: category suggestions send the description, absolute amount and direction of the guided window's pending transactions that the household's history cannot place, only when a member presses "Sugerir categorias com IA", through the household's own key. Nothing else from a transaction (date, account, institution, documents) and nothing personal beyond what a description itself contains is ever sent.
- **It is classification, not interpretation.** The output is a subcategory id from a closed list, or null, constrained by structured outputs and re-validated with Zod; it contains no number, so the number validator does not apply, and it is never applied without a member saving it.
- **Storage by reference.** "Every analysis is stored with its full input object" holds for readings. A category suggestion stores the transaction it answers (whose row is the input of record), the prompt version (which pins the taxonomy it was offered by hash) and the model, never a copy of the description; it is reproducible while the transaction exists and is deleted with it. That taxonomy pin guards only the current prompt version, because the taxonomy is rendered live: once a version is superseded, its system text stays frozen and hash-pinned, its taxonomy pin is retired, the block it rendered is recoverable only from git history, and its stored suggestions are no longer read.
- **Limits.** Five presses per household per household-local day, one at a time, at most 40 description groups per call, under the same household-row lock as the on-demand quota.

## Amendment 2026-12-28: analyst-v3 chooses the joint-account bank

- **A field, not a reading kind.** The choice is `bankChoice`, a structured field of the analyst reading (monthly and on demand), replacing analyst-v2's `banks` paragraph. It reads the same facts, so one call answers both, it counts in the same daily quota, and it needs no new table, enum value or migration.
- **Input.** `bankOptions` (the banks that may be chosen) and `banksInUse`, each `{id, name}`, both optional on the way out of the database, since earlier inputs lack them. No options are sent when no bank meets the household's requirements, or when there is no complete month since the analysis start; `bankChoice` must then be null.
- **Output.** `bankChoice` is null or `{bank, verdict, reasons, counterArgument, runnerUp, confirmAtBranch, citedKeys}`. The structured-output JSON schema is built from the input: `bank` is an enum of the option ids, `runnerUp` is null with a single option.
- **Validator.** On top of the number and citation rules, it rejects: options given and no choice; a choice with no options; a chosen or runner-up bank outside the options; a runner-up equal to the chosen bank, missing with two or more options or present with one; and a bank named in the choice's text that is neither an option nor in use.
- **Limits of bank-name detection.** It reads Feudo's own institution list plus a short alias list, case-sensitive on purpose ("inter" is not "Inter", "Caixa eletrônico" and "Caixa 24 horas" are cash machines). A bank that is not on Feudo's list, or a name written in another casing (all caps included: "ITAÚ") or followed by a hyphen and a letter ("Inter-bancário"), is not caught.
- **Model and budget.** On-demand readings got longer: the action's budget is 120 s and a standard call's timeout 60 s; every page hosting the button exports `maxDuration = 120`.
- **One source.** `getBankChoiceContext` (banking-intel) replaces `getBanksAnalysisFacts`: the screen and the analyst read the options and the facts from it.
- **Screens.** No page view calls the model. `/` (Nosso banco) shows the newest reading's choice while its bank is still an option, and says when it is stale: a newer month has closed, or the set of options, which options the household already uses, the weights, the account types required, an option's score or position, or an option's card cost differs from what the reading was given. A balance movement by itself does not count; one that changes a card's cost does. With the analyst off the page keeps banking-intel's deterministic headline. The bank paragraph on Bancos ("O que o analista diz") is gone.

## Amendment 2026-12-28: the reading is shown in one place

- **Where readings show.** Only Análises (`/analises`) shows the analyst's reading. Visão geral and Reserva no longer repeat its summary, so no excerpt of a reading exists to carry its counter-argument with it. Nosso banco and Análises keep showing the **Bank choice**. Bancos shows no bank paragraph (analyst-v3 removed it). Facts, prompts, validator, quota and `maxDuration` are unchanged; the pages that host the analysis button are Nosso banco and Análises.

## Amendment 2026-12-28: per-bank facts and the start date

- Banks missing a required account type and banks the household corrected are one fact each (`banks.unmet.<id>`, `banks.corrections.<id>`), so no value grows with the number of banks (#183). Stored inputs keep the old joined keys and still read.
- An input that breaks the contract is a typed outcome: an error message on demand, a failed household in the monthly run.
- The bank choice is also stale when the calculation start was set, moved or cleared since the reading, compared by date and only between inputs shaped like analyst-v3 (#187).

## Amendment 2026-12-29: refused keys, and which reading Nosso banco shows

- **The household's account is not a failed reading.** A 401 or 403, a 402, a spend-cap 429, and the two 400s Anthropic words only in the message (empty balance, a spend limit the account owner set) are typed `key_rejected` or `no_credit`. Nothing was billed, so they count in neither the on-demand quota, the monthly three strikes nor the category-suggestion quota, and are not retried on the pinned model; a refusal that follows a billed attempt keeps that attempt's reason and counts. Presses are still bounded: five refusals in an hour pause the button that got them (on-demand readings and category suggestions count separately), until the hour passes or the key settings are saved again. The monthly run is not paused: it asks once a day while the household stays refused, and reports it as `turnedAway`, which does not fail the cron. The rows stay stored with their reason. (Amended 2026-12-30: since 2026-12-30 a failed reading keeps an empty input, and the refused ones are deleted by the daily job after 24 hours, past the only window that counts them.)
- **Nosso banco** reads the newest successful reading that carries a `bankChoice`, not merely the newest one. It is stale when the banks in use differ from those the reading was given, which covers a connected bank that cannot be chosen.
- **Análises** marks that same reading's choice when its bank is no longer an option.

## Amendment 2027-01-01: the date the analyst gets when starts differ

- The `ledger.analysis_start` fact carries one date and no names: the household's calculations' shared date, or, while people's starts differ, the date of the current averages' basis (the earliest start while no month is complete). The date can be a member's own, including when the household set none.
- A reading is refused while the last closed month ends before the earliest start. A bank is chosen only once a month is complete for some basis; the bank choice goes stale when the quoted date changes.
- `ledger.average_fixed_cost` is left out when the analysed month's average counts from another date than the quoted one; the reserve facts carry the current average.
