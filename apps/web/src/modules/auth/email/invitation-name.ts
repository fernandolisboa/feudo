const MAX_LENGTH = 60;

const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const NOT_PLAIN = [
  /[{}]/,
  // Our own name in a stranger's text would read as a message from us.
  /(?<![\p{L}\p{N}])feudo(?![\p{L}\p{N}])/iu,
  /:\/\//,
  /www\./i,
  /@/,
  /\S[.。][\p{L}\p{M}]{2,}/u,
  /(?:\d{1,3}\.){3}\d/,
  /\d(?:[\s().+/\p{Pd}]*\d){7,}/u,
];

// A name is free text a stranger chose and the message goes to any address, so
// one that a mail client could turn into a link is left out of it.
export function isPlainName(name: string): boolean {
  if (Array.from(name).length > MAX_LENGTH || HIDDEN_CHARACTERS.test(name)) {
    return false;
  }
  const folded = name.normalize("NFKC");
  return !NOT_PLAIN.some((pattern) => pattern.test(folded));
}
