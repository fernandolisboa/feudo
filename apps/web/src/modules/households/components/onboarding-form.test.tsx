// @vitest-environment jsdom
import { cleanup, configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const createHouseholdActionMock = vi.hoisted(() => vi.fn());

vi.mock("../actions", () => ({ createHouseholdAction: createHouseholdActionMock }));

import { OnboardingForm } from "./onboarding-form";

afterEach(() => {
  cleanup();
  createHouseholdActionMock.mockReset();
  Reflect.deleteProperty(window.navigator, "onLine");
});

// Base UI's select commits an option on the full pointer sequence, not on a bare click.
async function choose(trigger: HTMLElement, name: string) {
  fireEvent.click(trigger);
  const option = await screen.findByRole("option", { name });
  fireEvent.pointerDown(option, { pointerType: "mouse" });
  fireEvent.mouseDown(option);
  fireEvent.pointerUp(option, { pointerType: "mouse" });
  fireEvent.mouseUp(option);
  fireEvent.click(option);
}

// The time zone list holds hundreds of options, slow to render on a busy machine.
configure({ asyncUtilTimeout: 5000 });

describe("OnboardingForm", () => {
  it("offline, with no app shell around it, says nothing was sent and never calls the server", async () => {
    Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
    render(<OnboardingForm />);

    fireEvent.change(screen.getByLabelText("Nome da casa"), { target: { value: "Casa Lisboa" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar casa" }));

    expect(
      await screen.findByText(
        "Você está sem conexão: nada foi enviado. Tente de novo quando a internet voltar.",
      ),
    ).toBeTruthy();
    expect(createHouseholdActionMock).not.toHaveBeenCalled();
  });

  it("keeps the name, time zone and reserve months after an error, and sends them again", async () => {
    createHouseholdActionMock.mockResolvedValue({ status: "error", message: "Não deu." });
    render(<OnboardingForm />);
    fireEvent.change(screen.getByLabelText("Nome da casa"), { target: { value: "Casa Lisboa" } });
    const [timeZone, months] = screen.getAllByRole("combobox");
    await choose(timeZone as HTMLElement, "Europe/Lisbon");
    await choose(months as HTMLElement, "9");
    fireEvent.click(screen.getByRole("button", { name: "Criar casa" }));
    await screen.findByText("Não deu.");

    expect(screen.getByLabelText<HTMLInputElement>("Nome da casa").value).toBe("Casa Lisboa");
    expect(timeZone?.textContent).toContain("Europe/Lisbon");
    expect(months?.textContent).toContain("9");
    fireEvent.click(screen.getByRole("button", { name: "Criar casa" }));
    await waitFor(() => {
      expect(createHouseholdActionMock).toHaveBeenCalledTimes(2);
    });
    expect(Object.fromEntries(createHouseholdActionMock.mock.calls[1]?.[1] as FormData)).toEqual({
      name: "Casa Lisboa",
      timeZone: "Europe/Lisbon",
      reserveMultiple: "9",
    });
  }, 20_000);
});
