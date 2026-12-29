import { consentScopeText } from "../consent-text";
import { syncStringsByLocale } from "../strings";

export const consentTextByLocale = {
  en: consentScopeText(syncStringsByLocale.en.consent.topics),
  ptBR: consentScopeText(syncStringsByLocale.ptBR.consent.topics),
};
