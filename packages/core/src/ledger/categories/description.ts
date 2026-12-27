const DIACRITIC_MARKS = /[̀-ͯ]/g;
const NON_ALPHANUMERIC_RUN = /[^A-Z0-9]+/g;
const NUMERIC_TOKEN = /^[0-9]+$/;

// One card issuer glues its installment counter to the truncated merchant
// name ("SOME MERCHANTPARC10/12", normalized to "SOME MERCHANTPARC10 12"
// before this runs), so every installment of the same purchase would
// otherwise normalize to a different text and never group under one rule or
// suggestion. Anchored at the end only, and only with exactly two digits on
// each side, so a merchant name that happens to contain "PARC" elsewhere, or
// followed by a differently shaped number, is left alone. The total is
// required here because a description always carries it; stripping runs in
// a loop so a card issuer's own re-statement of several installments on one
// line ("PARC01 02 PARC03 04") still reaches its final shape in one call,
// and a text that is only the marker is left alone rather than stripped
// down to nothing.
const TRAILING_INSTALLMENT_MARKER = /PARC[0-9]{2} [0-9]{2}$/;

export function stripInstallmentMarker(text: string): string {
  let current = text;
  for (;;) {
    const stripped = current.replace(TRAILING_INSTALLMENT_MARKER, "").trim();
    if (stripped === "" || stripped === current) {
      return current;
    }
    current = stripped;
  }
}

// A rule pattern stored before this normalization existed can carry only the
// counter, with no total: rulePatternFromDescription already dropped the
// total as a purely numeric token, leaving "SOME STORE PARC03" on the stored
// row. This strips a stored rule pattern, never a transaction description,
// so the total is optional rather than required as it is above; orderRules
// is the only caller, and guards the result against becoming too short to
// use as a pattern.
const STORED_PATTERN_INSTALLMENT_MARKER = /PARC[0-9]{2}(?: [0-9]{2})?$/;

export function stripStoredPatternInstallmentMarker(pattern: string): string {
  return pattern.replace(STORED_PATTERN_INSTALLMENT_MARKER, "").trim();
}

// The accent-folding, case-folding and punctuation-collapsing step alone,
// with no installment-marker stripping: a search box folds a query and a
// row's description the same way without also erasing the marker a member
// is searching for ("PARC03/10"), which normalizeDescription's extra step
// would.
export function foldDescription(text: string): string {
  return text
    .normalize("NFD")
    .replace(DIACRITIC_MARKS, "")
    .toUpperCase()
    .replace(NON_ALPHANUMERIC_RUN, " ")
    .trim();
}

export function normalizeDescription(text: string): string {
  return stripInstallmentMarker(foldDescription(text));
}

export const RULE_PATTERN_MIN_LENGTH = 3;

export const OPERATION_PREFIXES: readonly string[] = [
  "TRANSFERENCIA ENVIADA PELO PIX",
  "TRANSFERENCIA RECEBIDA PELO PIX",
  "TRANSFERENCIA PIX ENVIADA",
  "TRANSFERENCIA PIX RECEBIDA",
  "TRANSFERENCIA PIX DEVOLVIDA",
  "TRANSFERENCIA ENVIADA",
  "TRANSFERENCIA RECEBIDA",
  "REEMBOLSO RECEBIDO PELO PIX",
  "PIX ENVIADO",
  "PIX RECEBIDO",
  "PAGAMENTO COM QR PIX",
  "PAGAMENTO COM CODIGO QR PIX",
  "PAGAMENTO EFETUADO",
  "PAGAMENTO DE CONTA",
  "COMPRA NO DEBITO VIA NUPAY",
  "COMPRA NO DEBITO",
  "COMPRA NO CREDITO",
].sort((a, b) => b.length - a.length);

export function stripOperationPrefix(normalized: string): string {
  const prefix = OPERATION_PREFIXES.find((candidate) =>
    `${normalized} `.startsWith(`${candidate} `),
  );
  if (prefix === undefined) {
    return normalized;
  }
  const rest = normalized.slice(prefix.length + 1);
  return rest === "" ? normalized : rest;
}

// FATURA, DEPOSITO, SALDO, RESERVADO, RETIRADO, RESGATE and APLICACAO are
// left out on purpose: each names a specific movement, not just an operation.
const GENERIC_TOKENS: ReadonlySet<string> = new Set(
  (
    "TRANSFERENCIA PIX TED DOC ENVIADO ENVIADA RECEBIDO RECEBIDA DEVOLVIDO DEVOLVIDA PELO PELA " +
    "PAGAMENTO PAGTO PGTO COM DE DO DA NO NA QR CODIGO COMPRA DEBITO CREDITO CARTAO VIA EFETUADO " +
    "EFETUADA CONTA BOLETO VALOR ESTORNO REEMBOLSO LTDA SA S A ME EPP EIRELI"
  ).split(" "),
);

export function isGenericPattern(pattern: string): boolean {
  return pattern
    .split(" ")
    .every((token) => token === "" || GENERIC_TOKENS.has(token) || NUMERIC_TOKEN.test(token));
}

// One card issuer appends the city and country to the merchant, after a run
// of spaces: "SHOP   .CIDADE   BRA", "SHOP   5.0000.CIDADE EXEM  FL". The
// leading space keeps "Apple.Com/Bill" and "ELEVENLABS.IO" whole. It is only
// applied to whitespace-collapsed text: on runs of spaces it backtracks
// cubically.
const TRAILING_ISSUER_LOCATION = / (?:\d\.\d{4})?\.[A-Za-z\u00C0-\u00FF ]* [A-Z]{2,3} ?$/;
const WHITESPACE_RUN = /\s+/g;
const GLUED_INSTALLMENT_COUNTER = /PARC[0-9]{2}$/;

// With a location after it, an installment marker is not trailing in the full
// description, so it survives there and must not be stripped here either, or
// what is left would no longer match the line it came from.
function splitIssuerLocation(text: string): { normalized: string; hadLocation: boolean } {
  const collapsed = text.replace(WHITESPACE_RUN, " ");
  const withoutLocation = collapsed.replace(TRAILING_ISSUER_LOCATION, "");
  const hadLocation = withoutLocation !== collapsed;
  return {
    normalized: hadLocation
      ? foldDescription(withoutLocation)
      : normalizeDescription(withoutLocation),
    hadLocation,
  };
}

export function descriptionWithoutLocation(text: string): string | null {
  const { normalized, hadLocation } = splitIssuerLocation(text);
  return hadLocation ? normalized : null;
}

function longestSpecificRun(
  tokens: readonly string[],
  breaksRun: (token: string) => boolean,
  minLength: number,
): string {
  let best: string[] = [];
  let run: string[] = [];
  for (const token of [...tokens, ""]) {
    if (token !== "" && !breaksRun(token)) {
      run.push(token);
      continue;
    }
    const text = run.join(" ");
    if (run.length >= best.length && text.length >= minLength && !isGenericPattern(text)) {
      best = run;
    }
    run = [];
  }
  return best.join(" ");
}

// matchesPattern requires a contiguous token run, so the pattern proposed
// here must be one too: dropping numeric tokens wherever they sit (as a
// simple filter would) can scatter the survivors across a description that
// never matches its own suggested pattern (e.g. a card number in the
// middle). The longest contiguous non-numeric run is the biggest fragment
// still guaranteed to appear as a run in the original description; on a tie
// the last run wins, because bank statements put the generic operation
// ("COMPRA CARTAO") before the card number and the merchant after it.
export function rulePatternFromDescription(text: string): string {
  const { normalized, hadLocation } = splitIssuerLocation(text);
  const breaksRun = (token: string): boolean =>
    NUMERIC_TOKEN.test(token) || (hadLocation && GLUED_INSTALLMENT_COUNTER.test(token));

  const counterparty = longestSpecificRun(
    stripOperationPrefix(normalized).split(" "),
    breaksRun,
    0,
  );
  if (counterparty === "" || counterparty.length >= RULE_PATTERN_MIN_LENGTH) {
    return counterparty;
  }
  return longestSpecificRun(normalized.split(" "), breaksRun, RULE_PATTERN_MIN_LENGTH);
}

export function matchesPattern(normalizedDescription: string, normalizedPattern: string): boolean {
  if (normalizedPattern === "") {
    return false;
  }
  return ` ${normalizedDescription} `.includes(` ${normalizedPattern} `);
}
