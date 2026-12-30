// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { t } from "../strings";

const connectMock = vi.hoisted(() => vi.fn());

const acceptMock = vi.hoisted(() =>
  vi.fn(() => Promise.resolve({ status: "accepted", consentId: "consent-1" })),
);

vi.mock("../actions", () => ({
  acceptConsentAction: acceptMock,
  connectProviderAction: connectMock,
}));

import { CONSENT_SCOPE_VERSION, currentConsentScopeText } from "../consent-text";
import { ConnectBankWizard } from "./connect-bank-wizard";

const scrollMock = vi.fn();

beforeEach(() => {
  window.scrollTo = scrollMock;
});

afterEach(() => {
  cleanup();
  scrollMock.mockReset();
  connectMock.mockReset();
  acceptMock.mockClear();
});

const TYPED = [
  [t.form.clientIdLabel, "clientId", "fictional-client-id"],
  [t.form.clientSecretLabel, "clientSecret", "fictional-client-secret"],
  [t.form.itemIdLabel, "providerItemId", "11111111-2222-4333-8444-555555555555"],
  [t.form.institutionNameLabel, "institutionName", "Banco Exemplo"],
] as const;

async function acceptConsent() {
  await act(() => {
    fireEvent.submit(document.querySelector("form") as HTMLFormElement);
    return Promise.resolve();
  });
  await screen.findByRole("button", { name: t.guide.continue });
}

function openForm() {
  fireEvent.click(screen.getByRole("button", { name: t.guide.continue }));
}

function typeCredentials() {
  for (const [label, , value] of TYPED) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
}

function expectCredentials() {
  for (const [label, , value] of TYPED) {
    expect(screen.getByLabelText<HTMLInputElement>(label).value).toBe(value);
  }
}

function expectStandardHeader(step: number, title: string) {
  const headings = screen.getAllByRole("heading", { level: 1 });
  expect(headings.map((heading) => heading.textContent)).toEqual([title]);
  expect(headings[0]?.className).toBe("page-header-title");
  expect(screen.getByText(`Finanças · Passo ${String(step)} de 3`).className).toBe(
    "page-header-overline",
  );
}

describe("ConnectBankWizard", () => {
  it("links the credentials step to the guide it is given, in a new tab", async () => {
    const { container } = render(
      <ConnectBankWizard
        viewerId="user-1"
        householdId="house-a"
        guideHref="/como-usar#meu-pluggy"
      />,
    );

    await act(() => {
      fireEvent.submit(container.querySelector("form") as HTMLFormElement);
      return Promise.resolve();
    });
    fireEvent.click(await screen.findByRole("button", { name: t.guide.continue }));

    const link = await screen.findByRole("link", { name: t.form.guideLink });
    expect(link.getAttribute("href")).toBe("/como-usar#meu-pluggy");
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("heads each step with the standard page header", async () => {
    render(<ConnectBankWizard viewerId="user-1" householdId="house-a" guideHref="/como-usar" />);
    expectStandardHeader(1, t.consent.title);

    await acceptConsent();
    expectStandardHeader(2, t.guide.title);

    openForm();
    expectStandardHeader(3, t.form.title);
  });

  it("shows the consent in topics, each under its own heading", () => {
    render(<ConnectBankWizard viewerId="user-1" householdId="house-a" guideHref="/como-usar" />);

    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "O que o Feudo lê",
      "Suas credenciais",
      "Quem vê na casa",
      "O que vai para a IA",
      "Como parar",
    ]);
    const items = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(items).toHaveLength(9);
    expect(items.slice(0, -1).every((item) => item.endsWith(";"))).toBe(true);
    expect(items.at(-1)?.endsWith(".")).toBe(true);
    expect(screen.getByText(/nunca transações:$/)).toBeDefined();
    expect(
      screen.getByText(/^Só quando alguém da casa.*usam a chave da Anthropic da própria casa\.$/),
    ).toBeDefined();
    expect(CONSENT_SCOPE_VERSION).toBe("2026-12-29");
    expect(screen.getByText("Versão do texto de consentimento: 29/12/2026")).toBeDefined();
  });

  it("stores as consent text exactly what the screen shows, headings included", () => {
    const { container } = render(
      <ConnectBankWizard viewerId="user-1" householdId="house-a" guideHref="/como-usar" />,
    );

    const shown = [...container.querySelectorAll("h2, h2 ~ p, h2 ~ ul > li")]
      .map((element) => element.textContent)
      .join(" ");

    expect(currentConsentScopeText().replace(/\s+/g, " ")).toBe(shown.replace(/\s+/g, " "));
    expect(shown).toContain("Como parar");
  });

  it("sends the ticked consent again after an error", async () => {
    acceptMock.mockResolvedValueOnce({
      status: "error",
      consentId: "",
      message: "Não deu.",
    } as never);
    render(<ConnectBankWizard viewerId="user-1" householdId="house-a" guideHref="/como-usar" />);
    const checkbox = screen.getByRole("checkbox");
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole("button", { name: t.consent.continue }));
    await screen.findByRole("alert");
    expect(checkbox.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: t.consent.continue }));

    await screen.findByRole("button", { name: t.guide.continue });
    expect(acceptMock).toHaveBeenCalledTimes(2);
    const calls = acceptMock.mock.calls as unknown as [unknown, FormData][];
    expect(calls[1]?.[1].get("accepted")).toBe("on");
  });

  it("moves focus and the scroll to each new step, not on first render", async () => {
    render(<ConnectBankWizard viewerId="user-1" householdId="house-a" guideHref="/como-usar" />);
    expect(document.activeElement).toBe(document.body);
    expect(scrollMock).not.toHaveBeenCalled();

    function expectOnStep(title: string) {
      const step = document.activeElement as HTMLElement;
      expect(step.getAttribute("tabindex")).toBe("-1");
      expect(step.className).toContain("outline-none");
      expect(step.querySelector("h1")?.textContent).toBe(title);
      expect(scrollMock).toHaveBeenLastCalledWith(0, 0);
    }

    await acceptConsent();
    expectOnStep(t.guide.title);
    openForm();
    expectOnStep(t.form.title);
    fireEvent.click(screen.getByRole("button", { name: t.form.back }));
    expectOnStep(t.guide.title);
    fireEvent.click(screen.getByRole("button", { name: t.guide.back }));
    expectOnStep(t.consent.title);
  });

  it("keeps what was typed after an error", async () => {
    connectMock.mockResolvedValue({ status: "error", message: "Não deu." });
    render(<ConnectBankWizard viewerId="user-1" householdId="house-a" guideHref="/como-usar" />);
    await acceptConsent();
    openForm();
    typeCredentials();

    fireEvent.click(screen.getByRole("button", { name: t.form.submit }));
    await screen.findByRole("alert");
    expectCredentials();

    fireEvent.click(screen.getByRole("button", { name: t.form.submit }));
    await waitFor(() => {
      expect(connectMock).toHaveBeenCalledTimes(2);
    });
    const sent = connectMock.mock.calls[1]?.[1] as FormData;
    for (const [, name, value] of TYPED) {
      expect(sent.get(name)).toBe(value);
    }
  });

  it("keeps the four fields when the request itself fails", async () => {
    connectMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<ConnectBankWizard viewerId="user-1" householdId="house-a" guideHref="/como-usar" />);
    await acceptConsent();
    openForm();
    typeCredentials();

    fireEvent.click(screen.getByRole("button", { name: t.form.submit }));

    expect((await screen.findByRole("alert")).textContent).toBe(t.errors.requestFailed);
    expectCredentials();
  });

  it("keeps what was typed across Back to the guide and to the consent", async () => {
    render(<ConnectBankWizard viewerId="user-1" householdId="house-a" guideHref="/como-usar" />);
    await acceptConsent();
    openForm();
    typeCredentials();

    fireEvent.click(screen.getByRole("button", { name: t.form.back }));
    openForm();
    expectCredentials();

    fireEvent.click(screen.getByRole("button", { name: t.form.back }));
    fireEvent.click(screen.getByRole("button", { name: t.guide.back }));
    await acceptConsent();
    openForm();
    expectCredentials();
  });
});

describe("ConnectBankWizard household", () => {
  const sentHousehold = (mock: typeof connectMock) =>
    (mock.mock.calls[0] as unknown as [unknown, FormData])[1].get("householdId");

  it("sends the household on screen with the consent and with the credentials", async () => {
    connectMock.mockResolvedValue({ status: "error", message: "Não deu." });
    render(<ConnectBankWizard viewerId="user-1" householdId="house-a" guideHref="/como-usar" />);

    await acceptConsent();
    openForm();
    typeCredentials();
    await act(() => {
      fireEvent.submit(document.querySelector("form") as HTMLFormElement);
      return Promise.resolve();
    });

    expect(sentHousehold(acceptMock as unknown as typeof connectMock)).toBe("house-a");
    expect(sentHousehold(connectMock)).toBe("house-a");
    for (const mock of [acceptMock as unknown as typeof connectMock, connectMock]) {
      expect((mock.mock.calls[0] as unknown as [unknown, FormData])[1].get("viewerId")).toBe(
        "user-1",
      );
    }
  });
});

describe("ConnectBankWizard Item ID error", () => {
  it("ties the message and the help to the field and moves focus there", async () => {
    connectMock.mockResolvedValue({
      status: "error",
      message: "Não deu.",
      field: "providerItemId",
    });
    render(<ConnectBankWizard viewerId="user-1" householdId="house-a" guideHref="/como-usar" />);
    await acceptConsent();
    openForm();
    typeCredentials();

    fireEvent.click(screen.getByRole("button", { name: t.form.submit }));
    const alert = await screen.findByRole("alert");

    const input = screen.getByLabelText<HTMLInputElement>(t.form.itemIdLabel);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe(`${alert.id} providerItemId-help`);
    expect(document.getElementById("providerItemId-help")?.textContent).toBe(t.form.itemIdHelp);
    await waitFor(() => {
      expect(document.activeElement).toBe(input);
    });
  });
});

describe("ConnectBankWizard saved credentials", () => {
  it("shows a focused status with the way to the accounts", async () => {
    connectMock.mockResolvedValue({ status: "success", message: "Credenciais salvas." });
    render(<ConnectBankWizard viewerId="user-1" householdId="house-a" guideHref="/como-usar" />);
    await acceptConsent();
    openForm();
    typeCredentials();

    fireEvent.click(screen.getByRole("button", { name: t.form.submit }));

    const status = await screen.findByRole("status");
    expect(status.textContent).toBe("Credenciais salvas.");
    await waitFor(() => {
      expect(document.activeElement).toBe(status);
    });
    expect(screen.getByRole("link", { name: t.form.accountsLink }).getAttribute("href")).toBe(
      "/financas/contas",
    );
  });
});

describe("ConnectBankWizard repeated accounts", () => {
  const ITEM_ID = "11111111-2222-4333-8444-555555555555";
  const leaveOut = () =>
    screen.queryByRole("checkbox", { name: t.connections.confirmations.leaveOut });
  const itemId = () => screen.getByLabelText<HTMLInputElement>(t.form.itemIdLabel);
  const submit = () => {
    fireEvent.click(screen.getByRole("button", { name: t.form.submit }));
  };

  it("sends the confirmation once ticked, and asks again for another Item ID", async () => {
    connectMock.mockResolvedValue({
      status: "error",
      message: "Já estão no Feudo.",
      field: "providerItemId",
      confirmable: { itemId: ITEM_ID, confirmation: "leaveOut" },
    });
    render(<ConnectBankWizard viewerId="user-1" householdId="house-a" guideHref="/como-usar" />);
    await acceptConsent();
    openForm();
    typeCredentials();
    fireEvent.change(itemId(), { target: { value: ` ${ITEM_ID.toUpperCase()} ` } });
    expect(leaveOut()).toBeNull();
    submit();

    fireEvent.click(
      await screen.findByRole("checkbox", { name: t.connections.confirmations.leaveOut }),
    );
    submit();

    await waitFor(() => {
      expect(connectMock).toHaveBeenCalledTimes(2);
    });
    const sent = connectMock.mock.calls.map((call) => (call[1] as FormData).get("confirmation"));
    expect(sent).toEqual([null, "leaveOut"]);

    fireEvent.change(itemId(), { target: { value: `${ITEM_ID.slice(0, -1)}6` } });
    expect(leaveOut()).toBeNull();
    fireEvent.change(itemId(), { target: { value: ITEM_ID } });
    expect(leaveOut()?.getAttribute("aria-checked")).toBe("false");
  });
});
