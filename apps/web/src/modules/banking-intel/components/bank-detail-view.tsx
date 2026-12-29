import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { Badge } from "@/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/ui/collapsible";
import { Notice } from "@/ui/notice";
import { PageHeader } from "@/ui/page-header";
import { SectionHeader } from "@/ui/section-header";
import { StatTile } from "@/ui/stat-tile";
import { interpolate } from "@/lib/interpolate";
import { ROUTES } from "@/lib/routes";

import type {
  AccountTypeDetailView,
  BankDetailPageProps,
  CardPricingView,
  CriterionDetailView,
  SourceView,
} from "../bank-detail-props";
import type { ReviewView } from "../page-props";
import { t } from "../strings";
import { AccountTypeCorrectionDialog } from "./account-type-correction-dialog";
import { AccountTypeOverrideActions } from "./account-type-override-actions";
import { CriterionOverrideDialog } from "./criterion-override-dialog";
import { OverrideActions } from "./override-actions";
import { WaiverList } from "./waiver-list";

const LINK_CLASS = "text-brand hover:text-brand-hover underline underline-offset-4";

function SourceList({ sources, subject }: { sources: SourceView[]; subject: string }) {
  if (sources.length === 0) return null;
  return (
    <Collapsible className="flex flex-col">
      <CollapsibleTrigger className="text-muted-foreground text-[11px] tracking-wide uppercase">
        {interpolate(t.detail.sourcesCount, "{count}", String(sources.length))}
        <span className="sr-only">: {subject}</span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="flex flex-col text-[13px]">
          {sources.map((source) => (
            <li key={source.url} className="flex flex-wrap items-center gap-x-2">
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`${LINK_CLASS} inline-flex min-h-11 items-center break-all md:min-h-9`}
              >
                {source.linkLabel}
              </a>
              <span className="text-muted-foreground text-[12px] tabular-nums">{source.label}</span>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

function ReviewLine({ review }: { review: ReviewView }) {
  return (
    <span className="text-muted-foreground flex flex-wrap items-center gap-2 text-[12px] tabular-nums">
      {review.label}
      {review.stale ? <Badge variant="outline">{t.candidates.stale}</Badge> : null}
    </span>
  );
}

function PricingSection({ pricing }: { pricing: CardPricingView }) {
  return (
    <section className="mb-8">
      <SectionHeader title={t.cardCost.detailTitle} />
      <div className="border-border flex flex-col gap-3 border-y py-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <h3 className="font-heading text-[18px]">{pricing.cardName}</h3>
          <dl className="flex flex-col items-start gap-1 tabular-nums sm:items-end">
            {pricing.costLabel ? (
              <div className="flex items-baseline gap-2">
                <dt className="text-muted-foreground text-[12px]">{t.cardCost.detailCost}</dt>
                <dd className="font-heading text-[18px]">{pricing.costLabel}</dd>
              </div>
            ) : null}
            <div className="flex items-baseline gap-2">
              <dt className="text-muted-foreground text-[12px]">{t.cardCost.detailFullFee}</dt>
              <dd className="text-[13px]">{pricing.annualFeeLabel}</dd>
            </div>
            <div className="flex items-baseline gap-2">
              <dt className="text-muted-foreground text-[12px]">{t.cardCost.detailPackage}</dt>
              <dd className="text-[13px]">{pricing.packageLabel}</dd>
            </div>
          </dl>
        </div>
        <div className="flex flex-col gap-1">
          <h4 className="text-muted-foreground text-[11px] tracking-wide uppercase">
            {t.cardCost.detailWaivers}
          </h4>
          <WaiverList waivers={pricing.waivers} />
        </div>
        {pricing.notes.map((note) => (
          <p key={note} className="text-muted-foreground max-w-[68ch] text-[13px]">
            {note}
          </p>
        ))}
        <p className="max-w-[68ch] text-[14px]">{pricing.summary}</p>
        <SourceList sources={pricing.sources} subject={t.cardCost.detailTitle} />
        <ReviewLine review={pricing.review} />
      </div>
    </section>
  );
}

function CriterionBlock({
  item,
  householdId,
  institutionId,
  bankName,
  canManage,
}: {
  item: CriterionDetailView;
  householdId: string;
  institutionId: string;
  bankName: string;
  canManage: boolean;
}) {
  const { override } = item;
  return (
    <li className="flex flex-col gap-3 py-5" aria-label={item.label}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="font-heading text-[18px]">{item.label}</h3>
          <p className="text-muted-foreground text-[12px]">{item.help}</p>
          <p className="text-muted-foreground text-[12px] tabular-nums">{item.weightLabel}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {item.scored ? (
            <span className="font-heading text-[26px] leading-none tabular-nums">
              {item.scoreLabel}
            </span>
          ) : (
            <span className="text-muted-foreground text-right text-[13px]">{item.scoreLabel}</span>
          )}
          {override ? <Badge variant="secondary">{t.detail.householdScore}</Badge> : null}
        </div>
      </div>

      {override ? (
        <div className="border-border flex max-w-[68ch] flex-col gap-2 border-l-2 pl-3">
          <p className="text-[14px]">{override.summary}</p>
          {override.sourceUrl ? (
            <a
              href={override.sourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className={`${LINK_CLASS} inline-flex min-h-11 items-center self-start text-[13px] md:min-h-9`}
            >
              {t.detail.householdSource}
            </a>
          ) : null}
          {override.outdatedHint ? <Notice>{override.outdatedHint}</Notice> : null}
          {canManage ? (
            <OverrideActions
              householdId={householdId}
              institutionId={institutionId}
              criterion={item.criterion}
              seenReviewedAt={item.referenceReviewedAt}
              outdated={override.outdatedHint !== null}
            />
          ) : null}
        </div>
      ) : null}

      <p
        className={
          override ? "text-muted-foreground max-w-[68ch] text-[13px]" : "max-w-[68ch] text-[14px]"
        }
      >
        {override
          ? `${interpolate(t.detail.referenceScore, "{score}", item.referenceScoreLabel)}. `
          : null}
        {item.summary}
      </p>

      <SourceList sources={item.sources} subject={item.label} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ReviewLine review={item.review} />
        {canManage ? (
          <CriterionOverrideDialog
            householdId={householdId}
            institutionId={institutionId}
            bankName={bankName}
            criterion={item.criterion}
            seenReviewedAt={item.referenceReviewedAt}
            criterionLabel={item.label}
            triggerLabel={override ? t.detail.editOwn : t.detail.correct}
            defaults={item.formDefaults}
          />
        ) : null}
      </div>
    </li>
  );
}

function AccountTypeBlock({
  item,
  householdId,
  institutionId,
  bankName,
  canManage,
}: {
  item: AccountTypeDetailView;
  householdId: string;
  institutionId: string;
  bankName: string;
  canManage: boolean;
}) {
  const { override } = item;
  return (
    <li className="flex flex-col gap-3 py-5" aria-label={item.label}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="font-heading text-[18px]">{item.label}</h3>
          {item.condition ? (
            <p className="text-muted-foreground text-[12px]">{item.condition}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="font-heading text-[18px] leading-none">{item.statusLabel}</span>
          {override ? <Badge variant="secondary">{t.detail.householdScore}</Badge> : null}
        </div>
      </div>

      {override ? (
        <div className="border-border flex max-w-[68ch] flex-col gap-2 border-l-2 pl-3">
          <p className="text-[14px]">{override.summary}</p>
          {override.sourceUrl ? (
            <a
              href={override.sourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className={`${LINK_CLASS} inline-flex min-h-11 items-center self-start text-[13px] md:min-h-9`}
            >
              {t.detail.householdSource}
            </a>
          ) : null}
          {override.outdatedHint ? <Notice>{override.outdatedHint}</Notice> : null}
          {canManage ? (
            <AccountTypeOverrideActions
              householdId={householdId}
              institutionId={institutionId}
              accountType={item.type}
              seenReviewedAt={item.referenceReviewedAt}
              outdated={override.outdatedHint !== null}
            />
          ) : null}
        </div>
      ) : null}

      <p
        className={
          override ? "text-muted-foreground max-w-[68ch] text-[13px]" : "max-w-[68ch] text-[14px]"
        }
      >
        {override
          ? `${interpolate(t.accountTypes.referenceStatus, "{status}", item.referenceStatusLabel)}. `
          : null}
        {item.summary}
      </p>

      <SourceList sources={item.sources} subject={item.label} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ReviewLine review={item.review} />
        {canManage ? (
          <AccountTypeCorrectionDialog
            householdId={householdId}
            institutionId={institutionId}
            bankName={bankName}
            accountType={item.type}
            seenReviewedAt={item.referenceReviewedAt}
            typeLabel={item.label}
            triggerLabel={override ? t.accountTypes.editOwn : t.accountTypes.correct}
            defaults={item.formDefaults}
          />
        ) : null}
      </div>
    </li>
  );
}

export function BankDetailView(props: BankDetailPageProps) {
  const { institutionId, name, tags, unmetLabel, stats, paymentInstitutionNotice, canManage } =
    props;
  return (
    <>
      <Link
        href={ROUTES.banks}
        className="text-muted-foreground hover:text-foreground mb-2 inline-flex min-h-11 items-center gap-1 text-[13px] md:min-h-9"
      >
        <ArrowLeft aria-hidden className="size-4" />
        {t.detail.back}
      </Link>
      <PageHeader
        overline={t.overline}
        title={name}
        actions={
          tags.length > 0 || unmetLabel ? (
            <>
              {tags.map((tag) => (
                <Badge key={tag} variant="secondary">
                  {tag}
                </Badge>
              ))}
              {unmetLabel ? <Badge variant="outline">{unmetLabel}</Badge> : null}
            </>
          ) : undefined
        }
      />

      <div className="bg-border mb-6 grid gap-px overflow-hidden rounded-lg border sm:grid-cols-3">
        {stats.map((stat) => (
          <StatTile key={stat.label} {...stat} />
        ))}
      </div>

      {paymentInstitutionNotice ? <Notice>{paymentInstitutionNotice}</Notice> : null}

      {props.pricing ? <PricingSection pricing={props.pricing} /> : null}

      <section className="mb-8">
        <SectionHeader title={t.detail.criteriaTitle} />
        <ul className="divide-border flex flex-col divide-y border-y">
          {props.criteria.map((item) => (
            <CriterionBlock
              key={item.criterion}
              item={item}
              householdId={props.householdId}
              institutionId={institutionId}
              bankName={name}
              canManage={canManage}
            />
          ))}
        </ul>
        {canManage ? null : (
          <p className="text-muted-foreground mt-3 text-[13px]">{t.detail.readOnly}</p>
        )}
      </section>

      <section className="mb-8">
        <SectionHeader title={t.accountTypes.sectionTitle} />
        <ul className="divide-border flex flex-col divide-y border-y">
          {props.accountTypes.map((item) => (
            <AccountTypeBlock
              key={item.type}
              item={item}
              householdId={props.householdId}
              institutionId={institutionId}
              bankName={name}
              canManage={canManage}
            />
          ))}
        </ul>
        {canManage ? null : (
          <p className="text-muted-foreground mt-3 text-[13px]">{t.accountTypes.readOnly}</p>
        )}
      </section>

      <p className="text-muted-foreground max-w-[68ch] text-[12px]">{t.method}</p>
    </>
  );
}
