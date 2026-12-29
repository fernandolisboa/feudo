import { Suspense } from "react";

import { PageSkeleton } from "@/ui/page-skeleton";
import { requestNow } from "@/lib/request-now";
import {
  getSuggestCategoriesButtonProps,
  readAiCategorySuggestions,
  SuggestCategoriesButton,
} from "@/modules/analysis";
import { requireHouseholdSession, type HouseholdSession } from "@/modules/households";
import {
  getGuidedCategorizationProps,
  GuidedCategorizationErrorBoundary,
  GuidedCategorizationView,
} from "@/modules/ledger";
import { pageMetadata } from "@/modules/shell";

export const metadata = pageMetadata("categorize");

// The category-suggestions Server Action's own budget (ADR-0014): kept equal
// to CATEGORY_SUGGESTION_BUDGET_MS so a press always has the full window this
// page promises it (pinned by page-route-config.test.ts).
export const maxDuration = 60;

async function GuidedCategorizationContent({ session }: { session: HouseholdSession }) {
  const aiSuggestions = await readAiCategorySuggestions(session);
  const props = await getGuidedCategorizationProps(session, requestNow(), { aiSuggestions });
  const button = await getSuggestCategoriesButtonProps(session, props.aiPendingCount);
  return (
    <GuidedCategorizationView
      {...props}
      suggestSlot={button ? <SuggestCategoriesButton {...button} /> : null}
    />
  );
}

export default async function GuidedCategorizationPage() {
  const session = await requireHouseholdSession();

  return (
    <GuidedCategorizationErrorBoundary>
      <Suspense fallback={<PageSkeleton />}>
        <GuidedCategorizationContent session={session} />
      </Suspense>
    </GuidedCategorizationErrorBoundary>
  );
}
