import type { Institution } from "./institution";
import { INSTITUTIONS } from "./institutions";

// Short names people write that the dataset's own names do not cover.
const ALIASES: Readonly<Record<string, string>> = {
  "Banco Inter": "inter",
  BB: "banco-do-brasil",
  BTG: "btg",
  C6: "c6",
  Itau: "itau",
};

function idsByName(institutions: readonly Institution[]): Map<string, string> {
  return new Map([
    ...institutions.map((institution) => [institution.name, institution.id] as const),
    ...Object.entries(ALIASES),
  ]);
}

const IDS_BY_NAME = idsByName(INSTITUTIONS);

// Longest first, so "C6 Bank" is one hit. "Caixa eletrônico" and "Caixa 24
// horas" are cash machines even when they open a sentence.
const NAMES_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}])(?!Caixa (?:[Ee]letrônico|24(?!\\p{N})))(?:${[...IDS_BY_NAME.keys()]
    .sort((a, b) => b.length - a.length)
    .join("|")})(?![\\p{L}\\p{N}]|-\\p{L})`,
  "gu",
);

// The institutions a prose text names, in order of first mention. Case-
// sensitive on purpose ("inter" is not "Inter"), and blind to any bank that is
// not on Feudo's list.
export function institutionsNamedIn(text: string): Institution["id"][] {
  const ids = [...text.normalize("NFC").matchAll(NAMES_PATTERN)].flatMap((match) => {
    const id = IDS_BY_NAME.get(match[0]);
    return id === undefined ? [] : [id];
  });
  return [...new Set(ids)];
}
