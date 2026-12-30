import type { Institution } from "./institution";
import { INSTITUTIONS } from "./institutions";

// Words that name a kind of business or customer segment rather than an
// institution: "Investimentos" alone must not resolve to "Investimentos BB",
// nor "Banco" to every bank.
const GENERIC_WORDS = new Set([
  "a",
  "bank",
  "banking",
  "banco",
  "cartao",
  "cartoes",
  "clientes",
  "conta",
  "corretora",
  "credito",
  "da",
  "das",
  "de",
  "do",
  "dos",
  "e",
  "empresas",
  "emps",
  "financeiro",
  "fisica",
  "imobiliario",
  "investimentos",
  "juridica",
  "negocios",
  "pessoa",
  "pessoas",
  "pf",
  "pj",
  "s",
  "sa",
  "sem",
  "trader",
]);

function wordsOf(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== "");
}

function significantWords(text: string): string[] {
  return wordsOf(text).filter((word) => !GENERIC_WORDS.has(word));
}

function containsAll(haystack: ReadonlySet<string>, needles: readonly string[]): boolean {
  return needles.length > 0 && needles.every((word) => haystack.has(word));
}

function namesOf(institution: Institution): string[][] {
  return [institution.name, ...institution.openFinance.brands].map(significantWords);
}

function namedIn(label: ReadonlySet<string>, institution: Institution): boolean {
  return namesOf(institution).some((name) => containsAll(label, name));
}

function partOfName(labelWords: readonly string[], institution: Institution): boolean {
  return namesOf(institution).some((name) => containsAll(new Set(name), labelWords));
}

function onlyOne(found: readonly Institution[]): Institution["id"] | null {
  return found.length === 1 && found[0] ? found[0].id : null;
}

// A bank connection's institution name is a label its owner typed (CONTEXT.md,
// "Bank connection"), not a reference: this resolves it to an Institution only
// when exactly one institution's name or Open Finance brand agrees with it
// word for word, ignoring case, accents and generic words. A label that
// contains a whole name ("Itaú Personnalité" contains "Itaú") wins over one
// that is only part of a name ("BTG" is part of "BTG Pactual"), so "Banco do
// Brasil" is BB even though XP also has a brand "Azimut Brasil".
// Anything else, including "MeuPluggy" and labels two institutions share,
// stays unresolved for the household to pick.
export function matchInstitutionByLabel(
  label: string,
  institutions: readonly Institution[] = INSTITUTIONS,
): Institution["id"] | null {
  const labelWords = significantWords(label);
  if (labelWords.length === 0) {
    return null;
  }
  const labelSet = new Set(labelWords);
  const named = institutions.filter((institution) => namedIn(labelSet, institution));
  if (named.length > 0) {
    return onlyOne(named);
  }
  return onlyOne(institutions.filter((institution) => partOfName(labelWords, institution)));
}

const CNPJ_PATTERN = /^\d{14}$/;
const NO_CNPJ = "0".repeat(14);
const COUNTRY_WORD = "brasil";

function legalEntitiesOf(institution: Institution) {
  const guarantee = institution.depositGuarantee;
  const members = guarantee.fund === "FGC" ? guarantee.coveredMembers : [];
  return [institution.accountHolder, ...members];
}

// Applied to lowercase words joined by single spaces, so "S.A." reads "s a".
const COMPANY_FORMS =
  /\b(?:(?:sociedade de )?credito financiamento e investimentos?|instituicao de pagamento|banco multiplo|s a|sa|ltda|scfi|cfi)\b/g;

function legalNameKey(name: string): string {
  return wordsOf(name)
    .map((word) => (word === "bco" ? "banco" : word))
    .join(" ")
    .replace(COMPANY_FORMS, " ")
    .split(" ")
    .filter((word) => word !== "")
    .join(" ");
}

// "Banco X do Brasil" must not read as Banco do Brasil, whose only significant
// word is the country's.
function nameKey(name: string): string {
  const words = significantWords(name);
  const others = words.filter((word) => word !== COUNTRY_WORD);
  return (others.length > 0 ? others : words).join(" ");
}

function byIssuerName(
  name: string,
  institutions: readonly Institution[],
): Institution["id"] | null {
  const legalKey = legalNameKey(name);
  if (legalKey === "") {
    return null;
  }
  const legal = institutions.filter((entry) =>
    legalEntitiesOf(entry).some((entity) => legalNameKey(entity.legalName) === legalKey),
  );
  if (legal.length > 0) {
    return onlyOne(legal);
  }
  const key = nameKey(legalKey);
  if (key === "") {
    return null;
  }
  return onlyOne(
    institutions.filter((entry) =>
      [entry.name, ...entry.openFinance.brands].some((known) => nameKey(known) === key),
    ),
  );
}

// Each cooperative of a system has its own name and CNPJ, none of them listed,
// so here carrying the system's brand is enough. Their positions then share one
// limit, which can only understate the headroom (ADR-0009).
function byCooperativeBrand(
  name: string,
  institutions: readonly Institution[],
): Institution["id"] | null {
  const words = new Set(significantWords(name));
  return onlyOne(
    institutions.filter(
      (entry) => entry.depositGuarantee.fund === "FGCoop" && namedIn(words, entry),
    ),
  );
}

export function issuerCnpjOrNull(cnpj: string | null): string | null {
  const digits = cnpj?.replace(/\D/g, "") ?? "";
  return digits === "" || digits === NO_CNPJ ? null : cnpj;
}

// The issuer the provider names on an investment. A CNPJ identifies a legal
// entity, so one that matches nobody is never overridden by a name, except a
// cooperative system's. All zeros
// is a filler, not Banco do Brasil, whose own CNPJ ends in 000191. A name has
// to match word for word: one that only contains a bank's brand, such as
// "Porto Seguro Financeira", is another company.
export function matchInstitutionByIssuer(
  issuer: { name: string | null; cnpj: string | null },
  institutions: readonly Institution[] = INSTITUTIONS,
): Institution["id"] | null {
  const { name, cnpj } = issuer;
  if (cnpj !== null && CNPJ_PATTERN.test(cnpj) && cnpj !== NO_CNPJ) {
    const base = cnpj.slice(0, 8);
    const listed = institutions.filter((entry) =>
      legalEntitiesOf(entry).some((entity) => entity.cnpjBase === base),
    );
    if (listed.length > 0) {
      return onlyOne(listed);
    }
    return name === null ? null : byCooperativeBrand(name, institutions);
  }
  if (name === null) {
    return null;
  }
  return byIssuerName(name, institutions) ?? byCooperativeBrand(name, institutions);
}
