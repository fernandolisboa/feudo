import { Check } from "lucide-react";

import type { WaiverView } from "../card-cost-view";
import { t } from "../strings";

export function WaiverList({ waivers }: { waivers: WaiverView[] }) {
  return (
    <ul className="flex flex-col gap-1 text-[13px] tabular-nums">
      {waivers.map((waiver) => (
        <li key={waiver.text} className="flex flex-col">
          <span className={waiver.applies ? "text-brand inline-flex items-start gap-1" : undefined}>
            {waiver.applies ? (
              <>
                <Check aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                <span className="sr-only">{t.cardCost.waiver.applies}: </span>
              </>
            ) : null}
            {waiver.text}
          </span>
          {waiver.note ? (
            <span className="text-muted-foreground text-[12px]">{waiver.note}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
