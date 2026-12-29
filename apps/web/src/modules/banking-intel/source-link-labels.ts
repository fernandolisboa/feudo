const NAME_MAX = 60;

const TECHNICAL_SEGMENT =
  /^((default|index)(\..*)?|details|content|id|web|store|apps|html?|htms|pages|paginas|asset_publisher|most_viewed_assets|-)$/i;
const DIGITS_UUID_OR_STORE_ID = /^(\d+|id\d+|[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12})$/i;
// The instance ids a CMS (Liferay) puts in the path: 12 characters mixing cases.
const CMS_INSTANCE_ID = /^(?=.*[a-z])(?=.*[A-Z])[A-Za-z0-9]{12}$/;
const EXTENSION = /\.(html?|shtml?|aspx?|php|pdf)$/i;
const LEADING_BUILD = /^(\d{2,4}-\d{2}-\d{2}[_-](\d{6}[_-])?|\d{6,}-)/;
// Reclame Aqui ends a slug in "_" and 16 characters, the Nubank community in
// "-" and 15; both mix cases, which is what tells them from words.
const TRAILING_ID = /(_(?=[\w-]*[A-Z\d])[\w-]{16}|-(?=[^-]*[a-z])(?=[^-]*[A-Z])[A-Za-z0-9]{15})$/;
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
  return `${cut.slice(0, space > 0 ? space : NAME_MAX)}…`;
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

function pageName(url: URL): string {
  const segment = url.pathname.split("/").filter(Boolean).map(decoded).findLast(isNamed);
  if (segment === undefined) return "";
  const slug = segment.replace(EXTENSION, "").replace(LEADING_BUILD, "").replace(TRAILING_ID, "");
  const name = truncated(words(slug));
  return /\.pdf$/i.test(segment) ? `${name} (PDF)` : name;
}

function playPackage(url: URL): string | null {
  return url.hostname === "play.google.com" && url.pathname.endsWith("/details")
    ? url.searchParams.get("id")
    : null;
}

function sourceName(url: URL, playPackages: number): string {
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
      page = playPackages > 1 ? parts.join(" ") : "";
    }
  } else {
    if (host === "apps.apple.com") site = "App Store";
    page = pageName(url);
  }
  return page === "" ? site : `${site} · ${page}`;
}

// Every link in one list needs its own name: the site and the page, then a
// number when that still repeats.
export function sourceLinkLabels(urls: readonly string[]): string[] {
  const parsed = urls.map((url) => new URL(url));
  const playPackages = new Set(parsed.map(playPackage).filter((id) => id !== null)).size;
  const named = parsed.map((url) => sourceName(url, playPackages));
  return named.map((name, index) => {
    const total = named.filter((other) => other === name).length;
    const ordinal = named.slice(0, index + 1).filter((other) => other === name).length;
    return total > 1 ? `${name} (${String(ordinal)})` : name;
  });
}
