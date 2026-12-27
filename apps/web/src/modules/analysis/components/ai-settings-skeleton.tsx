import { Skeleton } from "@/ui/skeleton";

export function AiSettingsSkeleton() {
  return (
    <div className="flex max-w-prose flex-col gap-3">
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-9 w-full max-w-sm" />
      <Skeleton className="h-9 w-40" />
    </div>
  );
}
