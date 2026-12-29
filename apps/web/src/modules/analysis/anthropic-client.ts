import Anthropic from "@anthropic-ai/sdk";
import type { AnalysisInput } from "@feudo/core";
import { z } from "zod";

import { errorName } from "@/lib/error-name";
import {
  EFFORT,
  MIN_ATTEMPT_MS,
  PINNED_MODEL_IDS,
  type AccountFailure,
  type AiClient,
  type AiFamily,
  type AiRequest,
  type AiResult,
  type AiTier,
  type CategorySuggestionAiRequest,
} from "./ai-client";
import { resolveModelId } from "./model-resolution";

const MAX_TOKENS = 16_000;

// Category suggestions run Haiku 5.5 with adaptive thinking on by default,
// and thinking tokens count toward max_tokens; this is well above what 40
// index/subcategory answers need so thinking cannot truncate the answer
// (verified against the current Claude API reference, 2026-11-25).
const MAX_TOKENS_LIGHT = 8_000;

// Haiku 5.5 has no server-side refusal fallback; sending the beta or
// `fallbacks` for it is rejected by the API, so only Sonnet and Opus get them.
const SERVER_SIDE_FALLBACK_BETA = "server-side-fallback-2026-07-01";

type JsonSchema = Record<string, unknown>;

const STRING_SCHEMA: JsonSchema = { type: "string" };
const STRINGS_SCHEMA: JsonSchema = { type: "array", items: STRING_SCHEMA };
const NULL_SCHEMA: JsonSchema = { type: "null" };

function objectSchema(properties: Record<string, JsonSchema>): JsonSchema {
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}

function bankChoiceSchemaFor(optionIds: readonly string[]): JsonSchema {
  if (optionIds.length === 0) {
    return NULL_SCHEMA;
  }
  const bank: JsonSchema = { type: "string", enum: optionIds };
  return objectSchema({
    bank,
    verdict: STRING_SCHEMA,
    reasons: STRINGS_SCHEMA,
    counterArgument: STRING_SCHEMA,
    runnerUp:
      optionIds.length === 1 ? NULL_SCHEMA : objectSchema({ bank, wouldWinIf: STRING_SCHEMA }),
    confirmAtBranch: STRINGS_SCHEMA,
    citedKeys: STRINGS_SCHEMA,
  });
}

// Structured outputs constrain the reply to this shape; the length, citation
// and cross-field rules the schema cannot express are checked afterwards by
// packages/core's analysisOutputSchema and findAnalysisViolations.
function outputSchemaFor(input: AnalysisInput): JsonSchema {
  return objectSchema({
    bankChoice: bankChoiceSchemaFor((input.bankOptions ?? []).map((option) => option.id)),
    summary: STRING_SCHEMA,
    reading: STRING_SCHEMA,
    tradeOffs: STRINGS_SCHEMA,
    counterArgument: STRING_SCHEMA,
    citedKeys: STRINGS_SCHEMA,
  });
}

type CreateParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
type Effort = "low" | "medium" | "high";

// Haiku never gets the server-side fallback beta or `fallbacks` (the API
// rejects both for it); Sonnet and Opus get both, for every call shape.
function buildParams(
  modelId: string,
  family: AiFamily,
  effort: Effort,
  system: string,
  user: string,
  schema: Record<string, unknown>,
  maxTokens: number,
): CreateParams {
  const params: CreateParams = {
    model: modelId,
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content: user }],
    output_config: {
      effort,
      format: { type: "json_schema", schema },
    },
  };
  if (family === "haiku") {
    return params;
  }
  return { ...params, betas: [SERVER_SIDE_FALLBACK_BETA], fallbacks: "default" };
}

type BetaMessageResponse = Anthropic.Beta.Messages.BetaMessage;
type BetaStopReason = Anthropic.Beta.Messages.BetaStopReason;

type StopClassification = "parse" | "refused" | "truncated" | "malformed";

// Claude Opus 5.6 and Sonnet 5.6 end with this when the output never matched
// the requested schema; the pinned SDK's union predates it.
type StopReason = BetaStopReason | "schema_enforcement_failed";

// Exhaustive over the known stop reasons: a variant added to the SDK that is
// not one of these fails the build here, and one the API ships before the SDK
// knows it is "malformed" at runtime, never read as an answer.
// tool_use/pause_turn/compaction are never requested (no tools, no
// multi-turn agentic runs), so seeing one means the API answered in a shape
// nothing here asked for, same as an absent stop_reason.
function classifyStopReason(stopReason: StopReason | null): StopClassification {
  if (stopReason === null) {
    return "malformed";
  }
  switch (stopReason) {
    case "end_turn":
    case "stop_sequence":
      return "parse";
    case "refusal":
      return "refused";
    case "max_tokens":
    case "model_context_window_exceeded":
      return "truncated";
    case "tool_use":
    case "pause_turn":
    case "compaction":
    case "schema_enforcement_failed":
      return "malformed";
    default:
      stopReason satisfies never;
      return "malformed";
  }
}

function mapMessage(response: BetaMessageResponse): AiResult {
  const usage = {
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
  };
  const classification = classifyStopReason(response.stop_reason);
  if (classification === "refused") {
    return { status: "refused", model: response.model, usage };
  }
  if (classification === "truncated") {
    return { status: "truncated", model: response.model, usage };
  }
  if (classification === "malformed") {
    return { status: "malformed", model: response.model, usage };
  }
  const text = response.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("");
  try {
    return { status: "ok", output: JSON.parse(text), model: response.model, usage };
  } catch {
    return { status: "malformed", model: response.model, usage };
  }
}

const errorCodeSchema = z.object({
  error: z.object({ details: z.object({ error_code: z.string() }) }),
});

const SPEND_CAP_CODES: ReadonlySet<string> = new Set([
  "enforced_spend_limit_reached",
  "contract_spend_limit_reached",
]);

// An empty balance and a spend limit the account owner set both come as a
// plain 400 with no error code, so only the message tells them from a bad
// request (https://platform.claude.com/docs/en/api/rate-limits#spend-limits).
// A changed message only falls back to the generic failure.
const NO_CREDIT_MESSAGE = /credit balance is too low|specified (workspace )?API usage limits/i;

function accountFailure(error: unknown): AccountFailure | null {
  if (!(error instanceof Anthropic.APIError)) return null;
  switch (error.status) {
    case 401:
    case 403:
      return "key_rejected";
    case 402:
      return "no_credit";
    case 400:
      return NO_CREDIT_MESSAGE.test(error.message) ? "no_credit" : null;
    case 429: {
      const body = errorCodeSchema.safeParse(error.error);
      return body.success && SPEND_CAP_CODES.has(body.data.error.details.error_code)
        ? "no_credit"
        : null;
    }
    default:
      return null;
  }
}

function mapError(error: unknown): AiResult {
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return { status: "timed_out", model: null, usage: null };
  }
  const account = accountFailure(error);
  if (account !== null) {
    console.warn(`analysis: model call turned away (${account})`);
    return { status: account, model: null, usage: null };
  }
  const status = error instanceof Anthropic.APIError ? ` ${String(error.status)}` : "";
  console.warn(`analysis: model call failed (${errorName(error)}${status})`);
  return { status: "unavailable", model: null, usage: null };
}

function isResolutionRejection(error: unknown): boolean {
  return (
    accountFailure(error) === null &&
    (error instanceof Anthropic.BadRequestError || error instanceof Anthropic.NotFoundError)
  );
}

// Listing models is a lookup, not the reading itself: it gets a short budget
// of its own regardless of the tier's timeout, so a slow or hanging listing
// call still leaves time for the pinned-id fallback to answer.
const MODEL_LIST_TIMEOUT_MS = 5_000;

async function listAllModels(client: Anthropic): Promise<unknown[]> {
  const models: unknown[] = [];
  for await (const model of client.models.list(undefined, { timeout: MODEL_LIST_TIMEOUT_MS })) {
    models.push(model);
  }
  return models;
}

// Shared by complete and suggestCategories: one attempt on the resolved
// model id and, only when the API rejects it outright (never on a refusal,
// an outage or any other failure) and the rejected id was not already the
// pinned one, one more attempt on the pinned id within whatever is left of
// the original timeout — never a second full one, and skipped outright when
// too little of it remains for a fair shot.
async function createWithPinnedRetry(
  client: Anthropic,
  requestedModelId: string,
  pinnedModelId: string,
  timeoutMs: number,
  minAttemptMs: number,
  paramsFor: (modelId: string) => CreateParams,
): Promise<AiResult> {
  const startedAt = Date.now();
  try {
    const response = await client.beta.messages.create(paramsFor(requestedModelId), {
      timeout: timeoutMs,
    });
    return mapMessage(response);
  } catch (error) {
    if (requestedModelId === pinnedModelId || !isResolutionRejection(error)) {
      return mapError(error);
    }
    const remainingMs = timeoutMs - (Date.now() - startedAt);
    if (remainingMs < minAttemptMs) {
      console.warn(
        `analysis: model ${requestedModelId} was rejected, no time left to retry on ${pinnedModelId}`,
      );
      return mapError(error);
    }
    console.warn(`analysis: model ${requestedModelId} was rejected, retrying on ${pinnedModelId}`);
    try {
      const response = await client.beta.messages.create(paramsFor(pinnedModelId), {
        timeout: remainingMs,
      });
      return mapMessage(response);
    } catch (retryError) {
      return mapError(retryError);
    }
  }
}

export function createAnthropicAiClient(apiKey: string): AiClient {
  const client = new Anthropic({ apiKey, maxRetries: 0 });

  return {
    async resolveModel(family, tier) {
      try {
        const models = await listAllModels(client);
        return resolveModelId(models, family, tier);
      } catch {
        return PINNED_MODEL_IDS[family];
      }
    },

    complete(request: AiRequest): Promise<AiResult> {
      const pinned = PINNED_MODEL_IDS[request.family];
      return createWithPinnedRetry(
        client,
        request.model,
        pinned,
        request.timeoutMs,
        MIN_ATTEMPT_MS[request.tier],
        (modelId) =>
          buildParams(
            modelId,
            request.family,
            EFFORT[request.tier],
            request.system,
            request.user,
            outputSchemaFor(request.input),
            MAX_TOKENS,
          ),
      );
    },

    suggestCategories(request: CategorySuggestionAiRequest): Promise<AiResult> {
      const pinned = PINNED_MODEL_IDS[request.family];
      const tier: AiTier = "light";
      return createWithPinnedRetry(
        client,
        request.model,
        pinned,
        request.timeoutMs,
        MIN_ATTEMPT_MS[tier],
        (modelId) =>
          buildParams(
            modelId,
            request.family,
            EFFORT[tier],
            request.system,
            request.user,
            request.outputSchema,
            MAX_TOKENS_LIGHT,
          ),
      );
    },
  };
}
