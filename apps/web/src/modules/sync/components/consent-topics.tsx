import { formatIsoDate } from "@/lib/format-date";
import { interpolate } from "@/lib/interpolate";

import { CONSENT_SCOPE_VERSION } from "../consent-text";
import { t } from "../strings";

export function ConsentTopics({ headingLevel }: { headingLevel: "h2" | "h3" }) {
  const Heading = headingLevel;
  const headingClass =
    headingLevel === "h2" ? "section-header-title" : "font-heading text-[15px] font-medium";

  return (
    <div className="flex flex-col gap-5 text-sm leading-relaxed">
      {t.consent.topics.map((topic) => (
        <section key={topic.heading} className="flex flex-col gap-2">
          <Heading className={headingClass}>{topic.heading}</Heading>
          <p>{topic.body}</p>
          {topic.items ? (
            <ul className="flex list-disc flex-col gap-1 pl-5">
              {topic.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : null}
          {topic.closing ? <p>{topic.closing}</p> : null}
        </section>
      ))}
      <p className="text-muted-foreground text-xs">
        {interpolate(t.consent.version, "{version}", formatIsoDate(CONSENT_SCOPE_VERSION))}
      </p>
    </div>
  );
}
