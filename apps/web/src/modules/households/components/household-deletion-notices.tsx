import { Alert, AlertDescription, AlertTitle } from "@/ui/alert";
import { interpolateAll } from "@/lib/interpolate";

import { t } from "../strings";

export type HouseholdDeletionNotice = {
  id: string;
  householdName: string;
  ownerName: string;
  restorableUntil: string;
};

export function HouseholdDeletionNotices({ notices }: { notices: HouseholdDeletionNotice[] }) {
  const copy = t.casa.deletionNotice;

  if (notices.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3">
      {notices.map((notice) => {
        const values = {
          owner: notice.ownerName,
          name: notice.householdName,
          date: notice.restorableUntil,
        };
        return (
          <Alert key={notice.id} role="status">
            <AlertTitle>{interpolateAll(copy.title, values)}</AlertTitle>
            <AlertDescription>{interpolateAll(copy.description, values)}</AlertDescription>
          </Alert>
        );
      })}
    </div>
  );
}
