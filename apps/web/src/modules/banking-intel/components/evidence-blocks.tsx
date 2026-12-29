"use client";

import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";

import { Badge } from "@/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/ui/collapsible";
import { Notice } from "@/ui/notice";
import { interpolate } from "@/lib/interpolate";

import type { AccountTypeDetailView, CriterionDetailView, SourceView } from "../bank-detail-props";
import type { ReviewView } from "../page-props";
import { t } from "../strings";
import { AccountTypeCorrectionDialog } from "./account-type-correction-dialog";
import { AccountTypeOverrideActions } from "./account-type-override-actions";
import { CriterionOverrideDialog } from "./criterion-override-dialog";
import { OverrideActions } from "./override-actions";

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

export function SourceList({ sources, subject }: { sources: SourceView[]; subject: string }) {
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

export function StaleBadge({ review }: { review: ReviewView }) {
  return review.stale ? <Badge variant="outline">{t.candidates.stale}</Badge> : null;
}

export function ReviewLine({ review }: { review: ReviewView }) {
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
  corrected,
  review,
  defaultOpen,
  triggerRef,
  children,
}: {
  label: string;
  detail: string | null;
  value: ReactNode;
  corrected: boolean;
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
              {corrected ? <Badge variant="secondary">{t.detail.householdScore}</Badge> : null}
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

export function CriterionBlock({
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
      corrected={override !== null}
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

export function AccountTypeBlock({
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
      corrected={override !== null}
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
