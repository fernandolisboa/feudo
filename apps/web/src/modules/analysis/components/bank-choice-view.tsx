import type { ReactNode } from "react";
import Link from "next/link";

import { Button } from "@/ui/button";
import { Notice } from "@/ui/notice";
import { PageHeader } from "@/ui/page-header";
import { SectionHeader } from "@/ui/section-header";
import { StatTile } from "@/ui/stat-tile";
import { interpolate, interpolateAll } from "@/lib/interpolate";

import type { BankChoicePageProps, BankChoiceState, ReadyBankChoice } from "../bank-choice-props";
import { t } from "../strings";
import { BankChoiceDetail } from "./bank-choice-detail";
import { InputsUsed } from "./inputs-used";
import { RequestAnalysisControl } from "./request-analysis-control";

function LinkAction({
  href,
  label,
  primary = false,
}: {
  href: string;
  label: string;
  primary?: boolean;
}) {
  return (
    <Button
      size={primary ? "default" : "sm"}
      variant={primary ? "default" : "outline"}
      className="h-11 md:h-9"
      render={<Link href={href} />}
    >
      {label}
    </Button>
  );
}

function Ready({ state }: { state: ReadyBankChoice }) {
  const isStale = state.stale.length > 0;
  const control = (
    <RequestAnalysisControl {...state.quota} label={t.choice.again} inline primary={isStale} />
  );
  const stale = isStale ? (
    <div>
      <Notice>{[t.choice.stale.lead, ...state.stale].join(" ")}</Notice>
      {control}
    </div>
  ) : null;
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,68ch)_minmax(0,1fr)]">
      <article className="flex min-w-0 flex-col gap-6">
        <BankChoiceDetail choice={state.choice} afterVerdict={stale} />
        <div className="text-muted-foreground flex flex-col gap-1 text-[12px]">
          <p className="tabular-nums">{state.meta.join(" · ")}</p>
          <p>{t.panel.disclaimer}</p>
          <Link
            href={state.readingHref}
            className="text-brand inline-flex min-h-11 items-center self-start underline-offset-4 hover:underline md:min-h-9"
          >
            {t.panel.readFull}
          </Link>
        </div>
        {isStale ? null : control}
      </article>
      {state.inputsUsed.length > 0 ? <InputsUsed inputs={state.inputsUsed} stacked /> : null}
    </div>
  );
}

function Answer({ state }: { state: BankChoiceState }): ReactNode {
  switch (state.status) {
    case "ready":
      return <Ready state={state} />;
    case "no_accounts":
      return <LinkAction href="/conectar-banco" label={t.choice.connect} primary />;
    case "no_option":
      return (
        <Notice
          action={<LinkAction href="/bancos?aba=tipos-de-conta" label={t.choice.seeFilter} />}
        >
          {t.choice.noOption}
        </Notice>
      );
    case "analyst_off":
      return (
        <Notice action={<LinkAction href="/casa?aba=analista" label={t.off.link} />}>
          {t.off.explanation}
        </Notice>
      );
    case "too_little_data":
      return (
        <Notice>{interpolate(t.choice.tooLittleData, "{month}", state.fromMonthLabel)}</Notice>
      );
    case "not_yet":
      return (
        <div className="max-w-[68ch]">
          {state.droppedBank === null ? (
            <p className="font-heading mb-3 text-[18px]">{t.choice.notYet}</p>
          ) : (
            <Notice>
              {interpolateAll(t.choice.droppedBank, {
                article: state.droppedBank.article,
                bank: state.droppedBank.name,
              })}
            </Notice>
          )}
          <RequestAnalysisControl {...state.quota} label={t.choice.ask} inline primary />
        </div>
      );
    default:
      return state satisfies never;
  }
}

export function BankChoiceView({
  headline,
  profileTiles,
  state,
  pending,
}: Pick<BankChoicePageProps, "headline" | "profileTiles" | "state"> & { pending: ReactNode }) {
  return (
    <>
      <div data-tour="choice.answer">
        <PageHeader
          overline={t.choice.overline}
          title={headline}
          actions={<LinkAction href="/bancos" label={t.choice.compare} />}
        />
        <Answer state={state} />
      </div>
      {state.status === "no_accounts" ? null : (
        <>
          <section className="mt-10" data-tour="choice.profile">
            <SectionHeader title={t.choice.profile} />
            <div className="bg-border grid grid-cols-2 gap-px overflow-hidden rounded-lg border md:grid-cols-4">
              {profileTiles.map((tile) => (
                <StatTile key={tile.label} {...tile} />
              ))}
            </div>
          </section>
          <div className="mt-10" data-tour="choice.pending">
            {pending}
          </div>
        </>
      )}
    </>
  );
}
