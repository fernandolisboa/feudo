"use client";

import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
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

function SourceLinks({ sources, label }: { sources: SourceView[]; label?: string }) {
  return (
    <ul className="flex flex-col text-[13px]" aria-label={label}>
      {sources.map((source) => (
        <li key={source.url} className="flex flex-wrap items-center gap-x-2">
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`${LINK_CLASS} inline-flex min-h-11 items-center [overflow-wrap:anywhere] md:min-h-9`}
          >
            {source.linkLabel}
          </a>
          <span className="text-muted-foreground text-[12px] tabular-nums">{source.label}</span>
        </li>
      ))}
    </ul>
  );
}

function sourcesLabel(sources: SourceView[]): string {
  return interpolate(t.detail.sourcesCount, "{count}", String(sources.length));
}

function SourceList({ sources, subject }: { sources: SourceView[]; subject: string }) {
  if (sources.length === 0) return null;
  return (
    <Collapsible className="flex flex-col">
      <CollapsibleTrigger className="text-muted-foreground text-[11px] tracking-wide uppercase">
        {sourcesLabel(sources)}
        <span className="sr-only">: {subject}</span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <SourceLinks sources={sources} />
      </CollapsibleContent>
    </Collapsible>
  );
}

function StaleBadge({ review }: { review: ReviewView }) {
  return review.stale ? <Badge variant="outline">{t.candidates.stale}</Badge> : null;
}

function ReviewLine({ review }: { review: ReviewView }) {
  return <span className="text-muted-foreground text-[12px] tabular-nums">{review.label}</span>;
}

// Undoing or keeping a correction removes the button that was pressed, so
// focus goes back to the row of its block.
function useFocusAfterDecision(correction: string) {
  const trigger = useRef<HTMLButtonElement>(null);
  const decided = useRef(false);

  useEffect(() => {
    if (decided.current && document.activeElement === document.body) trigger.current?.focus();
    decided.current = false;
  }, [correction]);

  return {
    trigger,
    onDecide: () => {
      decided.current = true;
    },
  };
}

function EvidenceBlock({
  label,
  detail,
  value,
  household,
  review,
  defaultOpen,
  triggerRef,
  children,
}: {
  label: string;
  detail: string | null;
  value: ReactNode;
  household: boolean;
  review: ReviewView;
  defaultOpen: boolean;
  triggerRef: Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
  const [initiallyOpen] = useState(defaultOpen);
  return (
    <li aria-label={label}>
      <Collapsible defaultOpen={initiallyOpen}>
        <h3>
          <CollapsibleTrigger
            ref={triggerRef}
            className="flex w-full items-start gap-2 self-stretch py-3 text-left md:min-h-11 [&>svg]:mt-1.5 [&>svg]:shrink-0"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="font-heading text-[18px]">{label}</span>
              {detail ? (
                <span className="text-muted-foreground text-[12px] tabular-nums">{detail}</span>
              ) : null}
            </span>
            <span className="flex max-w-[45%] shrink-0 flex-col items-end gap-1 text-right">
              {value}
              {household ? <Badge variant="secondary">{t.detail.householdScore}</Badge> : null}
              <StaleBadge review={review} />
            </span>
          </CollapsibleTrigger>
        </h3>
        <CollapsibleContent hiddenUntilFound>
          <div className="flex flex-col gap-3 pt-1 pb-5">{children}</div>
        </CollapsibleContent>
      </Collapsible>
    </li>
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
        <div className="flex flex-wrap items-center gap-2">
          <ReviewLine review={pricing.review} />
          <StaleBadge review={pricing.review} />
        </div>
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
  const { trigger, onDecide } = useFocusAfterDecision(
    `${String(override !== null)}:${String(override?.outdatedHint ?? null)}`,
  );
  return (
    <EvidenceBlock
      label={item.label}
      detail={item.weightLabel}
      value={
        item.scored ? (
          <span className="font-heading text-[26px] leading-none tabular-nums">
            {item.scoreLabel}
          </span>
        ) : (
          <span className="text-muted-foreground text-[13px]">{item.scoreLabel}</span>
        )
      }
      household={override !== null}
      review={item.review}
      defaultOpen={Boolean(override?.outdatedHint)}
      triggerRef={trigger}
    >
      <p className="text-muted-foreground text-[12px]">{item.help}</p>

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
              onDecide={onDecide}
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

      {item.sources.length > 0 ? (
        <SourceLinks
          sources={item.sources}
          label={`${sourcesLabel(item.sources)}: ${item.label}`}
        />
      ) : null}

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
    </EvidenceBlock>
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
  const { trigger, onDecide } = useFocusAfterDecision(
    `${String(override !== null)}:${String(override?.outdatedHint ?? null)}`,
  );
  return (
    <EvidenceBlock
      label={item.label}
      detail={item.condition}
      value={<span className="font-heading text-[18px] leading-none">{item.statusLabel}</span>}
      household={override !== null}
      review={item.review}
      defaultOpen={Boolean(override?.outdatedHint)}
      triggerRef={trigger}
    >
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
              onDecide={onDecide}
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

      {item.sources.length > 0 ? (
        <SourceLinks
          sources={item.sources}
          label={`${sourcesLabel(item.sources)}: ${item.label}`}
        />
      ) : null}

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
    </EvidenceBlock>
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
