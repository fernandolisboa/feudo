const en = {
  panel: {
    empty:
      "The first one arrives within a day after the household has a connected bank and a closed month to read. You can also generate one now.",
    tradeOffs: "Trade-offs",
    counterArgument: "Caveat",
    inputsUsed: "Figures used",
    readFull: "See the full reading",
    kinds: {
      monthly: "Monthly reading of {month}",
      on_demand: "Reading requested for {month}",
    },
    generatedAt: "generated on {date}",
    promptVersion: "prompt {version}",
    disclaimer:
      "Written by AI from Feudo's own figures, which it does not change. It is not investment advice.",
    request: "Generate new reading",
    pending: "Generating reading…",
    remaining: "{remaining} of {limit} readings left today",
    remainingOne: "1 of {limit} readings left today",
    exhausted: "The household used today's {limit} readings. Try again tomorrow.",
    inProgress: "A reading is being generated. Reload the page in a minute.",
  },
  analyses: {
    overline: "Our bank",
    overlineWith: "Our bank · {reading}",
    emptyTitle: "No analyst reading yet",
    readingSection: "The month and the reserve",
    readingOnlySection: "Reading",
    banksSection: "Banks",
    earlier: "This is an earlier reading. The household's figures may have changed since.",
    latest: "See the newest",
    history: "Readings",
    current: "shown",
    loadFailed: "Could not load the analyses right now. Check your connection and try again.",
    retry: "Try again",
  },
  choice: {
    overline: "Our bank",
    headline: "For your joint account: {bank}.",
    again: "Analyse again",
    ask: "Ask the AI to analyse",
    noAccounts: "Connect a bank so Feudo can choose with your own figures.",
    connect: "Connect bank",
    noOption:
      "No bank has everything the household requires, so there is nothing for the AI to choose from.",
    seeFilter: "See what is required",
    tooLittleData:
      "There is no complete month since the start of calculations yet. The AI can choose once {month} is over.",
    notYet: "The AI has not chosen a bank for you yet.",
    droppedBank:
      "The last analysis chose {bank}, which no longer meets what the household requires.",
    reasons: "Why it suits you",
    counterArgument: "The best argument against",
    runnerUp: "Second: {bank}",
    confirm: "What to confirm at the branch",
    detailTitle: "The chosen bank: {bank}",
    droppedDetailTitle: "The bank chosen before: {bank}",
    profile: "The household's picture",
    stale: {
      lead: "The analysis you are reading was made before these changes:",
      month: "A new month has closed.",
      options: "The list of banks that can be chosen has changed.",
      weights: "The criteria weights have changed.",
      filter: "What you require of the account has changed.",
      score: "The score or position of some bank has changed.",
      inUse: "The banks you already use have changed.",
      cardCost: "What the card would cost you has changed at some bank.",
      analysisStart: "The date your figures count from has changed.",
    },
    pending: {
      title: "What could change the answer",
      nothing: "Nothing pending.",
      uncategorizedOne: "1 transaction has no category: income and spending may be wrong.",
      uncategorizedMany: "{count} transactions have no category: income and spending may be wrong.",
      categorize: "Categorize",
      viewerNoAccount: "You have no bank account in this household yet.",
      memberNoAccount:
        "{name} has no bank account in this household yet. Only that person can connect it.",
      connect: "Connect bank",
      loadFailed: "Could not load what is pending right now.",
      retry: "Try again",
    },
    loadFailed: "Could not load your bank right now. Check your connection and try again.",
    retry: "Try again",
  },
  outcomes: {
    ok: "New reading ready.",
    noAccounts: "Connect a bank before asking for a reading.",
    beforeStart:
      "The last closed month is before the start of calculations, so there is nothing to read yet. No reading was spent.",
    exhausted: "The household used today's {limit} readings. Try again tomorrow.",
    inProgress: "A reading is already being generated for this household.",
    disabled: "The analyst is turned off at the moment.",
    failed:
      "The analyst could not write a reading this time. The attempt counts toward today's limit.",
    noTime: "There isn't enough time left right now to write a reading. Try again.",
    invalidInput:
      "Feudo could not put the household's figures together for the reading. Nothing was sent and no reading was spent.",
    awaitingTermsOne:
      "The analysis is waiting for {names} to accept the new terms. Just open Feudo and accept.",
    awaitingTermsMany:
      "The analysis is waiting for {names} to accept the new terms. Just open Feudo and accept.",
    awaitingDeletion: "The analysis is waiting for account deletion to finish for {names}.",
    keyRejected:
      "Anthropic refused the household's key. No reading was spent. An owner or admin can check the key in Settings, under AI.",
    noCredit:
      "The household's Anthropic account is out of credit or reached its spend limit. No reading was spent. Sort it out in the Anthropic account and try again.",
    keyCooldown:
      "Anthropic turned the household's key or account away several times in the last hour. Check the key and the account and try again later.",
    settingsLink: "Go to Settings > AI",
  },
  errors: {
    failed: "Could not reach the server. Check your connection and try again.",
  },
  reference: {
    incomeTax: "Income tax on fixed income held {period}",
    periodUpTo: "up to {max} days",
    periodBetween: "{from} to {max} days",
    periodOver: "over {from} days",
    incomeTaxExempt: "Products exempt from income tax",
    incomeTaxExemptValue: "LCI, LCA, LCD, LIG and poupança",
    fgcLimit: "FGC guarantee limit",
    fgcLimitValue: "{amount} per CPF per financial conglomerate",
    fgcoopLimit: "FGCoop guarantee limit",
    fgcoopLimitValue: "{amount} per CPF per cooperative",
  },
  off: {
    title: "The analyst is off",
    explanation:
      "A household owner or admin registers an Anthropic key in Settings, under AI, to turn the analyst on.",
    link: "Open Settings",
  },
  aiSettings: {
    pageTitle: "The household's AI analyst",
    loadError: {
      message:
        "Couldn't load the analyst's settings right now. Check your connection and try again.",
      retry: "Try again",
    },
    sectionTitle: "Analyst's key and models",
    description:
      "Readings are written through your own Anthropic account: the key below, which only an owner or admin can register, change or remove.",
    sends:
      "Each reading sends Anthropic the household's calculated figures and criteria, never transactions. Category suggestions send the description, amount and direction of transactions, only when someone asks.",
    privacyLink: "Read the privacy policy",
    keyLabel: "Anthropic key",
    keyPlaceholder: "sk-ant-...",
    keyHelp: "Never shown again after it is saved; only the last 4 characters stay on screen.",
    currentKey: "Current key: •••• {last4}",
    noKey: "No key registered",
    removeAction: "Remove key",
    removeDialog: {
      title: "Remove the Anthropic key?",
      description:
        'Without a key the household has no analyst: the monthly reading is skipped and "Gerar nova leitura" is turned off until a new key is registered.',
      cancel: "Cancel",
      confirm: "Remove key",
    },
    monthlyFamilyLabel: "Monthly reading",
    onDemandFamilyLabel: 'On-demand reading ("Gerar nova leitura")',
    categorySuggestionFamilyLabel: "Category suggestions",
    familyNames: { haiku: "Haiku", sonnet: "Sonnet", opus: "Opus" },
    save: "Save",
    viewerNote: "Only an owner or admin can change these.",
    providerUnavailable:
      "The analyst is off for this deployment. No key can be registered until it is back.",
    outcomes: {
      saved: "Settings saved.",
      removed: "Key removed.",
      invalidKey: "Anthropic refused this key. Check it and try again.",
      unavailable: "Could not verify the key with Anthropic right now. Try again.",
      notAllowed: "Only an owner or admin can change this.",
      invalidInput: "Check the fields and try again.",
      failed: "Could not save. Check your connection and try again.",
      rateLimited: "Too many key attempts recently. Wait a bit and try again.",
    },
  },
  categorySuggestions: {
    button: "Suggest categories with AI",
    pending: "Asking the AI…",
    disclosure:
      "Sends Anthropic, through the household's key, the description, amount and direction (in or out) of up to {limit} transactions without a suggestion. Nothing is saved until you save it.",
    pendingOne: "1 transaction without a suggestion.",
    pendingMany: "{count} transactions without a suggestion.",
    remaining: "{remaining} of {limit} requests left today",
    remainingOne: "1 of {limit} requests left today",
    outcomes: {
      okOne: "1 suggestion ready. Check it before saving.",
      okMany: "{count} suggestions ready. Check each one before saving.",
      okNone: "The AI had no suggestion for these transactions.",
      nothingToSuggest: "Every transaction here already has a suggestion or was already sent.",
      exhausted: "The household used today's {limit} requests. Try again tomorrow.",
      inProgress: "Suggestions are being prepared. Reload the page in a minute.",
      failed: "The AI could not answer now. Nothing was saved, and this request counts for today.",
      disabled:
        "AI suggestions are off for this household. An owner or admin registers a key in Settings, under AI.",
      noTime: "There was not enough time to ask the AI. Try again.",
      keyRejected:
        "Anthropic refused the household's key. No request was spent. An owner or admin can check the key in Settings, under AI.",
      noCredit:
        "The household's Anthropic account is out of credit or reached its spend limit. No request was spent. Sort it out in the Anthropic account and try again.",
    },
  },
};

const ptBR = {
  panel: {
    empty:
      "A primeira chega em até um dia depois que a casa tiver um banco conectado e um mês fechado para ler. Se preferir, gere uma agora.",
    tradeOffs: "Prós e contras",
    counterArgument: "Ressalva",
    inputsUsed: "Números usados",
    readFull: "Ver a leitura completa",
    kinds: {
      monthly: "Leitura mensal de {month}",
      on_demand: "Leitura pedida sobre {month}",
    },
    generatedAt: "gerada em {date}",
    promptVersion: "prompt {version}",
    disclaimer:
      "Escrita por IA a partir dos números do Feudo, sem alterá-los. Não é recomendação de investimento.",
    request: "Gerar nova leitura",
    pending: "Gerando a leitura…",
    remaining: "Restam {remaining} de {limit} leituras hoje",
    remainingOne: "Resta 1 de {limit} leituras hoje",
    exhausted: "A casa usou as {limit} leituras de hoje. Tente de novo amanhã.",
    inProgress: "Uma leitura está sendo gerada. Recarregue a página em um minuto.",
  },
  analyses: {
    overline: "Nosso banco",
    overlineWith: "Nosso banco · {reading}",
    emptyTitle: "Ainda não há leitura do analista",
    readingSection: "O mês e a reserva",
    readingOnlySection: "Leitura",
    banksSection: "Bancos",
    earlier: "Esta é uma leitura anterior. Os números da casa podem ter mudado desde então.",
    latest: "Ver a mais recente",
    history: "Leituras",
    current: "em exibição",
    loadFailed: "Não deu para carregar as análises agora. Confira sua conexão e tente de novo.",
    retry: "Tentar de novo",
  },
  choice: {
    overline: "Nosso banco",
    headline: "Para a conta conjunta de vocês, {article} {bank}.",
    again: "Analisar de novo",
    ask: "Pedir a análise da IA",
    noAccounts: "Conecte um banco para o Feudo escolher com os números de vocês.",
    connect: "Conectar banco",
    noOption: "Nenhum banco tem tudo o que vocês exigem, então não há entre o que a IA escolher.",
    seeFilter: "Ver o que é exigido",
    tooLittleData:
      "Ainda não há um mês completo desde o início dos cálculos. A IA poderá escolher quando {month} terminar.",
    notYet: "A IA ainda não escolheu um banco para vocês.",
    droppedBank:
      "A última análise indicou {article} {bank}, que não atende mais ao que vocês exigem.",
    reasons: "Por que combina com vocês",
    counterArgument: "O melhor argumento contra",
    runnerUp: "Em segundo, {article} {bank}",
    confirm: "O que confirmar na agência",
    detailTitle: "O banco indicado: {bank}",
    droppedDetailTitle: "O banco indicado antes: {bank}",
    profile: "O retrato da casa",
    stale: {
      lead: "A análise que vocês estão vendo foi feita antes destas mudanças:",
      month: "Um mês novo fechou.",
      options: "Mudou a lista de bancos que podem ser escolhidos.",
      weights: "Os pesos dos critérios mudaram.",
      filter: "O que vocês exigem da conta mudou.",
      score: "A nota ou a posição de algum banco mudou.",
      inUse: "Os bancos que vocês já usam mudaram.",
      cardCost: "Mudou quanto o cartão custaria para vocês em algum banco.",
      analysisStart: "A data a partir da qual os cálculos contam mudou.",
    },
    pending: {
      title: "O que pode mudar a resposta",
      nothing: "Nada pendente.",
      uncategorizedOne: "1 transação sem categoria: a renda e os gastos podem estar errados.",
      uncategorizedMany:
        "{count} transações sem categoria: a renda e os gastos podem estar errados.",
      categorize: "Categorizar",
      viewerNoAccount: "Você ainda não tem nenhuma conta de banco nesta casa.",
      memberNoAccount:
        "{name} ainda não tem nenhuma conta de banco nesta casa. Só essa pessoa pode conectar.",
      connect: "Conectar banco",
      loadFailed: "Não deu para carregar as pendências agora.",
      retry: "Tentar de novo",
    },
    loadFailed:
      "Não deu para carregar o banco de vocês agora. Confira sua conexão e tente de novo.",
    retry: "Tentar de novo",
  },
  outcomes: {
    ok: "Nova leitura pronta.",
    noAccounts: "Conecte um banco antes de pedir uma leitura.",
    beforeStart:
      "O último mês fechado é anterior ao início dos cálculos, então ainda não há o que ler. Nenhuma leitura foi gasta.",
    exhausted: "A casa usou as {limit} leituras de hoje. Tente de novo amanhã.",
    inProgress: "Já tem uma leitura sendo gerada para esta casa.",
    disabled: "O analista está desligado no momento.",
    failed:
      "O analista não conseguiu escrever uma leitura desta vez. A tentativa conta no limite de hoje.",
    noTime: "Não há tempo suficiente agora para escrever uma leitura. Tente de novo.",
    invalidInput:
      "O Feudo não conseguiu reunir os números da casa para a leitura. Nada foi enviado e nenhuma leitura foi gasta.",
    awaitingTermsOne:
      "A análise espera {names} aceitar os termos novos. É só abrir o Feudo e aceitar.",
    awaitingTermsMany:
      "A análise espera {names} aceitarem os termos novos. É só abrir o Feudo e aceitar.",
    awaitingDeletion: "A análise espera a exclusão do cadastro de {names} terminar.",
    keyRejected:
      "A Anthropic recusou a chave da casa. Nenhuma leitura foi gasta. Um responsável ou administrador pode conferir a chave em Configurações, na parte IA.",
    noCredit:
      "A conta da Anthropic da casa está sem crédito ou chegou ao limite de gastos. Nenhuma leitura foi gasta. Resolva isso na conta da Anthropic e tente de novo.",
    keyCooldown:
      "A Anthropic recusou a chave ou a conta da casa várias vezes na última hora. Confira a chave e a conta e tente de novo mais tarde.",
    settingsLink: "Ir para Configurações > IA",
  },
  errors: {
    failed: "Não deu para falar com o servidor. Confira sua conexão e tente de novo.",
  },
  reference: {
    incomeTax: "IR sobre renda fixa com aplicação de {period}",
    periodUpTo: "até {max} dias",
    periodBetween: "{from} a {max} dias",
    periodOver: "mais de {from} dias",
    incomeTaxExempt: "Produtos isentos de IR",
    incomeTaxExemptValue: "LCI, LCA, LCD, LIG e poupança",
    fgcLimit: "Limite da garantia do FGC",
    fgcLimitValue: "{amount} por CPF por conglomerado financeiro",
    fgcoopLimit: "Limite da garantia do FGCoop",
    fgcoopLimitValue: "{amount} por CPF por cooperativa",
  },
  off: {
    title: "O analista está desativado",
    explanation:
      "Um responsável ou administrador registra uma chave da Anthropic em Configurações, na parte IA, para ativar o analista.",
    link: "Ir para Configurações",
  },
  aiSettings: {
    pageTitle: "O analista de vocês",
    loadError: {
      message:
        "Não deu para carregar os ajustes do analista agora. Confira sua conexão e tente de novo.",
      retry: "Tentar de novo",
    },
    sectionTitle: "Chave e modelos do analista",
    description:
      "As leituras são escritas com a sua própria conta da Anthropic: a chave abaixo, que só um responsável ou administrador pode registrar, alterar ou remover.",
    sends:
      "Cada leitura envia à Anthropic os números calculados e os critérios da casa, nunca transações. As sugestões de categoria enviam a descrição, o valor e se é entrada ou saída das transações, só quando alguém pede.",
    privacyLink: "Ler a política de privacidade",
    keyLabel: "Chave da Anthropic",
    keyPlaceholder: "sk-ant-...",
    keyHelp: "Não é mostrada de novo depois de salva; só os últimos 4 caracteres ficam na tela.",
    currentKey: "Chave atual: •••• {last4}",
    noKey: "Nenhuma chave registrada",
    removeAction: "Remover chave",
    removeDialog: {
      title: "Remover a chave da Anthropic?",
      description:
        'Sem uma chave a casa fica sem analista: a leitura mensal é pulada e "Gerar nova leitura" fica desligado até que uma chave nova seja registrada.',
      cancel: "Cancelar",
      confirm: "Remover chave",
    },
    monthlyFamilyLabel: "Leitura mensal",
    onDemandFamilyLabel: 'Leitura sob demanda ("Gerar nova leitura")',
    categorySuggestionFamilyLabel: "Sugestões de categoria",
    familyNames: { haiku: "Haiku", sonnet: "Sonnet", opus: "Opus" },
    save: "Salvar",
    viewerNote: "Só um responsável ou administrador pode alterar isto.",
    providerUnavailable:
      "O analista está desativado neste ambiente. Nenhuma chave pode ser registrada até ele voltar.",
    outcomes: {
      saved: "Configurações salvas.",
      removed: "Chave removida.",
      invalidKey: "A Anthropic recusou esta chave. Confira e tente de novo.",
      unavailable: "Não deu para verificar a chave com a Anthropic agora. Tente de novo.",
      notAllowed: "Só um responsável ou administrador pode alterar isto.",
      invalidInput: "Confira os campos e tente de novo.",
      failed: "Não deu para salvar. Confira sua conexão e tente de novo.",
      rateLimited: "Muitas tentativas de chave recentes. Espere um pouco e tente de novo.",
    },
  },
  categorySuggestions: {
    button: "Sugerir categorias com IA",
    pending: "Pedindo sugestões à IA…",
    disclosure:
      "Envia à Anthropic, pela chave da casa, a descrição, o valor e se é entrada ou saída de até {limit} transações sem sugestão. Nada é salvo sem você confirmar.",
    pendingOne: "1 transação sem sugestão.",
    pendingMany: "{count} transações sem sugestão.",
    remaining: "Restam {remaining} de {limit} pedidos hoje",
    remainingOne: "Resta 1 de {limit} pedidos hoje",
    outcomes: {
      okOne: "1 sugestão pronta. Confira antes de salvar.",
      okMany: "{count} sugestões prontas. Confira cada uma antes de salvar.",
      okNone: "A IA não teve sugestão para estas transações.",
      nothingToSuggest: "Todas as transações daqui já têm sugestão ou já foram enviadas.",
      exhausted: "A casa já usou os {limit} pedidos de hoje. Tente amanhã.",
      inProgress: "As sugestões estão sendo preparadas. Recarregue a página em um minuto.",
      failed: "A IA não conseguiu responder agora. Nada foi salvo, e o pedido conta para hoje.",
      disabled:
        "As sugestões por IA estão desligadas nesta casa. Um responsável ou administrador registra a chave em Configurações, na parte IA.",
      noTime: "Não deu tempo de pedir à IA. Tente de novo.",
      keyRejected:
        "A Anthropic recusou a chave da casa. Nenhum pedido foi gasto. Um responsável ou administrador pode conferir a chave em Configurações, na parte IA.",
      noCredit:
        "A conta da Anthropic da casa está sem crédito ou chegou ao limite de gastos. Nenhum pedido foi gasto. Resolva isso na conta da Anthropic e tente de novo.",
    },
  },
} satisfies typeof en;

const analysisStrings = { en, ptBR };

export const t = analysisStrings.ptBR;
