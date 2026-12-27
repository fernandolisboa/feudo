import type { ReactNode } from "react";
import Link from "next/link";

import { interpolateAll } from "@/lib/interpolate";

import type { BankChoiceDetailView, BankLinkView } from "../bank-choice-view";
import { t } from "../strings";

const SUBHEAD_CLASS = "text-muted-foreground mb-2 text-[11px] tracking-[0.08em] uppercase";

function BankTitle({ template, bank }: { template: string; bank: BankLinkView }) {
  const [before = "", after = ""] = interpolateAll(template, { article: bank.article }).split(
    "{bank}",
  );
  return (
    <>
      {before}
      <Link
        href={bank.href}
        className="decoration-border hover:text-brand inline-flex min-h-11 items-center underline underline-offset-4 hover:decoration-current md:min-h-9"
      >
        {bank.name}
      </Link>
      {after}
    </>
  );
}

export function BankChoiceDetail({
  choice,
  afterVerdict,
}: {
  choice: BankChoiceDetailView;
  afterVerdict?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <p className="font-heading text-[18px] leading-snug">{choice.verdict}</p>
      {afterVerdict}
      <div>
        <h3 className={SUBHEAD_CLASS}>{t.choice.reasons}</h3>
        <ul className="flex flex-col gap-2 text-[14px] leading-relaxed">
          {choice.reasons.map((reason, index) => (
            <li key={index} className="border-border border-l-2 pl-3">
              {reason}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3 className={SUBHEAD_CLASS}>{t.choice.counterArgument}</h3>
        <p className="text-[14px] leading-relaxed">{choice.counterArgument}</p>
      </div>
      {choice.runnerUp ? (
        <div>
          <h3 className="font-heading text-[18px]">
            <BankTitle template={t.choice.runnerUp} bank={choice.runnerUp} />
          </h3>
          <p className="text-[14px] leading-relaxed">{choice.runnerUp.wouldWinIf}</p>
        </div>
      ) : null}
      <div>
        <h3 className={SUBHEAD_CLASS}>{t.choice.confirm}</h3>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[14px] leading-relaxed">
          {choice.confirmAtBranch.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
