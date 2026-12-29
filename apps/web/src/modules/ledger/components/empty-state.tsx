import type { ReactNode } from "react";

export function EmptyState({ body, action }: { body: string; action: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="font-heading text-[18px]">{body}</p>
      {action}
    </div>
  );
}
