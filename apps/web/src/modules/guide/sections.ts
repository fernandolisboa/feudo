import { interpolate } from "@/lib/interpolate";

import { ROUTES } from "@/lib/routes";
import { t } from "./strings";

type Topic = { title: string; body: string };
type SectionCopy = { title: string; topics: readonly Topic[] };
type LinkedSectionCopy = SectionCopy & { screen: string };

export type GuideSection = {
  id: string;
  title: string;
  topics: readonly Topic[];
  link: { label: string; href: string } | null;
};

function linked(id: string, copy: LinkedSectionCopy, href: string): GuideSection {
  return {
    id,
    title: copy.title,
    topics: copy.topics,
    link: { label: interpolate(t.goTo, "{screen}", copy.screen), href },
  };
}

function unlinked(id: string, copy: SectionCopy): GuideSection {
  return { id, title: copy.title, topics: copy.topics, link: null };
}

export const MEU_PLUGGY_SECTION_ID = "meu-pluggy";

export const MEU_PLUGGY_GUIDE_HREF = `${ROUTES.guide}#${MEU_PLUGGY_SECTION_ID}`;

export const GUIDE_SECTIONS: readonly GuideSection[] = [
  linked("primeiros-passos", t.sections.firstSteps, ROUTES.settings),
  linked(MEU_PLUGGY_SECTION_ID, t.sections.meuPluggy, ROUTES.connectBank),
  linked("nosso-banco", t.sections.choice, ROUTES.home),
  linked("contas-e-casas", t.sections.accounts, ROUTES.accounts),
  linked("sincronizacao", t.sections.sync, ROUTES.accounts),
  linked("transacoes", t.sections.transactions, ROUTES.transactions),
  linked("categorias", t.sections.categories, ROUTES.categories),
  linked("visao-geral", t.sections.overview, ROUTES.finances),
  linked("reserva", t.sections.reserve, ROUTES.reserve),
  linked("bancos", t.sections.banks, ROUTES.banks),
  unlinked("privacidade", t.sections.privacy),
  unlinked("perguntas-frequentes", t.sections.faq),
];
