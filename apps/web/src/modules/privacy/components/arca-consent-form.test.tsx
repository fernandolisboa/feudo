// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const decideMock = vi.hoisted(() => vi.fn());

vi.mock("../actions", () => ({ decideAppConnectionAction: decideMock }));

import { t } from "../strings";
import { ArcaConsentForm } from "./arca-consent-form";

const props = {
  appName: "Arca",
  oauthQuery: "signed",
  scopes: [
    { id: "arca.balances", label: "Saldos de conta e poupança" },
    { id: "arca.names", label: "Nomes dos bancos e das contas" },
  ],
  householdId: "h-1",
  householdName: "Casa",
  viewerId: "user-1",
  accountName: "Bia",
  accountEmail: "bia@example.com",
  severalHouseholds: false,
};

beforeEach(() => {
  decideMock.mockReset().mockResolvedValue({ status: "error", message: "recusado" });
});

afterEach(cleanup);

describe("ArcaConsentForm", () => {
  it("starts with nothing ticked and offers only what was asked", () => {
    render(<ArcaConsentForm {...props} />);

    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(2);
    expect(boxes.map((box) => box.getAttribute("aria-checked"))).toEqual(["false", "false"]);
  });

  it("posts the household shown and the ticked scopes, and shows the error", async () => {
    render(<ArcaConsentForm {...props} />);

    fireEvent.click(screen.getByRole("checkbox", { name: "Saldos de conta e poupança" }));
    await act(() => {
      fireEvent.click(screen.getByRole("button", { name: t.arcaConsent.authorize }));
      return Promise.resolve();
    });

    expect(decideMock).toHaveBeenCalledWith({
      oauthQuery: "signed",
      householdId: "h-1",
      viewerId: "user-1",
      accept: true,
      scopes: ["arca.balances"],
    });
    expect(screen.getByRole("alert").textContent).toBe("recusado");
  });

  it("drops the no-data error once a data box is ticked, not for names alone", async () => {
    decideMock.mockResolvedValue({ status: "error", message: t.arcaConsent.noData });
    render(<ArcaConsentForm {...props} />);

    await act(() => {
      fireEvent.click(screen.getByRole("button", { name: t.arcaConsent.authorize }));
      return Promise.resolve();
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Nomes dos bancos e das contas" }));
    expect(screen.getByRole("alert").textContent).toBe(t.arcaConsent.noData);

    fireEvent.click(screen.getByRole("checkbox", { name: "Saldos de conta e poupança" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("refuses with nothing ticked", async () => {
    render(<ArcaConsentForm {...props} />);

    await act(() => {
      fireEvent.click(screen.getByRole("button", { name: t.arcaConsent.refuse }));
      return Promise.resolve();
    });

    expect(decideMock).toHaveBeenCalledWith(expect.objectContaining({ accept: false, scopes: [] }));
  });

  it("says whose account is signed in, next to the control that changes it", () => {
    const { container } = render(
      <ArcaConsentForm {...props} switchAccount={<button type="button">Outra conta</button>} />,
    );

    expect(container.textContent).toContain("Conta: Bia (bia@example.com)");
    expect(screen.getByRole("button", { name: "Outra conta" })).toBeTruthy();
  });

  it("explains how to pick another household only to someone with several", () => {
    const { container, rerender } = render(<ArcaConsentForm {...props} />);
    expect(container.textContent).not.toContain("troque de casa");

    rerender(<ArcaConsentForm {...props} severalHouseholds />);
    expect(container.textContent).toContain("troque de casa");
  });
});
