import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/ui/collapsible";

import { t } from "../strings";
import { ConsentCheckbox } from "./consent-checkbox";
import { ConsentTopics } from "./consent-topics";

export function ConsentStep() {
  return (
    <>
      <Collapsible className="flex flex-col">
        <CollapsibleTrigger className="text-brand hover:text-brand-hover text-sm underline underline-offset-4">
          {t.consent.readText}
        </CollapsibleTrigger>
        <CollapsibleContent
          role="region"
          aria-label={t.consent.textRegion}
          tabIndex={0}
          className="focus-visible:ring-ring/50 border-border max-h-60 overflow-y-auto rounded-md border p-3 outline-none focus-visible:ring-3"
        >
          <ConsentTopics headingLevel="h3" />
        </CollapsibleContent>
      </Collapsible>

      <ConsentCheckbox />
    </>
  );
}
