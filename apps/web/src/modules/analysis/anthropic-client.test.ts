import { afterEach, describe, expect, it, vi } from "vitest";

const create = vi.fn<(params: unknown, options: unknown) => Promise<unknown>>();
const list = vi.fn<(params?: unknown, options?: unknown) => Iterable<unknown>>();

vi.mock("@anthropic-ai/sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@anthropic-ai/sdk")>();
  class FakeAnthropic {
    static APIError = actual.APIError;
    static APIConnectionTimeoutError = actual.APIConnectionTimeoutError;
    static BadRequestError = actual.BadRequestError;
    static NotFoundError = actual.NotFoundError;
    beta = { messages: { create } };
    models = { list };
  }
  return { ...actual, default: FakeAnthropic };
});

const { APIError, BadRequestError, APIConnectionTimeoutError, InternalServerError } =
  await import("@anthropic-ai/sdk");
const { createAnthropicAiClient } = await import("./anthropic-client");
const { FIXTURE_CHOICE_INPUT, FIXTURE_INPUT, FIXTURE_OUTPUT } = await import("./test/fixtures");

const REQUEST = {
  tier: "deep" as const,
  family: "opus" as const,
  model: "claude-opus-5-5",
  system: "system prompt",
  user: "user prompt",
  input: FIXTURE_INPUT,
  timeoutMs: 90_000,
};

function message(overrides: Record<string, unknown> = {}) {
  return {
    model: "claude-opus-5-5",
    stop_reason: "end_turn",
    usage: { input_tokens: 1800, output_tokens: 650 },
    content: [
      { type: "thinking", thinking: "" },
      { type: "text", text: JSON.stringify(FIXTURE_OUTPUT) },
    ],
    ...overrides,
  };
}

function modelInfo(id: string, createdAt: string) {
  return {
    id,
    created_at: createdAt,
    capabilities: {
      structured_outputs: { supported: true },
      effort: { supported: true, medium: { supported: true }, high: { supported: true } },
    },
  };
}

function* asyncList(items: unknown[]): Iterable<unknown> {
  yield* items;
}

afterEach(() => {
  create.mockReset();
  list.mockReset();
});

describe("Anthropic AI client", () => {
  it("asks the resolved model for the structured reading, with Sonnet/Opus's server-side fallback", async () => {
    create.mockResolvedValue(message());

    const result = await createAnthropicAiClient("sk-ant-test").complete(REQUEST);

    expect(result).toEqual({
      status: "ok",
      output: FIXTURE_OUTPUT,
      model: "claude-opus-5-5",
      usage: { inputTokens: 1800, outputTokens: 650 },
    });
    const [params, options] = create.mock.calls[0] ?? [];
    expect(params).toMatchObject({
      model: "claude-opus-5-5",
      system: "system prompt",
      messages: [{ role: "user", content: "user prompt" }],
      output_config: { effort: "high", format: { type: "json_schema" } },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    expect(options).toEqual({ timeout: 90_000 });
  });

  async function sentSchema(input: typeof FIXTURE_INPUT) {
    create.mockResolvedValue(message());
    await createAnthropicAiClient("sk-ant-test").complete({ ...REQUEST, input });
    const params = create.mock.calls[0]?.[0] as {
      output_config: { format: { schema: Record<string, unknown> } };
    };
    return params.output_config.format.schema;
  }

  it("requires every field the current prompt asks for, with no other key allowed", async () => {
    expect(await sentSchema(FIXTURE_INPUT)).toMatchObject({
      required: ["bankChoice", "summary", "reading", "tradeOffs", "counterArgument", "citedKeys"],
      additionalProperties: false,
      properties: { bankChoice: { type: "null" } },
    });
  });

  it("only allows the input's options as the chosen bank and the runner-up", async () => {
    const bank = { type: "string", enum: ["itau", "caixa"] };

    expect(await sentSchema(FIXTURE_CHOICE_INPUT)).toMatchObject({
      properties: {
        bankChoice: {
          type: "object",
          additionalProperties: false,
          required: [
            "bank",
            "verdict",
            "reasons",
            "counterArgument",
            "runnerUp",
            "confirmAtBranch",
            "citedKeys",
          ],
          properties: {
            bank,
            runnerUp: {
              type: "object",
              additionalProperties: false,
              required: ["bank", "wouldWinIf"],
              properties: { bank },
            },
          },
        },
      },
    });
  });

  it("asks for no runner-up when there is a single option", async () => {
    const [only] = FIXTURE_CHOICE_INPUT.bankOptions ?? [];

    expect(
      await sentSchema({ ...FIXTURE_CHOICE_INPUT, bankOptions: only ? [only] : [] }),
    ).toMatchObject({
      properties: { bankChoice: { properties: { runnerUp: { type: "null" } } } },
    });
  });

  it("uses the household's chosen family at medium effort for the standard tier", async () => {
    create.mockResolvedValue(message({ model: "claude-sonnet-5-5" }));

    await createAnthropicAiClient("sk-ant-test").complete({
      ...REQUEST,
      tier: "standard",
      family: "sonnet",
      model: "claude-sonnet-5-5",
    });

    expect(create.mock.calls[0]?.[0]).toMatchObject({
      model: "claude-sonnet-5-5",
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
  });

  it("sends no server-side fallback beta or fallbacks param for Haiku", async () => {
    create.mockResolvedValue(message({ model: "claude-haiku-5-5" }));

    await createAnthropicAiClient("sk-ant-test").complete({
      ...REQUEST,
      family: "haiku",
      model: "claude-haiku-5-5",
    });

    const params = create.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(params.betas).toBeUndefined();
    expect(params.fallbacks).toBeUndefined();
  });

  it("reports a refusal and a truncated answer instead of reading their content", async () => {
    create.mockResolvedValueOnce(message({ stop_reason: "refusal" }));
    create.mockResolvedValueOnce(message({ stop_reason: "max_tokens" }));
    const client = createAnthropicAiClient("sk-ant-test");

    expect(await client.complete(REQUEST)).toMatchObject({ status: "refused" });
    expect(await client.complete(REQUEST)).toMatchObject({ status: "truncated" });
  });

  it("treats model_context_window_exceeded as truncated, same as max_tokens", async () => {
    create.mockResolvedValue(message({ stop_reason: "model_context_window_exceeded" }));

    expect(await createAnthropicAiClient("sk-ant-test").complete(REQUEST)).toMatchObject({
      status: "truncated",
    });
  });

  it("reads the content for stop_sequence, same as end_turn", async () => {
    create.mockResolvedValue(message({ stop_reason: "stop_sequence" }));

    expect(await createAnthropicAiClient("sk-ant-test").complete(REQUEST)).toMatchObject({
      status: "ok",
      output: FIXTURE_OUTPUT,
    });
  });

  it("reports a stop_reason this analyst never asks for (tool_use) as malformed", async () => {
    create.mockResolvedValue(message({ stop_reason: "tool_use" }));

    expect(await createAnthropicAiClient("sk-ant-test").complete(REQUEST)).toMatchObject({
      status: "malformed",
    });
  });

  it.each(["schema_enforcement_failed", "a_stop_reason_added_later"])(
    "never reads the content of an answer that stopped with %s",
    async (stopReason) => {
      create.mockResolvedValue(message({ stop_reason: stopReason }));

      expect(await createAnthropicAiClient("sk-ant-test").complete(REQUEST)).toMatchObject({
        status: "malformed",
      });
    },
  );

  it("reports a null stop_reason as malformed", async () => {
    create.mockResolvedValue(message({ stop_reason: null }));

    expect(await createAnthropicAiClient("sk-ant-test").complete(REQUEST)).toMatchObject({
      status: "malformed",
    });
  });

  it("reports text that is not JSON as malformed", async () => {
    create.mockResolvedValue(message({ content: [{ type: "text", text: "não é JSON" }] }));

    expect(await createAnthropicAiClient("sk-ant-test").complete(REQUEST)).toMatchObject({
      status: "malformed",
      model: "claude-opus-5-5",
    });
  });

  it("maps a timeout and an API error to typed failures", async () => {
    create.mockRejectedValueOnce(new APIConnectionTimeoutError());
    create.mockRejectedValueOnce(new InternalServerError(500, undefined, "boom", new Headers()));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const client = createAnthropicAiClient("sk-ant-test");

    expect(await client.complete(REQUEST)).toEqual({
      status: "timed_out",
      model: null,
      usage: null,
    });
    expect(await client.complete(REQUEST)).toEqual({
      status: "unavailable",
      model: null,
      usage: null,
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("500"));
    warn.mockRestore();
  });

  it("retries once on the pinned id when a freshly resolved id is rejected (400)", async () => {
    create.mockRejectedValueOnce(
      new BadRequestError(400, undefined, "unknown model", new Headers()),
    );
    create.mockResolvedValueOnce(message({ model: "claude-opus-5-5" }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const result = await createAnthropicAiClient("sk-ant-test").complete({
      ...REQUEST,
      model: "claude-opus-5-9",
    });

    expect(result).toMatchObject({ status: "ok" });
    expect(create.mock.calls[0]?.[0]).toMatchObject({ model: "claude-opus-5-9" });
    expect(create.mock.calls[1]?.[0]).toMatchObject({ model: "claude-opus-5-5" });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("claude-opus-5-9"));
    expect(warn.mock.calls[0]?.[0]).not.toContain("sk-ant-test");
    warn.mockRestore();
  });

  it("skips the pinned-id retry when too little of the timeout is left for a fair shot", async () => {
    create.mockRejectedValueOnce(
      new BadRequestError(400, undefined, "unknown model", new Headers()),
    );

    const result = await createAnthropicAiClient("sk-ant-test").complete({
      ...REQUEST,
      model: "claude-opus-5-9",
      timeoutMs: 10_000,
    });

    expect(result).toMatchObject({ status: "unavailable" });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("gives the pinned-id retry whatever is left of the first attempt's timeout, not a fresh one", async () => {
    create.mockRejectedValueOnce(
      new BadRequestError(400, undefined, "unknown model", new Headers()),
    );
    create.mockResolvedValueOnce(message({ model: "claude-opus-5-5" }));
    const now = vi.spyOn(Date, "now").mockReturnValueOnce(0).mockReturnValueOnce(20_000);

    const result = await createAnthropicAiClient("sk-ant-test").complete({
      ...REQUEST,
      model: "claude-opus-5-9",
      timeoutMs: 90_000,
    });

    expect(result).toMatchObject({ status: "ok" });
    expect(create.mock.calls[1]?.[1]).toEqual({ timeout: 70_000 });
    now.mockRestore();
  });

  it("never retries a 400 when the model id was already the pinned one", async () => {
    create.mockRejectedValueOnce(new BadRequestError(400, undefined, "boom", new Headers()));

    const result = await createAnthropicAiClient("sk-ant-test").complete(REQUEST);

    expect(result).toMatchObject({ status: "unavailable" });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("does not retry a refusal or a plain outage on a non-pinned model", async () => {
    create.mockResolvedValueOnce(message({ model: "claude-opus-5-9", stop_reason: "refusal" }));

    const result = await createAnthropicAiClient("sk-ant-test").complete({
      ...REQUEST,
      model: "claude-opus-5-9",
    });

    expect(result).toMatchObject({ status: "refused" });
    expect(create).toHaveBeenCalledTimes(1);
  });
});

const CATEGORY_SCHEMA = {
  type: "object",
  properties: {
    suggestions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          index: { type: "integer" },
          subcategory: { type: ["string", "null"] },
        },
        required: ["index", "subcategory"],
        additionalProperties: false,
      },
    },
  },
  required: ["suggestions"],
  additionalProperties: false,
};

const CATEGORY_REQUEST = {
  family: "haiku" as const,
  model: "claude-haiku-5-5",
  system: "category system prompt",
  user: "category user prompt",
  outputSchema: CATEGORY_SCHEMA,
  timeoutMs: 25_000,
};

function categoryMessage(overrides: Record<string, unknown> = {}) {
  return {
    model: "claude-haiku-5-5",
    stop_reason: "end_turn",
    usage: { input_tokens: 400, output_tokens: 80 },
    content: [
      {
        type: "text",
        text: JSON.stringify({ suggestions: [{ index: 0, subcategory: "shopping.other" }] }),
      },
    ],
    ...overrides,
  };
}

function apiError(status: number, type: string, message: string, errorCode?: string) {
  const details = errorCode === undefined ? {} : { details: { error_code: errorCode } };
  return APIError.generate(
    status,
    { type: "error", error: { type, message, ...details } },
    undefined,
    new Headers(),
  );
}

describe("a key or account Anthropic turns away", () => {
  it.each([
    ["a revoked key", apiError(401, "authentication_error", "invalid x-api-key"), "key_rejected"],
    ["a key with no access", apiError(403, "permission_error", "not allowed"), "key_rejected"],
    ["a billing problem", apiError(402, "billing_error", "payment failed"), "no_credit"],
    [
      "an empty balance",
      apiError(
        400,
        "invalid_request_error",
        "Your credit balance is too low to access the Anthropic API.",
      ),
      "no_credit",
    ],
    [
      "a spend limit the account owner set",
      apiError(400, "invalid_request_error", "You have reached your specified API usage limits."),
      "no_credit",
    ],
    [
      "a workspace spend limit",
      apiError(
        400,
        "invalid_request_error",
        "You have reached your specified workspace API usage limits.",
      ),
      "no_credit",
    ],
    [
      "the monthly spend cap",
      apiError(429, "rate_limit_error", "usage limits", "enforced_spend_limit_reached"),
      "no_credit",
    ],
  ])("names %s, without retrying on the pinned id", async (_, error, status) => {
    create.mockRejectedValue(error);

    const result = await createAnthropicAiClient("sk-ant-test").complete({
      ...REQUEST,
      model: "claude-opus-5-9",
    });

    expect(result).toEqual({ status, model: null, usage: null });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("keeps an ordinary rate limit as unavailable", async () => {
    create.mockRejectedValue(apiError(429, "rate_limit_error", "slow down"));

    const result = await createAnthropicAiClient("sk-ant-test").complete(REQUEST);

    expect(result.status).toBe("unavailable");
  });
});

describe("suggestCategories", () => {
  it("asks at low effort with the given schema and no server-side fallback for Haiku", async () => {
    create.mockResolvedValue(categoryMessage());

    const result = await createAnthropicAiClient("sk-ant-test").suggestCategories(CATEGORY_REQUEST);

    expect(result).toEqual({
      status: "ok",
      output: { suggestions: [{ index: 0, subcategory: "shopping.other" }] },
      model: "claude-haiku-5-5",
      usage: { inputTokens: 400, outputTokens: 80 },
    });
    const params = create.mock.calls[0]?.[0];
    expect(params).toStrictEqual({
      model: "claude-haiku-5-5",
      max_tokens: 8_000,
      system: "category system prompt",
      messages: [{ role: "user", content: "category user prompt" }],
      output_config: { effort: "low", format: { type: "json_schema", schema: CATEGORY_SCHEMA } },
    });
  });

  it("sends the server-side fallback beta for Sonnet and Opus, and nothing else beyond Haiku's shape", async () => {
    create.mockResolvedValue(categoryMessage({ model: "claude-sonnet-5-5" }));

    await createAnthropicAiClient("sk-ant-test").suggestCategories({
      ...CATEGORY_REQUEST,
      family: "sonnet",
      model: "claude-sonnet-5-5",
    });

    expect(create.mock.calls[0]?.[0]).toStrictEqual({
      model: "claude-sonnet-5-5",
      max_tokens: 8_000,
      system: "category system prompt",
      messages: [{ role: "user", content: "category user prompt" }],
      output_config: { effort: "low", format: { type: "json_schema", schema: CATEGORY_SCHEMA } },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
  });

  it("retries once on the pinned id when a freshly resolved id is rejected (404)", async () => {
    const { NotFoundError } = await import("@anthropic-ai/sdk");
    create.mockRejectedValueOnce(new NotFoundError(404, undefined, "unknown model", new Headers()));
    create.mockResolvedValueOnce(categoryMessage());

    const result = await createAnthropicAiClient("sk-ant-test").suggestCategories({
      ...CATEGORY_REQUEST,
      model: "claude-haiku-5-9",
    });

    expect(result).toMatchObject({ status: "ok" });
    expect(create.mock.calls[0]?.[0]).toMatchObject({ model: "claude-haiku-5-9" });
    expect(create.mock.calls[1]?.[0]).toMatchObject({ model: "claude-haiku-5-5" });
  });

  it("leaves complete's own shape and behaviour untouched", async () => {
    create.mockResolvedValue(message());

    const result = await createAnthropicAiClient("sk-ant-test").complete(REQUEST);

    expect(result).toMatchObject({ status: "ok", output: FIXTURE_OUTPUT });
  });
});

describe("resolveModel", () => {
  it("lists every page of models and resolves the newest qualifying id", async () => {
    list.mockReturnValue(
      asyncList([
        modelInfo("claude-sonnet-5-5", "2026-06-01T00:00:00Z"),
        modelInfo("claude-sonnet-5-6", "2026-09-01T00:00:00Z"),
      ]),
    );

    const resolved = await createAnthropicAiClient("sk-ant-test").resolveModel(
      "sonnet",
      "standard",
    );

    expect(resolved).toBe("claude-sonnet-5-6");
  });

  it("falls back to the pinned id when the listing call fails", async () => {
    list.mockImplementation(() => {
      throw new Error("network down");
    });

    const resolved = await createAnthropicAiClient("sk-ant-test").resolveModel("haiku", "deep");

    expect(resolved).toBe("claude-haiku-5-5");
  });

  it("falls back to the pinned id when nothing qualifies", async () => {
    list.mockReturnValue(asyncList([modelInfo("claude-sonnet-4-1", "2026-01-01T00:00:00Z")]));

    const resolved = await createAnthropicAiClient("sk-ant-test").resolveModel("opus", "standard");

    expect(resolved).toBe("claude-opus-5-5");
  });

  it("gives the listing call a short timeout of its own, not the reading's whole budget", async () => {
    list.mockReturnValue(asyncList([modelInfo("claude-sonnet-5-5", "2026-06-01T00:00:00Z")]));

    await createAnthropicAiClient("sk-ant-test").resolveModel("sonnet", "standard");

    expect(list.mock.calls[0]?.[1]).toMatchObject({ timeout: 5_000 });
  });

  it("falls back to the pinned id when the listing call times out", async () => {
    list.mockImplementation(() => {
      throw new APIConnectionTimeoutError();
    });

    const resolved = await createAnthropicAiClient("sk-ant-test").resolveModel("haiku", "standard");

    expect(resolved).toBe("claude-haiku-5-5");
  });
});
