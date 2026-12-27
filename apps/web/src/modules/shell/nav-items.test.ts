import { describe, expect, it } from "vitest";

import { isNavItemActive, NAV_ITEMS } from "./nav-items";

const activeAt = (pathname: string) =>
  NAV_ITEMS.filter((item) => isNavItemActive(item, pathname)).map((item) => item.id);

describe("active navigation item", () => {
  it.each(["/", "/bancos", "/bancos/itau"])("marks Nosso banco on %s", (pathname) => {
    expect(activeAt(pathname)).toEqual(["choice"]);
  });

  it("marks Visão geral on its own address only", () => {
    expect(activeAt("/visao-geral")).toEqual(["overview"]);
    expect(activeAt("/bancosa")).toEqual([]);
  });
});
