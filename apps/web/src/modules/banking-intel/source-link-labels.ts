import type { Citation } from "@feudo/core/reference-data";

import { interpolate } from "@/lib/interpolate";

import { t } from "./strings";

const NAME_MAX = 60;

const TECHNICAL_SEGMENT =
  /^((default|index)(\..*)?|details|content|id|web|store|apps|html?|htms|pages|paginas|asset_publisher|most_viewed_assets|hc|categories|services|api|[a-z]{2}-[a-z]{2}|-)$/i;
const DIGITS_UUID_OR_STORE_ID = /^(\d+|id\d+|[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12})$/i;
// The instance ids a CMS (Liferay) puts in the path: 12 characters mixing cases.
const CMS_INSTANCE_ID = /^(?=.*[a-z])(?=.*[A-Z])[A-Za-z0-9]{12}$/;
const EXTENSION = /\.(html?|shtml?|aspx?|php|pdf)$/i;
const LEADING_BUILD = /^(\d{2,4}-\d{2}-\d{2}[_-](\d{6}[_-])?|\d{6,}-)/;
// Reclame Aqui ends a slug in "_" and 16 characters, the Nubank community in
// "-" and 15; both mix cases, which is what tells them from words.
const TRAILING_ID = /(_(?=[\w-]*[A-Z\d])[\w-]{16}|-(?=[^-]*[a-z])(?=[^-]*[A-Z])[A-Za-z0-9]{15})$/;
// Path words that name a part of a site, not a page.
const SECTION_WORDS = new Set([
  "blog",
  "brasil",
  "conta",
  "contas",
  "emps",
  "faq",
  "home",
  "investimentos",
  "mei",
  "noticias",
  "perfil",
  "perguntas frequentes",
  "pix",
  "produtos",
  "produtos servicos",
  "reclamacao",
  "tarifas",
]);
const DANGLING_CONNECTOR = /( (e|de|da|do|ou|and|&))+$/i;
const GENERIC_PACKAGE_WORDS = new Set(["com", "br", "android", "app", "mobile", "production"]);

function decoded(text: string): string {
  return text.replace(/(%[\da-f]{2})+/gi, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      return run;
    }
  });
}

function truncated(name: string): string {
  if (name.length <= NAME_MAX) return name;
  const cut = name.slice(0, NAME_MAX + 1);
  const space = cut.lastIndexOf(" ");
  const kept = cut.slice(0, space > 0 ? space : NAME_MAX).replace(DANGLING_CONNECTOR, "");
  return `${kept}…`;
}

function words(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/[-_+\s]+/g, " ")
    .trim();
}

function isNamed(segment: string): boolean {
  const bare = segment.replace(EXTENSION, "");
  return !(
    TECHNICAL_SEGMENT.test(segment) ||
    DIGITS_UUID_OR_STORE_ID.test(bare) ||
    CMS_INSTANCE_ID.test(bare)
  );
}

function readable(segment: string): string {
  return words(segment.replace(EXTENSION, "").replace(LEADING_BUILD, "").replace(TRAILING_ID, ""));
}

function dateName(segments: readonly string[]): string {
  const date = /(^|\/)(\d{4})\/(0[1-9]|1[0-2])\/(0[1-9]|[12]\d|3[01])$/.exec(segments.join("/"));
  return date === null
    ? ""
    : interpolate(t.sources.dated, "{date}", `${date[4] ?? ""}/${date[3] ?? ""}/${date[2] ?? ""}`);
}

// A section word, or a short name the path continues past with a content id, is
// told apart by that id, or else by the nearest more telling segment before it.
function told(name: string, segments: readonly string[], index: number): string {
  if (name === "") return name;
  const ids = segments.map((segment) => segment.replace(EXTENSION, "")).filter(isContentId);
  const followed = segments
    .slice(index + 1)
    .some((segment) => ids.includes(segment.replace(EXTENSION, "")));
  const isSection = SECTION_WORDS.has(name.toLowerCase());
  if (!isSection && !(followed && name.split(" ").length <= 2)) return name;
  const id = ids.at(-1);
  if (id !== undefined) return `${name} ${id}`;
  const earlier = segments.slice(0, index).filter(isNamed).map(readable).filter(Boolean);
  const before =
    earlier.findLast((part) => !SECTION_WORDS.has(part.toLowerCase())) ?? earlier.at(-1);
  return before === undefined ? name : `${before} ${name}`;
}

function isContentId(segment: string): boolean {
  return /^\d{4,}$/.test(segment) && !/^(19|20)\d\d$/.test(segment);
}

function pageName(url: URL): string {
  const segments = url.pathname.split("/").filter(Boolean).map(decoded);
  const index = segments.findLastIndex(isNamed);
  const segment = segments[index];
  if (segment === undefined) return dateName(segments);
  const name = truncated(told(readable(segment), segments, index));
  return /\.pdf$/i.test(segment) ? `${name} (PDF)` : name;
}

function playPackage(url: URL): string | null {
  return url.hostname === "play.google.com" && url.pathname.endsWith("/details")
    ? url.searchParams.get("id")
    : null;
}

// The Central Bank names each tariff table after the bank's registry number.
function isTariffTable(url: URL): boolean {
  return url.hostname === "www.bcb.gov.br" && url.pathname.startsWith("/fis/tarifas/");
}

function sitePage(url: URL): string {
  if (isTariffTable(url)) return t.sources.tariffTable;
  return url.pathname === "/" ? t.sources.homePage : pageName(url);
}

function sourceName(url: URL, title: string | undefined, playPackages: number): string {
  const host = url.hostname.replace(/^www\./, "");
  let site = host;
  let page: string;
  if (host === "play.google.com") {
    site = "Google Play";
    const id = playPackage(url);
    if (id === null) {
      page = words(url.searchParams.get("id") ?? "");
    } else {
      const parts = id.split(".").filter((part) => !GENERIC_PACKAGE_WORDS.has(part));
      page = (playPackages > 1 && parts.join(" ")) || t.sources.appPage;
    }
  } else if (host === "apps.apple.com") {
    site = "App Store";
    page = pageName(url).replace(DANGLING_CONNECTOR, "") || t.sources.appPage;
  } else {
    page = sitePage(url);
  }
  const name = title === undefined ? page : truncated(title);
  return name === "" ? site : `${site} · ${name}`;
}

// Every link in one list needs its own name: the site and the page, then a
// number when that still repeats.
export function sourceLinkLabels(
  sources: readonly Pick<Citation, "url" | "titlePtBr">[],
): string[] {
  const parsed = sources.map((source) => new URL(source.url));
  const playPackages = new Set(parsed.map(playPackage).filter((id) => id !== null)).size;
  const named = parsed.map((url, index) =>
    sourceName(url, sources[index]?.titlePtBr, playPackages),
  );
  return named.map((name, index) => {
    const total = named.filter((other) => other === name).length;
    const ordinal = named.slice(0, index + 1).filter((other) => other === name).length;
    return total > 1 ? `${name} (${String(ordinal)})` : name;
  });
}
