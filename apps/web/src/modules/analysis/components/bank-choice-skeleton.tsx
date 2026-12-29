import { Skeleton } from "@/ui/skeleton";

const TILE_KEYS = ["income", "card", "saved", "checking"] as const;
const LINE_KEYS = ["first", "second", "third", "fourth"] as const;

export function BankChoiceSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 pb-5">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-8 w-96 max-w-full" />
      </div>
      <div className="flex max-w-[68ch] flex-col gap-3">
        {LINE_KEYS.map((key) => (
          <Skeleton key={key} className="h-4 w-full" />
        ))}
      </div>
      <div className="@container">
        <div className="bg-border grid grid-cols-2 gap-px overflow-hidden rounded-lg border @3xl:grid-cols-4">
          {TILE_KEYS.map((key) => (
            <div key={key} className="bg-card flex flex-col gap-2 p-2.5 sm:p-4">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-7 w-28 max-w-full" />
              <Skeleton className="h-3 w-20" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
