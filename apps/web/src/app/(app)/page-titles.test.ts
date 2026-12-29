import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const APP_DIR = path.join(process.cwd(), "src/app/(app)");

const pages = readdirSync(APP_DIR, { recursive: true, encoding: "utf8" }).filter(
  (file) => path.basename(file) === "page.tsx",
);

describe("signed-in page titles", () => {
  it.each(pages)("%s names itself in the browser tab", (file) => {
    const source = readFileSync(path.join(APP_DIR, file), "utf8");

    expect(source).toMatch(
      /export (const metadata = pageMetadata|async function generateMetadata)/,
    );
  });
});
