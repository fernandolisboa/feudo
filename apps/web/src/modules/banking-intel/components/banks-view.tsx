import Link from "next/link";

import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { Notice } from "@/ui/notice";
import { PageHeader } from "@/ui/page-header";
import { PageTabs, type PageTab } from "@/ui/page-tabs";
import { SectionHeader } from "@/ui/section-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui/table";
import { interpolate } from "@/lib/interpolate";

import type { BanksPageProps, PageCandidateView, ReviewedBankRow, ReviewView } from "../page-props";
import { t } from "../strings";
import { AccountTypeFilterPanel, AccountTypeFilterReadOnly } from "./account-type-filter-panel";
import { CardCostSection } from "./card-cost-section";
import { CriteriaWeightsEditor } from "./criteria-weights-editor";
import { ScoreStars } from "./score-stars";

const HEAD_CLASS = "text-muted-foreground text-[11px] tracking-wide uppercase";

const BANK_LINK_CLASS =
  "decoration-border hover:text-brand hover:decoration-current underline underline-offset-4";

const CANDIDATE_GRID_COLS: Record<number, string> = {
  1: "",
  2: "md:grid-cols-2",
  3: "md:grid-cols-3",
};

function Review({ review }: { review: ReviewView }) {
  return (
    <span className="text-muted-foreground inline-flex flex-wrap items-center gap-2 text-[12px] tabular-nums">
      {review.label}
      {review.stale ? <Badge variant="outline">{t.candidates.stale}</Badge> : null}
    </span>
  );
}

function Score({ score, label, size }: { score: number | null; label: string; size: "sm" | "lg" }) {
  return score === null ? (
    <span className="text-muted-foreground text-[13px]">{label}</span>
  ) : (
    <ScoreStars score={score} size={size} />
  );
}

function ComparisonList({
  title,
  items,
  empty,
}: {
  title: string;
  items: string[];
  empty: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <h4 className="text-muted-foreground text-[11px] tracking-wide uppercase">{title}</h4>
      {items.length === 0 ? (
        <p className="text-muted-foreground text-[13px]">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-1 text-[13px] tabular-nums">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CandidateCard({ candidate }: { candidate: PageCandidateView }) {
  return (
    <article className="bg-card flex flex-col gap-4 p-4" aria-label={candidate.name}>
      <div className="flex flex-col gap-1">
        <p className="text-muted-foreground text-[11px] tracking-wide uppercase">
          {candidate.rankLabel}
        </p>
        <h3 className="font-heading text-[18px]">
          <Link href={candidate.href} className={BANK_LINK_CLASS}>
            {candidate.name}
          </Link>
        </h3>
        {candidate.inUse ? (
          <Badge variant="secondary" className="self-start">
            {t.candidates.inUse}
          </Badge>
        ) : null}
        <div>
          <Score score={candidate.score} label={candidate.scoreLabel} size="lg" />
        </div>
        <Review review={candidate.review} />
      </div>
      {candidate.cardCostLine ? (
        <p className="text-[13px] tabular-nums">{candidate.cardCostLine}</p>
      ) : null}
      <ComparisonList
        title={t.candidates.pros}
        items={candidate.pros}
        empty={candidate.emptyPros}
      />
      <ComparisonList
        title={t.candidates.cons}
        items={candidate.cons}
        empty={candidate.emptyCons}
      />
      {candidate.missingEvidence ? (
        <p className="text-muted-foreground text-[12px]">{candidate.missingEvidence}</p>
      ) : null}
    </article>
  );
}

function ReviewedRow({ row }: { row: ReviewedBankRow }) {
  return (
    <TableRow className="h-[var(--density-row)]">
      <TableCell
        label={t.reviewed.position}
        className="text-muted-foreground text-right tabular-nums"
      >
        {row.positionLabel}
      </TableCell>
      <TableCell card="title">
        <div className="flex flex-col gap-0.5 py-1">
          <span className="flex flex-wrap items-center gap-2">
            <Link href={row.href} className={BANK_LINK_CLASS}>
              {row.name}
            </Link>
            {row.tags.map((tag) => (
              <Badge key={tag} variant="secondary">
                {tag}
              </Badge>
            ))}
            {row.overriddenLabel ? <Badge variant="outline">{row.overriddenLabel}</Badge> : null}
            {row.unmetLabel ? <Badge variant="outline">{row.unmetLabel}</Badge> : null}
          </span>
          {row.offeredTypesLine ? (
            <span className="text-muted-foreground text-[12px]">{row.offeredTypesLine}</span>
          ) : null}
        </div>
      </TableCell>
      <TableCell card="aside" className="text-right">
        <Score score={row.score} label={row.scoreLabel} size="sm" />
      </TableCell>
      <TableCell label={t.reviewed.reviewedAt}>
        <Review review={row.review} />
      </TableCell>
    </TableRow>
  );
}

function ReviewedTable({ reviewed }: { reviewed: ReviewedBankRow[] }) {
  const metRows = reviewed.filter((row) => row.unmetLabel === null);
  const unmetRows = reviewed.filter((row) => row.unmetLabel !== null);

  return (
    <section className="mb-8">
      <SectionHeader title={t.reviewed.title} />
      <Table stackOnNarrow>
        <TableHeader>
          <TableRow>
            <TableHead className={`${HEAD_CLASS} w-[1%] text-right`}>
              {t.reviewed.position}
            </TableHead>
            <TableHead className={HEAD_CLASS}>{t.reviewed.bank}</TableHead>
            <TableHead className={`${HEAD_CLASS} text-right`}>{t.reviewed.score}</TableHead>
            <TableHead className={HEAD_CLASS}>{t.reviewed.reviewedAt}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {metRows.map((row) => (
            <ReviewedRow key={row.institutionId} row={row} />
          ))}
          {unmetRows.length > 0 ? (
            <TableRow className="bg-muted/40 h-[var(--density-row)]">
              <TableCell
                card="title"
                colSpan={4}
                className="text-muted-foreground text-[12px] font-medium"
              >
                {interpolate(t.reviewed.notMetHeading, "{count}", String(unmetRows.length))}
              </TableCell>
            </TableRow>
          ) : null}
          {unmetRows.map((row) => (
            <ReviewedRow key={row.institutionId} row={row} />
          ))}
        </TableBody>
      </Table>
    </section>
  );
}

function WeightsSection({
  canManage,
  weightsAreCustom,
  weights,
  options,
}: Pick<BanksPageProps, "canManage" | "weightsAreCustom" | "weights" | "options">) {
  return (
    <section className="mb-8">
      <SectionHeader
        title={t.weights.title}
        actions={
          <span className="text-muted-foreground text-[12px]">
            {weightsAreCustom ? t.weights.custom : t.weights.defaults}
          </span>
        }
      />
      {canManage ? (
        <CriteriaWeightsEditor
          weights={weights}
          options={options}
          weightsAreCustom={weightsAreCustom}
        />
      ) : (
        <>
          <ul className="divide-border flex flex-col divide-y border-y">
            {weights.map((entry) => (
              <li key={entry.criterion} className="flex flex-col gap-1 py-2">
                <div className="grid min-h-[var(--density-row)] grid-cols-[1fr_auto_auto] items-center gap-3">
                  <div className="flex min-w-0 flex-col">
                    <span className="text-[14px]">{entry.label}</span>
                    <span className="text-muted-foreground text-[12px]">{entry.help}</span>
                  </div>
                  <span className="text-muted-foreground text-[12px] tabular-nums">
                    {interpolate(t.weights.share, "{share}", String(entry.share))}
                  </span>
                  <span className="text-[14px]">{entry.levelLabel}</span>
                </div>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground mt-3 text-[13px]">{t.weights.readOnly}</p>
        </>
      )}
    </section>
  );
}

export function BanksView(props: BanksPageProps & { initialTab?: string }) {
  const {
    headline,
    canManage,
    weightsAreCustom,
    weights,
    options,
    accountTypeFilter,
    accountTypeFilterSummary,
    hasAccounts,
    baselineNotice,
    unrecognizedNotice,
    overridesNotice,
    candidates,
    reviewed,
    cardCost,
    initialTab,
  } = props;

  const tabs: PageTab[] = [
    {
      value: "candidatos",
      label: t.tabs.candidates,
      content: (
        <>
          <section className="mb-8">
            <SectionHeader title={t.candidates.title} />
            <div
              className={`bg-border grid gap-px overflow-hidden rounded-lg border ${
                CANDIDATE_GRID_COLS[candidates.length] ?? "md:grid-cols-3"
              }`}
            >
              {candidates.map((candidate) => (
                <CandidateCard key={candidate.institutionId} candidate={candidate} />
              ))}
            </div>
          </section>
          <CardCostSection {...cardCost} />
        </>
      ),
    },
    { value: "todos", label: t.tabs.reviewed, content: <ReviewedTable reviewed={reviewed} /> },
    {
      value: "tipos-de-conta",
      label: t.tabs.accountTypes,
      content: canManage ? (
        <AccountTypeFilterPanel filter={accountTypeFilter} />
      ) : (
        <AccountTypeFilterReadOnly filter={accountTypeFilter} />
      ),
    },
    {
      value: "pesos",
      label: t.tabs.weights,
      content: (
        <>
          <WeightsSection
            canManage={canManage}
            weightsAreCustom={weightsAreCustom}
            weights={weights}
            options={options}
          />
          <p className="text-muted-foreground max-w-[68ch] text-[12px]">{t.method}</p>
        </>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        overline={t.overline}
        title={headline}
        actions={
          <Button variant="outline" size="sm" className="h-11 md:h-9" render={<Link href="/" />}>
            {t.backToChoice}
          </Button>
        }
      />

      <p className="text-muted-foreground mb-6 text-[13px]">{accountTypeFilterSummary}</p>

      {baselineNotice ? (
        <Notice
          action={
            hasAccounts ? undefined : (
              <Button size="sm" render={<Link href="/conectar-banco" />}>
                {t.current.connectAction}
              </Button>
            )
          }
        >
          {baselineNotice}
        </Notice>
      ) : null}
      {unrecognizedNotice ? <Notice>{unrecognizedNotice}</Notice> : null}
      {overridesNotice ? <Notice>{overridesNotice}</Notice> : null}

      <PageTabs label={t.tabs.label} tabs={tabs} initialTab={initialTab} />
    </>
  );
}
