const en = {
  kinds: {
    overview: "Overview and Accounts",
    transactions: "Transactions",
    categories: "Categories",
    reserve: "Reserve",
    export: "Data export",
    analyses: "Analyses",
    category_suggestions: "Category suggestions (AI)",
    banks: "Our bank, Banks and Criteria",
    arca_summary: "Summary for Arca",
    arca_connection: "Reading by Arca",
  },
  recentAccess: {
    sectionTitle: "Your recent access",
    empty: "No recent access yet.",
    table: {
      kind: "Type",
      when: "When",
    },
    pagination: {
      nav: "Access pages",
      status: "Page {page} of {pages} · latest {total} accesses",
      rowsPerPage: "Rows per page",
      previous: "Previous page",
      next: "Next page",
      page: "Page {page}",
    },
  },
};

const ptBR = {
  kinds: {
    overview: "Visão geral e Contas",
    transactions: "Transações",
    categories: "Categorias",
    reserve: "Reserva",
    export: "Exportação de dados",
    analyses: "Análises",
    category_suggestions: "Sugestões de categoria (IA)",
    banks: "Nosso banco, Bancos e Critérios",
    arca_summary: "Resumo para o Arca",
    arca_connection: "Leitura pelo Arca",
  },
  recentAccess: {
    sectionTitle: "Seus acessos recentes",
    empty: "Nenhum acesso recente.",
    table: {
      kind: "Tipo",
      when: "Quando",
    },
    pagination: {
      nav: "Páginas de acessos",
      status: "Página {page} de {pages} · últimos {total} acessos",
      rowsPerPage: "Linhas por página",
      previous: "Página anterior",
      next: "Próxima página",
      page: "Página {page}",
    },
  },
} satisfies typeof en;

const auditStrings = { en, ptBR };

export const t = auditStrings.ptBR;
