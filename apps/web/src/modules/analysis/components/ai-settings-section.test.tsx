// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../actions", () => ({
  saveAiSettingsAction: vi.fn(),
  removeAiKeyAction: vi.fn(),
}));

import type { ActionState } from "@/lib/action-state";

import { removeAiKeyAction, saveAiSettingsAction } from "../actions";
import type { AiSettingsSectionProps } from "../page-props";
import { t } from "../strings";
import { AiSettingsSection } from "./ai-settings-section";

function props(
  overrides: Partial<Extract<AiSettingsSectionProps, { status: "available" }>> = {},
): AiSettingsSectionProps {
  return {
    status: "available",
    householdId: "h-1",
    canManage: true,
    hasKey: false,
    apiKeyLast4: null,
    monthlyFamily: "opus",
    onDemandFamily: "sonnet",
    categorySuggestionFamily: "haiku",
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.mocked(saveAiSettingsAction).mockReset();
  vi.mocked(removeAiKeyAction).mockReset();
});

describe("AiSettingsSection", () => {
  it("shows a member the current state with no way to change it", () => {
    render(
      <AiSettingsSection
        {...props({
          canManage: false,
          hasKey: true,
          apiKeyLast4: "abcd",
          monthlyFamily: "haiku",
          categorySuggestionFamily: "opus",
        })}
      />,
    );

    expect(screen.getByText("Chave atual: •••• abcd")).toBeDefined();
    expect(screen.getByText("Haiku")).toBeDefined();
    expect(screen.getByText("Sonnet")).toBeDefined();
    expect(screen.getByText("Opus")).toBeDefined();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull();
  });

  it("tells a member with no key registered that there is none", () => {
    render(<AiSettingsSection {...props({ canManage: false })} />);

    expect(screen.getByText("Nenhuma chave registrada")).toBeDefined();
  });

  it("gives an owner or admin a form to change the key and the families", () => {
    render(<AiSettingsSection {...props()} />);

    expect(screen.getByLabelText("Chave da Anthropic")).toBeDefined();
    expect(screen.getAllByRole("combobox")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDefined();
  });

  it("confirms a successful save, not just the absence of an error", async () => {
    vi.mocked(saveAiSettingsAction).mockResolvedValue({
      status: "success",
      message: t.aiSettings.outcomes.saved,
    });

    render(<AiSettingsSection {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    expect((await screen.findByRole("status")).textContent).toBe(t.aiSettings.outcomes.saved);
    expect(vi.mocked(saveAiSettingsAction).mock.calls[0]?.[1].get("householdId")).toBe("h-1");
  });

  it("removes the key of the household the screen was rendered for", async () => {
    vi.mocked(removeAiKeyAction).mockResolvedValue({ status: "success", message: "ok" });
    render(<AiSettingsSection {...props({ hasKey: true, apiKeyLast4: "9xyz" })} />);

    fireEvent.click(screen.getByRole("button", { name: t.aiSettings.removeAction }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: t.aiSettings.removeDialog.confirm }),
    );

    await waitFor(() => {
      expect(removeAiKeyAction).toHaveBeenCalledWith("h-1");
    });
  });

  it("offers to remove the key only once one is registered", () => {
    const { rerender } = render(<AiSettingsSection {...props({ hasKey: false })} />);
    expect(screen.queryByRole("button", { name: "Remover chave" })).toBeNull();

    rerender(<AiSettingsSection {...props({ hasKey: true, apiKeyLast4: "9xyz" })} />);
    expect(screen.getByRole("button", { name: "Remover chave" })).toBeDefined();
    expect(screen.getByText("Chave atual: •••• 9xyz")).toBeDefined();
  });

  it("shows a read-only notice instead of a form when the deploy has no analyst at all", () => {
    render(
      <AiSettingsSection
        status="unavailable"
        canManage={true}
        monthlyFamily="opus"
        onDemandFamily="sonnet"
        categorySuggestionFamily="haiku"
      />,
    );

    expect(screen.getByText(t.aiSettings.providerUnavailable)).toBeDefined();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull();
  });
});

describe("AiSettingsSection disclosure", () => {
  it.each([
    ["a manager", props()],
    ["a member", props({ canManage: false })],
  ])("tells %s what a reading sends and links to the privacy policy", (_, shown) => {
    render(<AiSettingsSection {...shown} />);

    expect(
      screen.getByText(/os números calculados e os critérios da casa, nunca transações/),
    ).toBeDefined();
    expect(
      screen.getByText(/sugestões de categoria enviam a descrição, o valor.*só quando alguém pede/),
    ).toBeDefined();
    expect(
      screen.getByRole("link", { name: "Ler a política de privacidade" }).getAttribute("href"),
    ).toBe("/privacidade");
  });
});

describe("AiSettingsSection remove key dialog after a failure", () => {
  async function open() {
    fireEvent.click(screen.getByRole("button", { name: t.aiSettings.removeAction }));
    return screen.findByRole("dialog");
  }

  it("reopens without the previous error", async () => {
    vi.mocked(removeAiKeyAction).mockResolvedValue({ status: "error", message: "Não deu." });
    render(<AiSettingsSection {...props({ hasKey: true, apiKeyLast4: "9xyz" })} />);
    fireEvent.click(
      within(await open()).getByRole("button", { name: t.aiSettings.removeDialog.confirm }),
    );
    await screen.findByText("Não deu.");

    const cancel = screen.getByRole<HTMLButtonElement>("button", {
      name: t.aiSettings.removeDialog.cancel,
    });
    await waitFor(() => {
      expect(cancel.disabled).toBe(false);
    });
    fireEvent.click(cancel);
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await open();

    expect(screen.queryByText("Não deu.")).toBeNull();
  });

  it("stays open while the action runs, and shows its error", async () => {
    let finish: (state: ActionState) => void = () => undefined;
    vi.mocked(removeAiKeyAction).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<AiSettingsSection {...props({ hasKey: true, apiKeyLast4: "9xyz" })} />);
    fireEvent.click(
      within(await open()).getByRole("button", { name: t.aiSettings.removeDialog.confirm }),
    );
    const cancel = screen.getByRole<HTMLButtonElement>("button", {
      name: t.aiSettings.removeDialog.cancel,
    });
    await waitFor(() => {
      expect(cancel.disabled).toBe(true);
    });

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).not.toBeNull();

    await act(() => {
      finish({ status: "error", message: "Não deu." });
      return Promise.resolve();
    });
    expect(screen.getByText("Não deu.")).not.toBeNull();
  });
});

describe("AiSettingsSection form", () => {
  // A form with no action in server HTML is a native GET before hydration,
  // which would put the key in the URL.
  it("never reaches the server HTML without an action", () => {
    const markup = renderToString(<AiSettingsSection {...props()} />);
    const form = /<form[^>]*>/.exec(markup)?.[0];

    expect(form).toContain("action=");
  });

  it("sends one save per submit", async () => {
    vi.mocked(saveAiSettingsAction).mockResolvedValue({ status: "error", message: "Não deu." });
    render(<AiSettingsSection {...props()} />);
    typeKey();

    fireEvent.click(screen.getByRole("button", { name: t.aiSettings.save }));
    await screen.findByText("Não deu.");

    expect(saveAiSettingsAction).toHaveBeenCalledTimes(1);
  });

  function typeKey() {
    const key = screen.getByLabelText<HTMLInputElement>(t.aiSettings.keyLabel);
    fireEvent.change(key, { target: { value: "sk-ant-typed" } });
    return key;
  }

  it("keeps the typed key after an error, and sends every field again", async () => {
    vi.mocked(saveAiSettingsAction).mockResolvedValue({ status: "error", message: "Não deu." });
    render(<AiSettingsSection {...props()} />);
    const key = typeKey();

    fireEvent.click(screen.getByRole("button", { name: t.aiSettings.save }));
    await screen.findByText("Não deu.");

    expect(key.value).toBe("sk-ant-typed");
    expect(Object.fromEntries(vi.mocked(saveAiSettingsAction).mock.calls[0]?.[1] ?? [])).toEqual({
      householdId: "h-1",
      apiKey: "sk-ant-typed",
      monthlyFamily: "opus",
      onDemandFamily: "sonnet",
      categorySuggestionFamily: "haiku",
    });
  });

  it("empties the key field after a successful save", async () => {
    vi.mocked(saveAiSettingsAction).mockResolvedValue({
      status: "success",
      message: t.aiSettings.outcomes.saved,
    });
    render(<AiSettingsSection {...props()} />);
    const key = typeKey();

    fireEvent.click(screen.getByRole("button", { name: t.aiSettings.save }));
    await screen.findByRole("status");

    expect(key.value).toBe("");
  });
});
