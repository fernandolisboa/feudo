// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table";

afterEach(cleanup);

function renderTable(stackOnNarrow?: boolean) {
  const { container } = render(
    <Table stackOnNarrow={stackOnNarrow}>
      <TableHeader>
        <TableRow>
          <TableHead>Conta</TableHead>
          <TableHead>Saldo</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell card="title">CDB - NU FINANCEIRA S.A. - SOCIEDADE DE CREDITO</TableCell>
          <TableCell label="Saldo">R$ 1.234,56</TableCell>
        </TableRow>
      </TableBody>
    </Table>,
  );
  const tableContainer = container.querySelector("[data-slot=table-container]");
  if (!(tableContainer instanceof HTMLElement)) {
    throw new Error("table container not rendered");
  }
  return tableContainer;
}

describe("Table", () => {
  it("never scrolls sideways: no horizontal overflow container and cells may wrap", () => {
    const tableContainer = renderTable();

    expect(tableContainer.className).not.toContain("overflow-x-auto");
    for (const cell of screen.getAllByRole("cell")) {
      expect(cell.className).not.toContain("whitespace-nowrap");
    }
  });

  it("marks the tables that turn into cards on narrow widths", () => {
    expect(renderTable(true).hasAttribute("data-stack")).toBe(true);
    cleanup();
    expect(renderTable(false).hasAttribute("data-stack")).toBe(false);
  });

  it("carries each cell's card role and label for the stacked layout", () => {
    renderTable(true);

    const [title, balance] = screen.getAllByRole("cell");
    expect(title?.dataset.card).toBe("title");
    expect(balance?.dataset.label).toBe("Saldo");
  });

  it("keeps table semantics explicit so stacked rows still read as rows and cells", () => {
    renderTable(true);

    expect(screen.getByRole("table").getAttribute("role")).toBe("table");
    for (const row of screen.getAllByRole("row")) {
      expect(row.getAttribute("role")).toBe("row");
    }
    for (const cell of screen.getAllByRole("cell")) {
      expect(cell.getAttribute("role")).toBe("cell");
    }
    for (const header of screen.getAllByRole("columnheader")) {
      expect(header.getAttribute("role")).toBe("columnheader");
    }
  });
});

describe("stacked card action positions", () => {
  const css = readFileSync(path.join(import.meta.dirname, "../app/globals.css"), "utf8");
  const card = css
    .slice(css.indexOf("@container table"), css.indexOf(".tour-scrim"))
    .replace(/\s+/g, " ")
    .replace(/\( /g, "(")
    .replace(/ \)/g, ")");

  function rule(selector: string): string {
    const start = card.indexOf(`${selector} {`);
    return start === -1 ? "" : card.slice(start, card.indexOf("}", start));
  }

  it("adds a third column for a menu beside an aside only when the menu cell holds something", () => {
    expect(card).toContain(':has(> [data-card="menu"]:not(:empty)');
    expect(card).toContain("grid-template-columns: minmax(0, 1fr) auto auto;");
    expect(rule('[data-stack] [data-card="menu"]:empty')).toContain("position: absolute");
    expect(rule('[data-stack] [data-card="menu"]')).toContain("margin: -12px -10px -12px 0");
  });

  it("keeps the menu's column in a card without one, beside cards that have it", () => {
    expect(card).toContain('[data-slot="table-body"]:has([data-card="menu"]:not(:empty))');
    expect(card).toContain("grid-template-columns: minmax(0, 1fr) auto 34px;");
    expect(card).toContain("grid-template-columns: minmax(0, 1fr) auto 26px;");
  });

  it("spans the title over two rows only beside an actions cell", () => {
    expect(card).toContain(
      ':has(> [data-card="aside"]):has(> [data-card="actions"]) > [data-card="title"]',
    );
  });

  it("pulls a lone action button into the card's padding, never an error under it", () => {
    expect(rule('[data-stack] [data-card="actions"]')).toContain("margin-top: -10px");
    expect(rule('[data-stack] [data-card="actions"]')).not.toContain("margin-bottom");
    expect(rule('[data-stack] [data-card="actions"]:has(> button:only-child)')).toContain(
      "margin-bottom: -10px",
    );
  });

  it("gives a footer its own full-width line", () => {
    expect(rule('[data-stack] [data-card="footer"]')).toContain("grid-column: 1 / -1");
  });
});
