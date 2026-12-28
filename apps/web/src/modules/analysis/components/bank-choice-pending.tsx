import Link from "next/link";

import { SectionHeader } from "@/ui/section-header";
import { interpolate } from "@/lib/interpolate";
import { ROUTES } from "@/lib/routes";

import type { BankChoicePendingProps } from "../bank-choice-props";
import { t } from "../strings";

type Item = { key: string; text: string; link: { href: string; label: string } | null };

function pendingItems({
  uncategorized,
  membersWithoutAccount,
  unrecognizedNotice,
}: BankChoicePendingProps): Item[] {
  const strings = t.choice.pending;
  return [
    ...(uncategorized === 0
      ? []
      : [
          {
            key: "uncategorized",
            text: interpolate(
              uncategorized === 1 ? strings.uncategorizedOne : strings.uncategorizedMany,
              "{count}",
              String(uncategorized),
            ),
            link: { href: ROUTES.categorize, label: strings.categorize },
          },
        ]),
    ...membersWithoutAccount.map((member) => ({
      key: member.userId,
      text: member.isViewer
        ? strings.viewerNoAccount
        : interpolate(strings.memberNoAccount, "{name}", member.name),
      link: member.isViewer ? { href: ROUTES.connectBank, label: strings.connect } : null,
    })),
    ...(unrecognizedNotice === null
      ? []
      : [{ key: "unrecognized", text: unrecognizedNotice, link: null }]),
  ];
}

export function BankChoicePending(props: BankChoicePendingProps) {
  const items = pendingItems(props);
  return (
    <section>
      <SectionHeader title={t.choice.pending.title} />
      {items.length === 0 ? (
        <p className="text-muted-foreground text-[14px]">{t.choice.pending.nothing}</p>
      ) : (
        <ul className="divide-border border-border divide-y border-b text-[14px]">
          {items.map((item) => (
            <li
              key={item.key}
              className="flex min-h-11 flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
            >
              <span>{item.text}</span>
              {item.link ? (
                <Link
                  href={item.link.href}
                  className="text-brand inline-flex min-h-11 shrink-0 items-center font-medium underline-offset-4 hover:underline md:min-h-9"
                >
                  {item.link.label}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
