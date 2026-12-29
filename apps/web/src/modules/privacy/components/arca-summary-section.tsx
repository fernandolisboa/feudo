import { PRIVACY_POLICY_ROUTE } from "@/modules/auth";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";

import { t } from "../strings";

export type ArcaSummarySectionProps = { limitReached: boolean };

// A plain POST form like ExportDataSection, so it works without client JS.
export function ArcaSummarySection({ limitReached }: ArcaSummarySectionProps) {
  const copy = t.arcaSummary;
  const rows = [
    [copy.carriesLabel, copy.carries],
    [copy.jointLabel, copy.joint],
    [copy.leftOutLabel, copy.leftOut],
    [copy.limitLabel, copy.limit],
  ] as const;

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-muted-foreground max-w-prose text-sm">
        {copy.description}{" "}
        <a href={PRIVACY_POLICY_ROUTE} className="underline underline-offset-3">
          {t.exportData.privacyLink}
        </a>
      </p>

      <dl className="grid max-w-prose grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        {rows.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-muted-foreground">{term}</dt>
            <dd className="mb-2 sm:mb-0">{value}</dd>
          </div>
        ))}
      </dl>

      {limitReached ? (
        <Alert variant="destructive">
          <AlertDescription>{copy.limitReached}</AlertDescription>
        </Alert>
      ) : null}

      <form method="post" action="/api/export/arca">
        <Button type="submit" variant="outline">
          {copy.action}
        </Button>
      </form>
    </div>
  );
}
