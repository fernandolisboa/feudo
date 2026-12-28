import { PRIVACY_POLICY_ROUTE } from "@/modules/auth";

import { Alert, AlertDescription } from "@/ui/alert";
import { Button } from "@/ui/button";

import { t } from "../strings";

export type ArcaSummarySectionProps = { limitReached: boolean };

// A plain POST form like ExportDataSection, so it works without client JS.
export function ArcaSummarySection({ limitReached }: ArcaSummarySectionProps) {
  const copy = t.arcaSummary;

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-muted-foreground max-w-prose text-sm">
        {copy.description} {copy.scope} {copy.recorded}{" "}
        <a href={PRIVACY_POLICY_ROUTE} className="underline underline-offset-3">
          {t.exportData.privacyLink}
        </a>
      </p>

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
