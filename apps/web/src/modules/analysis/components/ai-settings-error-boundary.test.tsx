// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { t } from "../strings";
import { AiSettingsErrorBoundary } from "./ai-settings-error-boundary";

function Explodes(): never {
  throw new Error("boom");
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("AiSettingsErrorBoundary", () => {
  it("renders its children when nothing throws", () => {
    render(
      <AiSettingsErrorBoundary>
        <p>Chave e modelos do analista</p>
      </AiSettingsErrorBoundary>,
    );

    expect(screen.getByText("Chave e modelos do analista")).not.toBeNull();
  });

  it("says the settings did not load and offers to try again", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <AiSettingsErrorBoundary>
        <Explodes />
      </AiSettingsErrorBoundary>,
    );

    expect(screen.getByText(t.aiSettings.loadError.message)).not.toBeNull();
    expect(screen.getByRole("button", { name: t.aiSettings.loadError.retry })).not.toBeNull();
  });
});
