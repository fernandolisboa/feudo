import { escapeHtml } from "./escape-html";

export type EmailCopy = { subject: string; text: string; html: string };

// One pass over the template: a value is free text and must never be read again
// for another placeholder.
export function renderEmail(copy: EmailCopy, replacements: Record<string, string>): EmailCopy {
  const values = new Map(Object.entries(replacements));
  // A function replacer keeps $&, $' and $$ inside a value literal.
  const fill = (template: string, escape: (value: string) => string) =>
    template.replace(/\{(\w+)\}/g, (placeholder, key: string) => {
      const value = values.get(key);
      return value === undefined ? placeholder : escape(value);
    });
  return {
    subject: fill(copy.subject, (value) => value),
    text: fill(copy.text, (value) => value),
    html: fill(copy.html, escapeHtml),
  };
}
