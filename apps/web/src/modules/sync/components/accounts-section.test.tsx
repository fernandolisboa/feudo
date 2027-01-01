// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./accounts-table", () => ({ AccountsTable: () => <p>tabela de contas</p> }));
vi.mock("./connections-panel", () => ({ ConnectionsPanel: () => <p>suas conexões</p> }));
vi.mock("./manual-sync-control", () => ({ ManualSyncControl: () => <p>sincronizar</p> }));
vi.mock("./sync-notices", () => ({ SyncNotices: () => null }));

import type { AccountsSectionProps } from "../page-props";
import { t } from "../strings";
import { AccountsSection } from "./accounts-section";

type Account = AccountsSectionProps["domesticAccounts"][number];

const account = (id: string) => ({ id, lastSyncError: null }) as Account;

function renderSection(overrides: Partial<AccountsSectionProps> = {}) {
  return render(
    <AccountsSection
      householdId="house-a"
      domesticAccounts={[]}
      members={[]}
      foreignAccounts={[]}
      connections={[]}
      ownedAccounts={[]}
      ownHouseholds={[]}
      hasCredentials={false}
      credentialsSavedAt={null}
      viewerUserId="user-1"
      timeZone="America/Sao_Paulo"
      now={new Date("2026-10-04T12:00:00Z")}
      analysisStart={null}
      manualSyncQuota={{ remaining: 3, limit: 3, used: 0 }}
      repeatedPairs={[]}
      separateAnswers={[]}
      {...overrides}
    />,
  );
}

afterEach(() => {
  cleanup();
});

describe("AccountsSection", () => {
  it.each([
    [0, "A casa ainda não tem contas."],
    [1, "A casa tem 1 conta."],
    [3, "A casa tem 3 contas."],
  ])("headlines %i accounts", (count, headline) => {
    renderSection({
      domesticAccounts: Array.from({ length: count }, (_, index) => account(String(index))),
    });

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(headline);
  });

  it("lists the pairs answered as different accounts", () => {
    const account = (accountId: string) => ({
      accountId,
      accountName: "CDB",
      institutionName: "Itaú",
      personName: "Ana",
      isOwn: true,
      type: "investment" as const,
      balanceCentavos: 0,
      currency: "BRL",
      dueDate: null,
    });
    renderSection({ separateAnswers: [{ older: account("a"), newer: account("b") }] });

    expect(screen.getByRole("heading", { name: t.repeated.answeredTitle })).not.toBeNull();
    expect(screen.getByRole("button", { name: /^Perguntar de novo: CDB/ })).not.toBeNull();
  });

  it("counts accounts in other currencies too, without calling the household empty", () => {
    renderSection({ foreignAccounts: [account("usd")] });

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("A casa tem 1 conta.");
    expect(screen.queryByText(t.accounts.empty)).toBeNull();
  });

  it("names Contas once, above the headline, and offers to connect while there are no credentials", () => {
    renderSection();

    expect(screen.getByText(t.accounts.overline)).not.toBeNull();
    expect(screen.queryByRole("heading", { name: t.accounts.overline })).toBeNull();
    expect(screen.getByRole("link", { name: t.accounts.connectAction }).getAttribute("href")).toBe(
      "/conectar-banco",
    );
    expect(screen.getByText(t.accounts.empty)).not.toBeNull();
  });
});
