const en = {
  page: {
    title: "Access, export and deletion",
    sectionError: {
      message: "Couldn't load this part right now. Check your connection and try again.",
      retry: "Try again",
    },
  },
  exportData: {
    sectionTitle: "Your data",
    description:
      "Download a JSON file with your sign-up details, your sign-in sessions, the households you belong to, your bank connections, accounts, transactions, your own categorizations and marks, your access log and your tutorial preferences.",
    scope:
      "It never includes another member's data, your Meu Pluggy credentials or CPF codes, and it is limited to 3 downloads every 24 hours.",
    recordedHere: "Each download shows up in Your recent access, on this screen.",
    recordedInSettings: "Each download shows up in Your recent access, in Settings, under Privacy.",
    privacyLink: "Privacy policy",
    action: "Download my data",
    limitReached: "You already downloaded your data 3 times in the last 24 hours. Try again later.",
  },
  arcaSummary: {
    sectionTitle: "Summary for Arca",
    description:
      "Arca is a separate app for planning a move abroad. Download a JSON file to open there, with the balances of your accounts and investments in this household (each with its name and bank) and your average monthly income by type.",
    scope:
      "It leaves out transactions, descriptions, CPF numbers and other members' accounts. A joint account you connected goes in whole, including what someone else deposited. The limit is 10 downloads every 24 hours.",
    recorded: "Each download shows up in Your recent access, on this screen.",
    action: "Download summary for Arca",
    limitReached:
      "You already downloaded the summary 10 times in the last 24 hours. Try again later.",
  },
  arcaScopes: {
    "arca.balances": "Checking and savings balances",
    "arca.investments": "Investments",
    "arca.income": "Average monthly income",
    "arca.names": "Names of the banks and accounts",
  },
  arcaConsent: {
    pageTitle: "Authorize access",
    title: "{app} wants to read your data",
    household: "Household: {household}",
    account: "Account: {name} ({email})",
    severalHouseholds:
      "This is the household open now. To connect another one, switch households in Feudo and start again from {app}.",
    included:
      "Only the accounts you connected are included. A joint account goes in whole, including what someone else deposited.",
    scopesLabel: "What {app} may read",
    always:
      "These always go along: an account identifier, currency, date of the reading, product type and whether the account is joint.",
    duration:
      "Access lasts up to 12 months. You can disconnect at any time in Settings, under Privacy.",
    authorize: "Authorize",
    refuse: "Don't authorize",
    expiredTitle: "Request expired",
    expired: "This connection request expired. Go back to Arca and tap Connect to Feudo again.",
    noData: "Check balances, investments or income to authorize.",
    householdChanged: "The open household changed. Check the household above before authorizing.",
    rateLimited: "Too many attempts. Try again in a moment.",
    failed: "We couldn't finish. Try again.",
  },
  arcaConnection: {
    sectionTitle: "Arca connection",
    notConnected: "The connection starts in Arca: tap Connect to Feudo there.",
    household: "Household",
    scopes: "What {app} may read",
    connectedOn: "Connected on",
    validUntil: "Valid until",
    lastRead: "Last read",
    neverRead: "None yet",
    disconnect: "Disconnect",
    disconnected: "{app} disconnected.",
    failed: "We couldn't disconnect. Try again.",
    dialog: {
      title: "Disconnect {app}?",
      description: "{app} loses access right away. To connect again, start from {app}.",
      confirm: "Disconnect",
      cancel: "Keep connected",
    },
  },
  deleteAccount: {
    sectionTitle: "Delete your account",
    description:
      "Your account is hidden and you are signed out of every device right away, and your Meu Pluggy credentials are destroyed at once. For 7 days you can still cancel by signing in again; after that your account, your bank connections and their transactions are erased from every household you belong to.",
    action: "Delete my account",
    dialog: {
      title: "Delete your account?",
      description:
        "Until {date} you can cancel by signing in again. If you cancel, you will need to enter your Meu Pluggy credentials again.",
      households: "What changes in each household",
      noHouseholds: "You are not in any household, so no household loses data.",
      confirm: "Delete my account",
      cancel: "Keep my account",
    },
    household: {
      losesMonths: "{household} loses the transactions of {months}.",
      losesAccountsOnly:
        "{household} loses the accounts you connected, which have no transactions.",
      losesNothing: "{household} has no account of yours, so it loses no data.",
      successor: "{name} becomes the owner.",
      deleted: "You are the only member, so the household is erased too.",
      alreadyPending:
        "{household} is already scheduled for deletion and is erased with your account, since nobody else can restore it.",
      membersTold: "The other members get an email saying which months lose data.",
    },
  },
  pending: {
    title: "Account deletion scheduled",
    subtitle: "Your account will be erased on {date}.",
    signedOutSubtitle: "Your request was received.",
    signedOutBody:
      "Your account will be erased in 7 days. To cancel, sign in again before then. Your Meu Pluggy credentials were already destroyed.",
    body: "Until then you can cancel. Your account comes back as it was, except for the Meu Pluggy credentials, which were destroyed and must be entered again to resume syncing.",
    cancel: "Cancel deletion",
    signOut: "Sign out",
    signIn: "Sign in",
  },
  months: {
    range: "{from} to {to}",
    and: " and ",
  },
  requestedEmail: {
    subject: "Your Feudo account will be erased on {date}",
    text: "We received your request to delete your Feudo account. On {date} it is erased for good, together with the bank connections you made and their transactions. Your Meu Pluggy credentials were already destroyed and you were signed out of every device.\n\nChanged your mind? Sign in before {date} and cancel: {url}\n\nIf you didn't ask for this, sign in now and cancel.",
    html: '<p>We received your request to delete your Feudo account. On {date} it is erased for good, together with the bank connections you made and their transactions. Your Meu Pluggy credentials were already destroyed and you were signed out of every device.</p><p>Changed your mind? <a href="{url}">Sign in before {date} and cancel</a>.</p><p>If you didn\'t ask for this, sign in now and cancel.</p>',
  },
  memberEmail: {
    subject: "{name} is leaving the {household} household on Feudo",
    text: "{name} asked to delete their Feudo account. {summary}\n\nUntil then, {name} can still cancel the deletion.",
    html: "<p>{name} asked to delete their Feudo account. {summary}</p><p>Until then, {name} can still cancel the deletion.</p>",
    losesMonths:
      "On {date}, the bank accounts {name} connected leave {household}, and with them the transactions of {months}.",
    losesAccountsOnly:
      "On {date}, the bank accounts {name} connected leave {household}. They have no transactions, so no month loses data.",
    losesNothing:
      "{name} connected no bank account to {household}, so no month loses data when the account is erased on {date}.",
    successor: "{successor} becomes the owner of the household.",
  },
  errors: {
    unauthenticated: "Sign in again to continue.",
    requestFailed: "We couldn't schedule the deletion. Try again.",
    cancelFailed: "We couldn't cancel the deletion. Try again.",
    signOutFailed: "We couldn't sign you out. Try again.",
    notPending: "This account is no longer scheduled for deletion.",
  },
};

const ptBR = {
  page: {
    title: "Acessos, exportação e exclusão",
    sectionError: {
      message: "Não deu para carregar esta parte agora. Confira sua conexão e tente de novo.",
      retry: "Tentar de novo",
    },
  },
  exportData: {
    sectionTitle: "Seus dados",
    description:
      "Baixe um arquivo JSON com seu cadastro, suas sessões de acesso, as casas de que você participa, suas conexões bancárias, contas, transações, suas próprias categorizações e marcações, seu histórico de acessos e suas preferências de tutorial.",
    scope:
      "Ele nunca inclui dados de outro membro, suas credenciais do Meu Pluggy ou números de CPF, e é limitado a 3 downloads a cada 24 horas.",
    recordedHere: "Cada download aparece em Seus acessos recentes, nesta tela.",
    recordedInSettings:
      "Cada download aparece em Seus acessos recentes, em Configurações, na parte Privacidade.",
    privacyLink: "Política de privacidade",
    action: "Baixar meus dados",
    limitReached:
      "Você já baixou seus dados 3 vezes nas últimas 24 horas. Tente de novo mais tarde.",
  },
  arcaSummary: {
    sectionTitle: "Resumo para o Arca",
    description:
      "O Arca é um aplicativo separado, para planejar uma mudança de país. Baixe um arquivo JSON para abrir nele, com os saldos das suas contas e investimentos nesta casa (com o nome e o banco de cada um) e a média mensal da sua renda por tipo.",
    scope:
      "Ficam de fora as transações, as descrições, os números de CPF e as contas de outros membros. Uma conta conjunta que você conectou vai inteira, inclusive o que outra pessoa depositou. O limite é de 10 downloads a cada 24 horas.",
    recorded: "Cada download aparece em Seus acessos recentes, nesta tela.",
    action: "Baixar resumo para o Arca",
    limitReached:
      "Você já baixou o resumo 10 vezes nas últimas 24 horas. Tente de novo mais tarde.",
  },
  arcaScopes: {
    "arca.balances": "Saldos de conta e poupança",
    "arca.investments": "Investimentos",
    "arca.income": "Renda média mensal",
    "arca.names": "Nomes dos bancos e das contas",
  },
  arcaConsent: {
    pageTitle: "Autorizar acesso",
    title: "O {app} quer ler seus dados",
    household: "Casa: {household}",
    account: "Conta: {name} ({email})",
    severalHouseholds:
      "Esta é a casa aberta agora. Para conectar outra, troque de casa no Feudo e comece de novo pelo {app}.",
    included:
      "Só entram as contas que você conectou. Uma conta conjunta vai inteira, inclusive o que outra pessoa depositou.",
    scopesLabel: "O que o {app} pode ler",
    always:
      "Sempre vão junto: um identificador da conta, moeda, data da leitura, tipo de produto e se a conta é conjunta.",
    duration:
      "O acesso vale por até 12 meses. Você pode desconectar quando quiser em Configurações, na parte Privacidade.",
    authorize: "Autorizar",
    refuse: "Não autorizar",
    expiredTitle: "Pedido expirado",
    expired: "Este pedido de conexão expirou. Volte ao Arca e toque em Conectar ao Feudo de novo.",
    noData: "Marque saldos, investimentos ou renda para autorizar.",
    householdChanged: "A casa aberta mudou. Confira a casa acima antes de autorizar.",
    rateLimited: "Muitas tentativas. Tente novamente em instantes.",
    failed: "Não deu para concluir. Tente de novo.",
  },
  arcaConnection: {
    sectionTitle: "Conexão com o Arca",
    notConnected: "A conexão começa no Arca: toque em Conectar ao Feudo por lá.",
    household: "Casa",
    scopes: "O que o {app} pode ler",
    connectedOn: "Conectado em",
    validUntil: "Vale até",
    lastRead: "Última leitura",
    neverRead: "Nenhuma ainda",
    disconnect: "Desconectar",
    disconnected: "{app} desconectado.",
    failed: "Não deu para desconectar. Tente de novo.",
    dialog: {
      title: "Desconectar o {app}?",
      description: "O {app} perde o acesso na hora. Para conectar de novo, comece pelo {app}.",
      confirm: "Desconectar",
      cancel: "Manter conectado",
    },
  },
  deleteAccount: {
    sectionTitle: "Excluir seu cadastro",
    description:
      "Seu cadastro fica oculto e você sai de todos os aparelhos na hora, e suas credenciais do Meu Pluggy são destruídas imediatamente. Durante 7 dias, você ainda pode cancelar entrando de novo; depois disso, seu cadastro, suas conexões bancárias e as transações delas são apagadas de todas as casas de que você participa.",
    action: "Excluir meu cadastro",
    dialog: {
      title: "Excluir seu cadastro?",
      description:
        "Até {date}, você pode cancelar entrando de novo. Se cancelar, vai precisar informar outra vez suas credenciais do Meu Pluggy.",
      households: "O que muda em cada casa",
      noHouseholds: "Você não está em nenhuma casa, então nenhuma casa perde dados.",
      confirm: "Excluir meu cadastro",
      cancel: "Manter meu cadastro",
    },
    household: {
      losesMonths: "{household} perde as transações de {months}.",
      losesAccountsOnly: "{household} perde as contas que você conectou, que não têm transações.",
      losesNothing: "{household} não tem contas suas, então não perde dados.",
      successor: "{name} passa a ser o responsável.",
      deleted: "Você é o único membro, então a casa também é apagada.",
      alreadyPending:
        "{household} já está com exclusão agendada e é apagada junto com seu cadastro, já que ninguém mais pode restaurá-la.",
      membersTold: "Os outros membros recebem um e-mail dizendo quais meses perdem dados.",
    },
  },
  pending: {
    title: "Exclusão do cadastro agendada",
    subtitle: "Seu cadastro será apagado em {date}.",
    signedOutSubtitle: "Recebemos seu pedido.",
    signedOutBody:
      "Seu cadastro será apagado em 7 dias. Para cancelar, entre de novo antes disso. Suas credenciais do Meu Pluggy já foram destruídas.",
    body: "Até lá, você pode cancelar. Seu cadastro volta como estava, menos as credenciais do Meu Pluggy, que foram destruídas e precisam ser informadas de novo para voltar a sincronizar.",
    cancel: "Cancelar exclusão",
    signOut: "Sair",
    signIn: "Entrar",
  },
  months: {
    range: "{from} a {to}",
    and: " e ",
  },
  requestedEmail: {
    subject: "Seu cadastro no Feudo será apagado em {date}",
    text: "Recebemos seu pedido para excluir seu cadastro no Feudo. Em {date}, ele é apagado de vez, junto com as conexões bancárias que você fez e as transações delas. Suas credenciais do Meu Pluggy já foram destruídas e você saiu de todos os aparelhos.\n\nMudou de ideia? Entre antes de {date} e cancele: {url}\n\nSe não foi você que pediu, entre agora e cancele.",
    html: '<p>Recebemos seu pedido para excluir seu cadastro no Feudo. Em {date}, ele é apagado de vez, junto com as conexões bancárias que você fez e as transações delas. Suas credenciais do Meu Pluggy já foram destruídas e você saiu de todos os aparelhos.</p><p>Mudou de ideia? <a href="{url}">Entre antes de {date} e cancele</a>.</p><p>Se não foi você que pediu, entre agora e cancele.</p>',
  },
  memberEmail: {
    subject: "{name} vai sair da casa {household} no Feudo",
    text: "{name} pediu para excluir o cadastro no Feudo. {summary}\n\nAté lá, {name} ainda pode cancelar a exclusão.",
    html: "<p>{name} pediu para excluir o cadastro no Feudo. {summary}</p><p>Até lá, {name} ainda pode cancelar a exclusão.</p>",
    losesMonths:
      "Em {date}, as contas bancárias que {name} conectou saem da casa {household}, e com elas as transações de {months}.",
    losesAccountsOnly:
      "Em {date}, as contas bancárias que {name} conectou saem da casa {household}. Elas não têm transações, então nenhum mês perde dados.",
    losesNothing:
      "{name} não conectou contas bancárias à casa {household}, então nenhum mês perde dados quando o cadastro for apagado, em {date}.",
    successor: "{successor} passa a ser o responsável pela casa.",
  },
  errors: {
    unauthenticated: "Entre novamente para continuar.",
    requestFailed: "Não foi possível agendar a exclusão. Tente novamente.",
    cancelFailed: "Não foi possível cancelar a exclusão. Tente novamente.",
    signOutFailed: "Não foi possível sair. Tente novamente.",
    notPending: "Este cadastro não está mais agendado para exclusão.",
  },
} satisfies typeof en;

const privacyStrings = { en, ptBR };

export const t = privacyStrings.ptBR;
