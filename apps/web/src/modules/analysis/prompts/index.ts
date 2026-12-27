import type { AnalysisInput } from "@feudo/core";

import { ANALYST_V3_SYSTEM, ANALYST_V3_VERSION, renderAnalystV3User } from "./analyst-v3";
import { renderCategorySuggesterV1User } from "./category-suggester-v1";
import {
  CATEGORY_SUGGESTER_V2_SYSTEM,
  CATEGORY_SUGGESTER_V2_VERSION,
} from "./category-suggester-v2";

export type AnalystPrompt = {
  version: string;
  system: string;
  renderUser: (input: AnalysisInput, correction: string | null) => string;
};

export const CURRENT_ANALYST_PROMPT: AnalystPrompt = {
  version: ANALYST_V3_VERSION,
  system: ANALYST_V3_SYSTEM,
  renderUser: renderAnalystV3User,
};

export type CategorySuggesterPrompt = {
  version: string;
  system: string;
  renderUser: typeof renderCategorySuggesterV1User;
};

export const CURRENT_CATEGORY_SUGGESTER_PROMPT: CategorySuggesterPrompt = {
  version: CATEGORY_SUGGESTER_V2_VERSION,
  system: CATEGORY_SUGGESTER_V2_SYSTEM,
  renderUser: renderCategorySuggesterV1User,
};

export {
  categorySuggestionAnswerSchema,
  categorySuggestionOutputSchema,
} from "./category-suggester-v1";
