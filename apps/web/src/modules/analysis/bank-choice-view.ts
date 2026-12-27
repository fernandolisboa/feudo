import type { AnalysisInput, BankChoice } from "@feudo/core";

import { bankHref } from "@/modules/banking-intel";

import { interpolateAll } from "@/lib/interpolate";
import { t } from "./strings";

export type BankLinkView = { name: string; href: string; article: string };

export type BankChoiceDetailView = {
  bank: BankLinkView;
  verdict: string;
  reasons: string[];
  counterArgument: string;
  runnerUp: (BankLinkView & { wouldWinIf: string }) | null;
  confirmAtBranch: string[];
};

const FEMININE_BANKS: ReadonlySet<string> = new Set(["caixa", "xp"]);

function bankLink(input: AnalysisInput, id: string): BankLinkView {
  return {
    name: input.bankOptions?.find((option) => option.id === id)?.name ?? id,
    href: bankHref(id),
    article: FEMININE_BANKS.has(id) ? "a" : "o",
  };
}

export function choiceHeadline({ name, article }: BankLinkView): string {
  return interpolateAll(t.choice.headline, { article, bank: name });
}

export function bankChoiceDetailView(
  input: AnalysisInput,
  choice: BankChoice,
): BankChoiceDetailView {
  return {
    bank: bankLink(input, choice.bank),
    verdict: choice.verdict,
    reasons: choice.reasons,
    counterArgument: choice.counterArgument,
    runnerUp:
      choice.runnerUp === null
        ? null
        : { ...bankLink(input, choice.runnerUp.bank), wouldWinIf: choice.runnerUp.wouldWinIf },
    confirmAtBranch: choice.confirmAtBranch,
  };
}
