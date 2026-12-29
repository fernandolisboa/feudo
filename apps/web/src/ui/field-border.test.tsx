// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Checkbox } from "./checkbox";
import { Input } from "./input";
import { Select, SelectTrigger } from "./select";
import { Switch } from "./switch";
import { Textarea } from "./textarea";

afterEach(cleanup);

function classesOf(element: Element): string[] {
  return element.className.split(" ");
}

describe("form field borders (WCAG 1.4.11)", () => {
  it("draws every field's resting border with the line-field token", () => {
    render(
      <>
        <Input aria-label="input" />
        <Textarea aria-label="textarea" />
        <Checkbox aria-label="checkbox" />
        <Select items={[]}>
          <SelectTrigger aria-label="select" />
        </Select>
      </>,
    );

    for (const field of [
      screen.getByRole("textbox", { name: "input" }),
      screen.getByRole("textbox", { name: "textarea" }),
      screen.getByRole("checkbox", { name: "checkbox" }),
      screen.getByRole("combobox", { name: "select" }),
    ]) {
      expect(classesOf(field)).toContain("border-line-field");
      expect(classesOf(field)).not.toContain("border-input");
      expect(classesOf(field)).toContain("aria-invalid:border-destructive");
    }
  });

  it("fills the unchecked switch track with the line-field token in light and dark", () => {
    render(<Switch aria-label="switch" />);

    const classes = classesOf(screen.getByRole("switch"));
    expect(classes).toContain("data-unchecked:bg-line-field");
    expect(classes.filter((name) => name.includes("bg-input"))).toEqual([]);
  });
});
