import { describe, expect, it } from "vitest";

import { transactionsRouteFixture } from "./test/transactions-route";
import { needsUncategorizedList, uncategorizedAction } from "./uncategorized-action";

describe("needsUncategorizedList", () => {
  const scope = { scopeStart: "2026-10-01", currentMonth: "2026-10" as const };

  it("is false for household-currency rows inside the categorization window", () => {
    expect(needsUncategorizedList({ ...scope, currencies: ["BRL"] })).toBe(false);
  });

  it("is true before the window, or with a currency Categorizar never lists", () => {
    expect(
      needsUncategorizedList({ ...scope, scopeStart: "2026-03-01", currencies: ["BRL"] }),
    ).toBe(true);
    expect(needsUncategorizedList({ ...scope, currencies: ["BRL", "USD"] })).toBe(true);
  });
});

describe("uncategorizedAction", () => {
  it("leads to guided categorization", () => {
    expect(uncategorizedAction(false, transactionsRouteFixture())).toEqual({
      href: "/transacoes/categorizar",
      label: "Categorizar uma a uma",
    });
  });

  it("leads to the scope's uncategorized list, keeping only the account", () => {
    const route = transactionsRouteFixture({ accountId: "acc-1", kind: "income", search: "x" });

    expect(uncategorizedAction(true, route)).toEqual({
      href: "/transacoes?mes=2026-09&conta=acc-1&categoria=sem",
      label: "Ver sem categoria",
    });
  });
});
