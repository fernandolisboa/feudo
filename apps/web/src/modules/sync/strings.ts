const en = {
  consent: {
    overline: "Finances · Step 1 of 3",
    title: "Before connecting a bank",
    topics: [
      {
        heading: "What Feudo reads",
        body: "Feudo reads, through Meu Pluggy, the accounts you connect there: checking and savings accounts, credit cards and investment positions, with their balances and transactions. It does not move money, does not see your bank password and does not read anything you have not connected in Meu Pluggy.",
      },
      {
        heading: "Your credentials",
        body: "Your Meu Pluggy credentials (client id and client secret) are stored encrypted on the server and are never shown again. The account holder's CPF is stored only as an irreversible hash, used to tell your accounts from your partner's.",
      },
      {
        heading: "Who in the household sees it",
        body: 'Accounts you connect are assigned to your active household and labelled "individual account" until you mark them as a joint account. Every member of the household sees the accounts, balances and transactions of what you connect, whatever the label.',
      },
      {
        heading: "What goes to the AI",
        body: "For the analyst reading, Feudo sends Anthropic what it calculated for the household and the household's choices that shape it, never transactions:",
        items: [
          "the month's income, spending, savings rate and fixed cost;",
          "spending by category;",
          "transactions without a category;",
          "earlier months and whether there are entries in another currency;",
          "the reserve, how many months it should cover and where to keep it;",
          "average income and card spending, saved, invested and checking balances, the bank comparison and what each bank would cost;",
          "the criteria weights and the account types the household requires;",
          "the corrections the household made to bank data (what was corrected and the score or answer given, never the text written);",
          "the names of the institutions and, if the household has set one, the date from which its calculations count.",
        ],
        closing:
          "Only when a household member asks for category suggestions, Feudo sends Anthropic the transaction's description as the bank wrote it, its amount and direction; the description may carry a name, a date or part of a document number. The transaction's date, account, bank and document fields never go. Both go through the household's own Anthropic key.",
      },
      {
        heading: "How to stop",
        body: "You can stop at any time: removing your credentials stops synchronization and destroys them immediately; deleting a connection removes its accounts and their transactions. Revoking Feudo's access in Meu Pluggy only stops future syncs: what Feudo has already read stays here until you remove your credentials and delete your connections.",
      },
    ],
    checkbox: "I have read and I authorize Feudo to read the data described above.",
    continue: "Continue",
    readText: "Read the consent text",
    textRegion: "Consent text",
    version: "Consent text version {version}",
  },
  guide: {
    overline: "Finances · Step 2 of 3",
    title: "Set up Meu Pluggy",
    intro:
      "Meu Pluggy is the free personal Open Finance service Feudo reads from. It takes two Pluggy sites: Meu Pluggy, where you connect your banks, and the Pluggy Dashboard, where you get the credentials Feudo asks for next. Both accounts are yours, and Feudo only receives what you connect there.",
    steps: [
      "At Meu Pluggy, create an account with your email and CPF and connect the banks and brokers you want to see in Feudo.",
      "At the Pluggy Dashboard, create a separate account, preferably with the same email. Ignore the 15-day trial notice: it does not apply to personal use.",
      "In the Dashboard, create an application. Its Application tab shows the client id and the client secret.",
      "Inside the application, create a connection with the MeuPluggy connector (not your bank's) and sign in with your Meu Pluggy account. Each bank becomes one connection, and its Item ID is in the connection details.",
    ],
    link: "Open Meu Pluggy",
    dashboardLink: "Open the Pluggy Dashboard",
    continue: "I have my credentials",
    back: "Back",
  },
  form: {
    overline: "Finances · Step 3 of 3",
    title: "Paste your credentials",
    intro:
      "Feudo validates the credentials against Meu Pluggy before saving them. They are stored encrypted and never shown again.",
    guideLink: "Not sure where to find these?",
    clientIdLabel: "Client id",
    clientSecretLabel: "Client secret",
    itemIdLabel: "Item ID of the connection",
    itemIdHelp:
      "The Item ID of one MeuPluggy connection in the Pluggy Dashboard, in the 8-4-4-4-12 format.",
    institutionNameLabel: "Bank name",
    institutionNameHelp:
      "How this connection shows in Feudo, for example Itaú. Left blank, Feudo uses the name Pluggy reports, which is MeuPluggy for every Meu Pluggy connection.",
    submit: "Connect and sync",
    submitting: "Connecting…",
    back: "Back",
    credentialsSaved: "Credentials saved. The {institution} connection syncs again.",
    accountsLink: "See accounts",
  },
  wizard: {
    title: "Connect a bank",
    error: {
      message:
        "Couldn't open the bank connection steps right now. Check your connection and try again.",
      retry: "Try again",
    },
  },
  accounts: {
    overline: "Finances",
    loadError: {
      message: "Couldn't load the accounts right now. Check your connection and try again.",
      retry: "Try again",
    },
    headline: {
      none: "The household has no accounts yet.",
      one: "The household has 1 account.",
      many: "The household has {count} accounts.",
    },
    connectAction: "Connect bank",
    empty: "No account yet. Connect a bank to see balances here.",
    foreignSectionTitle: "Accounts in other currencies",
    foreignNote: "Shown apart and left out of every total.",
    table: {
      account: "Account",
      label: "Label",
      connectedBy: "Connected by",
      updated: "Last update",
      balance: "Balance",
      actions: "Actions",
    },
    pagination: {
      nav: "Account pages",
      status: "Page {page} of {pages} · {total} accounts",
      rowsPerPage: "Rows per page",
      previous: "Previous page",
      next: "Next page",
      page: "Page {page}",
    },
    types: {
      checking: "Checking",
      savings: "Savings",
      credit_card: "Credit card",
      investment: "Investment",
    },
    labels: {
      individual: "Individual account",
      joint: "Joint account",
      shared: "Shared account",
    },
    rowActions: {
      markShared: "Mark as joint or shared",
      editSharing: "Edit sharing",
      markIndividual: "Mark as individual account",
    },
    usedLimit: "Used limit",
    syncFailed: "Last sync failed",
    closed: "Closed on {date}",
    relabelled: "Label updated.",
    sharedSince: "since {date}",
    sharedDialog: {
      kind: "Type",
      people: "Also belongs to",
      since: { joint: "Joint since", shared: "Shared since" },
      submit: "Save",
      submitting: "Saving…",
      cancel: "Cancel",
    },
  },
  freshness: {
    today: "today, {time}",
    yesterday: "yesterday, {time}",
  },
  manualSync: {
    action: "Sync now",
    retry: "Try again",
    pending: "Syncing…",
    remaining: "{remaining} of today's {limit} manual syncs left.",
    remainingOne: "1 of today's {limit} manual syncs left.",
    exhausted: "Your household used today's {limit} manual syncs. The daily sync runs before dawn.",
    done: "Accounts synced.",
    partial: "Some connections did not sync. When there is a reason, it shows in the notice above.",
    failed: "No connection synced. The reason for each shows in the notice above.",
    nothingToSync: "This household has no account to sync.",
    unexpected: "We could not sync now. Try again.",
  },
  repeated: {
    question:
      "{newer} ({newerDetails}) and {older} ({olderDetails}) look like the same account. If they are, it is counting twice.",
    balance: "balance {amount}",
    usedLimit: "{amount} of limit used",
    due: "due {date}",
    same: "It is the same account",
    separate: "They are different accounts",
    pending: "Saving…",
    merged: {
      other:
        "{account}, connected by {person} at {institution}, stayed out of the household. The marks only it had went to the one that stayed. To undo it, {person} uses Count as another account, under Your connections.",
      own: "{account}, in your {institution} connection, stayed out of the household. The marks only it had went to the one that stayed. To undo it, use Count as another account, under Your connections.",
    },
    separated: "Noted: they are different accounts, and each one counts.",
    answeredTitle: "Marked as different accounts",
    answered:
      "{older} ({olderPerson}, {olderInstitution}) and {newer} ({newerPerson}, {newerInstitution})",
    askAgain: "Ask again",
    askAgainFor: "Ask again: {accounts}",
    askingAgain:
      "Done. If they still look like the same account, the question shows again at the top of the page. If the transactions prove they are the same, one of them stops counting at the next update.",
    changed: "These accounts have changed since. Reload the page.",
    failed: "Your answer could not be saved. Try again.",
  },
  syncNotices: {
    staleOne:
      "One account in this household has not been updated for more than 48 hours. Check the connection in Meu Pluggy.",
    staleMany:
      "{count} accounts in this household have not been updated for more than 48 hours. Check the connection in Meu Pluggy.",
    failed: "The last sync of {institution} ({person}) failed: {cause}",
    causes: {
      no_credentials:
        "the Meu Pluggy credentials were removed. Only the person who connected it can save them again, in Connect bank.",
      credentials_unreadable:
        "the saved credentials could not be read. The person who connected it needs to remove them and enter them again.",
      invalid_credentials:
        "Meu Pluggy refused the credentials. The person who connected it needs to remove them and enter them again.",
      reauthorization_required:
        "the authorization in Meu Pluggy expired or was refused by the bank. The person who connected it needs to authorize again at meu.pluggy.ai; if the Item ID changes, that person needs to use Replace Item ID under Your connections.",
      item_not_found:
        "Meu Pluggy no longer finds this connection. The person who connected it needs to make it again in Meu Pluggy and use Replace Item ID under Your connections.",
      provider_unavailable: "Meu Pluggy did not answer. Try again later.",
      listing_too_long: "Meu Pluggy returned too much data to read at once. Try again later.",
      timed_out: "the read did not fit in the time available. Try again.",
      too_slow: "Meu Pluggy took too long to answer. Try again later.",
      failed: "something went wrong while saving the data. Try again.",
    },
  },
  connections: {
    sectionTitle: "Your connections",
    intro: "Connections use your Meu Pluggy credentials. Only you see and manage them.",
    noCredentials: "You have no Meu Pluggy credentials saved.",
    credentialsSaved: "Meu Pluggy credentials saved on {date}.",
    addAction: "Add connection",
    removeCredentialsAction: "Remove credentials",
    deleteAction: "Delete connection",
    deleteActionFor: "Delete connection {institution}",
    renameAction: "Rename",
    renameActionFor: "Rename {institution}",
    replaceItemAction: "Replace Item ID",
    replaceItemActionFor: "Replace Item ID of {institution}",
    moveAction: "Move",
    moveActionFor: "Move {account}",
    accountInHousehold: "In {household}",
    accountUnassigned: "No household: nobody sees this account until you move it to one.",
    accountsCount: "{count} accounts",
    accountsCountOne: "1 account",
    syncedAt: "Synced {date}",
    neverSynced: "Never synced",
    syncStopped: "Sync stopped: credentials removed.",
    syncFailedBecause: "Last sync failed: {cause}",
    empty: "No connection yet.",
    heldOut: {
      other:
        "{account} is already in the household through {person}'s connection and stayed out, so it does not count twice.",
      own: "{account} is already in Feudo through your {institution} connection and stayed out, so it does not count twice.",
    },
    tookOver: {
      other:
        "{account} now counts in place of the same account {person} connected. That one stayed out, so it does not count twice.",
      own: "{account} now counts in place of the same account in your {institution} connection. That one stayed out, so it does not count twice.",
    },
    heldOutWayBack:
      "If it is another account, use Count as another account, under Your connections.",
    looksAlike: {
      other: "{account} looks like the account {person} already connected.",
      own: "{account} looks like the one in your {institution} connection.",
    },
    looksAlikeAnswer: "If it is the same one, it is counting twice: answer the notice in Accounts.",
    accountHeldOut: {
      other: "Out of {household}: it is the account {person} connected at {institution}.",
      own: "Out of {household}: it is the account in your {institution} connection.",
      otherClosed:
        "Out of {household}: it is the account {person} connected at {institution}, closed there.",
      ownClosed:
        "Out of {household}: it is the account in your {institution} connection, closed there.",
      unknown: "Out of {household}, so it does not count twice.",
    },
    countHeldAction: "Count as another account",
    countHeldActionFor: "Count {account} as another account",
    countHeldPending: "Saving…",
    countedHeld: "{account} is counting in the household again.",
    confirmations: {
      leaveOut: "Add anyway, without counting again what this household already has",
      move: "It is another account, move it anyway",
    },
    addDialog: {
      title: "Add a connection",
      description:
        "Paste the Item ID of another MeuPluggy connection from the Pluggy Dashboard. Your saved credentials are reused.",
      itemIdLabel: "Item ID of the connection",
      submit: "Add and sync",
      submitting: "Adding…",
      cancel: "Cancel",
      added: "Connection added.",
    },
    deleteDialog: {
      title: "Delete the {institution} connection?",
      description: [
        "These disappear from the household right away and cannot be brought back: its accounts, the transactions, the categories chosen by hand, the marks (internal transfer, joint account, reserve) and the links.",
        "If you connect the bank again, only the accounts Meu Pluggy still lists and at most the last 12 months of transactions come back. Nothing changes in Meu Pluggy.",
      ],
      confirm: "Delete",
      submitting: "Deleting…",
      cancel: "Cancel",
      deleted: "Connection deleted.",
    },
    renameDialog: {
      title: "Rename the {institution} connection",
      description: "Only the name Feudo shows changes. Nothing changes in Meu Pluggy.",
      label: "Bank name",
      submit: "Save",
      submitting: "Saving…",
      cancel: "Cancel",
      renamed: "Connection renamed.",
    },
    replaceItemDialog: {
      title: "Replace the Item ID of {institution}",
      description:
        "Use this when the connection was made again in Meu Pluggy and got another Item ID. The accounts Feudo recognizes keep their transactions and what you marked.",
      newAccountsGoTo: "New accounts, if any, go to {household}.",
      newAccountsUnassigned: "New accounts, if any, stay without a household until you move them.",
      itemIdLabel: "New Item ID",
      submit: "Replace and sync",
      submitting: "Replacing…",
      cancel: "Cancel",
      replaced: "Item ID replaced.",
      closed: "Feudo closed {list}.",
      arrived: "Feudo added {list}, without reserve and joint-account marks.",
      counts: {
        account: "{count} account",
        accounts: "{count} accounts",
        investment: "{count} investment",
        investments: "{count} investments",
        and: " and ",
      },
    },
    moveDialog: {
      title: "Move {account} to another household",
      description:
        "Its balance and transaction history go with it, including internal-transfer marks and categories chosen by hand, except ones the source household created for itself. Categorization rules don't: the other household's own rules apply there. Accounts this connection lists later go to the same household.",
      label: "Household",
      submit: "Move",
      submitting: "Moving…",
      cancel: "Cancel",
      moved: "Account moved.",
    },
    removeCredentialsDialog: {
      title: "Remove your Meu Pluggy credentials?",
      description:
        "Synchronization stops and the credentials are destroyed immediately. Accounts stay as they are until you delete their connections.",
      confirm: "Remove",
      submitting: "Removing…",
      cancel: "Cancel",
      removed: "Credentials removed.",
    },
  },
  errors: {
    invalidDate: "Choose a date from 01/01/2000 up to today.",
    personNotMember: "Someone you picked is no longer in the household. Reload the page.",
    invalidInput: "Check the information and try again.",
    unauthenticated: "Sign in again to continue.",
    consentRequired: "Accept the consent step again before connecting.",
    invalidCredentials: "Meu Pluggy did not accept these credentials.",
    malformedItemId:
      "An Item ID has the format 8-4-4-4-12, using only numbers and letters from A to F.",
    itemNotFound: "No connection with this Item ID was found in your Meu Pluggy account.",
    alreadyConnected: "This connection is already in Feudo.",
    currentItem: "This is already the Item ID of this connection.",
    onAnotherConnection:
      "This Item ID is on the {institution} connection. To keep the history and choices here, delete that connection and use Replace Item ID here with the same Item ID.",
    sameConnection: {
      one: "{accounts} is already in Feudo through the {institution} connection.",
      many: "{accounts} are already in Feudo through the {institution} connection.",
      next: "If it was made again in Meu Pluggy, use Replace Item ID on it, under Your connections: what Feudo recognizes keeps its categories and marks. If not, tick the option below.",
    },
    credentialsSavedBut: "Your credentials were saved.",
    alreadyInHousehold:
      "This account is already in that household through {person}'s connection. Moving it would count it twice. If it is another account, tick the option below.",
    stillLoading:
      "Meu Pluggy is still reading the data of this Item ID. Try again in a few minutes.",
    differentAccounts:
      "These accounts are not the ones in this connection. If it is another bank, use Add connection. If it is the same one, delete this connection and add it again, so nothing counts twice.",
    reauthorizationRequired:
      "The authorization for this connection expired or was refused by the bank. Authorize again at meu.pluggy.ai; if the Item ID changes, use Replace Item ID under Your connections.",
    reauthorizationRequiredPasteHere:
      "The authorization for this connection expired or was refused by the bank. Authorize again at meu.pluggy.ai and, if the Item ID changes, paste the new one here.",
    providerUnavailable: "Meu Pluggy did not answer. Try again in a few minutes.",
    rateLimited:
      "Too many connection attempts. Wait 15 minutes before trying again: every attempt in the meantime restarts the wait.",
    noCredentials: "Save your Meu Pluggy credentials first.",
    credentialsUnreadable:
      "We could not read your saved credentials. Remove them and enter them again.",
    connectionNotFound: "This connection no longer exists.",
    accountNotFound: "This account no longer exists or is not yours to relabel.",
    accountNotHeldOut: "This account is no longer out of the household. Reload the page.",
    accountNotMovable: "This account no longer exists or is not yours to move.",
    notAMember: "You are no longer a member of that household.",
    moveFailed: "We could not move this account. Try again.",
    connectFailed: "We could not save this connection. Try again.",
    requestFailed:
      "The request did not go through. Try again; if it keeps happening, reload the page.",
    misconfigured: "The server is not configured for bank connections yet.",
  },
};

const ptBR = {
  consent: {
    overline: "Finanças · Passo 1 de 3",
    title: "Antes de conectar um banco",
    topics: [
      {
        heading: "O que o Feudo lê",
        body: "O Feudo lê, pelo Meu Pluggy, as contas que você conecta lá: contas correntes e poupanças, cartões de crédito e posições de investimento, com saldos e transações. Ele não movimenta dinheiro, não vê a senha do seu banco e não lê nada que você não tenha conectado no Meu Pluggy.",
      },
      {
        heading: "Suas credenciais",
        body: "Suas credenciais do Meu Pluggy (client id e client secret) ficam guardadas criptografadas no servidor e nunca são exibidas de novo. O CPF do titular é guardado só como um hash irreversível, usado para distinguir suas contas das do seu parceiro ou parceira.",
      },
      {
        heading: "Quem vê na casa",
        body: "As contas que você conecta entram na sua casa ativa com o rótulo “conta individual” até você marcá-las como conta conjunta. Todos os membros da casa veem as contas, os saldos e as transações do que você conectar, qualquer que seja o rótulo.",
      },
      {
        heading: "O que vai para a IA",
        body: "Para a leitura do analista, o Feudo envia à Anthropic o que ele calculou para a casa e as escolhas da casa que entram nesses cálculos, nunca transações:",
        items: [
          "renda, gastos, taxa de poupança e custo fixo do mês;",
          "gasto por categoria;",
          "transações sem categoria;",
          "meses anteriores e se há lançamentos em outra moeda;",
          "a reserva, quantos meses ela deve cobrir e onde guardá-la;",
          "médias de renda e de gasto no cartão, saldo guardado, investido e em conta corrente, a comparação de bancos e quanto cada um custaria;",
          "os pesos dos critérios e os tipos de conta que a casa exige;",
          "as correções que a casa fez nos dados dos bancos (o que foi corrigido e a nota ou resposta dada, nunca o texto escrito);",
          "os nomes das instituições e, se a casa definiu, a data a partir da qual os cálculos contam.",
        ],
        closing:
          "Só quando alguém da casa pede sugestões de categoria, o Feudo envia à Anthropic a descrição da transação como o banco a escreveu, o valor e se é entrada ou saída; a descrição pode trazer um nome, uma data ou parte de um documento. Não vão a data da transação, a conta, o banco nem os campos de documento. As duas coisas usam a chave da Anthropic da própria casa.",
      },
      {
        heading: "Como parar",
        body: "Você pode parar quando quiser: remover suas credenciais interrompe a sincronização e as destrói na hora; excluir uma conexão remove as contas dela, com as transações. Revogar o acesso do Feudo no Meu Pluggy só interrompe as próximas sincronizações: o que o Feudo já leu continua aqui até você remover suas credenciais e excluir suas conexões.",
      },
    ],
    checkbox: "Li e autorizo o Feudo a ler os dados descritos acima.",
    continue: "Continuar",
    readText: "Ler o texto de consentimento",
    textRegion: "Texto de consentimento",
    version: "Versão do texto de consentimento: {version}",
  },
  guide: {
    overline: "Finanças · Passo 2 de 3",
    title: "Configure o Meu Pluggy",
    intro:
      "O Meu Pluggy é o serviço gratuito de Open Finance pessoal de onde o Feudo lê seus dados. São dois sites da Pluggy: o Meu Pluggy, onde você conecta seus bancos, e o Pluggy Dashboard, onde você pega as credenciais que o Feudo pede no próximo passo. As duas contas são suas, e o Feudo só recebe o que você conectar lá.",
    steps: [
      "No Meu Pluggy, crie uma conta com seu e-mail e CPF e conecte os bancos e corretoras que você quer ver no Feudo.",
      "No Pluggy Dashboard, crie outra conta, de preferência com o mesmo e-mail. Pode ignorar o aviso de teste de 15 dias: ele não vale para uso pessoal.",
      "No Dashboard, crie uma aplicação. O client id e o client secret ficam na aba Aplicação.",
      "Dentro da aplicação, crie uma conexão com o conector MeuPluggy (não com o do seu banco) e entre com sua conta do Meu Pluggy. Cada banco vira uma conexão, e o Item ID aparece nos detalhes dela.",
    ],
    link: "Abrir o Meu Pluggy",
    dashboardLink: "Abrir o Pluggy Dashboard",
    continue: "Já tenho minhas credenciais",
    back: "Voltar",
  },
  form: {
    overline: "Finanças · Passo 3 de 3",
    title: "Cole suas credenciais",
    intro:
      "O Feudo valida as credenciais no Meu Pluggy antes de salvar. Elas ficam criptografadas e nunca são exibidas de novo.",
    guideLink: "Não sabe onde achar isso?",
    clientIdLabel: "Client id",
    clientSecretLabel: "Client secret",
    itemIdLabel: "Item ID da conexão",
    itemIdHelp: "O Item ID de uma conexão MeuPluggy no Pluggy Dashboard, no formato 8-4-4-4-12.",
    institutionNameLabel: "Nome do banco",
    institutionNameHelp:
      "Como a conexão aparece no Feudo, por exemplo Itaú. Se ficar em branco, o Feudo usa o nome que a Pluggy informa, que é MeuPluggy em todas as conexões do Meu Pluggy.",
    submit: "Conectar e sincronizar",
    submitting: "Conectando…",
    back: "Voltar",
    credentialsSaved: "Credenciais salvas. A conexão {institution} volta a sincronizar.",
    accountsLink: "Ver contas",
  },
  wizard: {
    title: "Conectar banco",
    error: {
      message:
        "Não deu para abrir os passos de conexão agora. Confira sua conexão e tente de novo.",
      retry: "Tentar de novo",
    },
  },
  accounts: {
    overline: "Finanças",
    loadError: {
      message: "Não deu para carregar as contas agora. Confira sua conexão e tente de novo.",
      retry: "Tentar de novo",
    },
    headline: {
      none: "A casa ainda não tem contas.",
      one: "A casa tem 1 conta.",
      many: "A casa tem {count} contas.",
    },
    connectAction: "Conectar banco",
    empty: "Nenhuma conta ainda. Conecte um banco para ver os saldos aqui.",
    foreignSectionTitle: "Contas em outras moedas",
    foreignNote: "Mostradas à parte e fora de qualquer total.",
    table: {
      account: "Conta",
      label: "Rótulo",
      connectedBy: "Conectada por",
      updated: "Atualização",
      balance: "Saldo",
      actions: "Ações",
    },
    pagination: {
      nav: "Páginas de contas",
      status: "Página {page} de {pages} · {total} contas",
      rowsPerPage: "Linhas por página",
      previous: "Página anterior",
      next: "Próxima página",
      page: "Página {page}",
    },
    types: {
      checking: "Conta corrente",
      savings: "Poupança",
      credit_card: "Cartão de crédito",
      investment: "Investimento",
    },
    labels: {
      individual: "Conta individual",
      joint: "Conta conjunta",
      shared: "Conta compartilhada",
    },
    rowActions: {
      markShared: "Marcar como conjunta ou compartilhada",
      editSharing: "Alterar compartilhamento",
      markIndividual: "Marcar como conta individual",
    },
    usedLimit: "Limite usado",
    syncFailed: "Última sincronização falhou",
    closed: "Encerrada em {date}",
    relabelled: "Rótulo atualizado.",
    sharedSince: "desde {date}",
    sharedDialog: {
      kind: "Tipo",
      people: "Também é de",
      since: { joint: "Conjunta desde", shared: "Compartilhada desde" },
      submit: "Salvar",
      submitting: "Salvando…",
      cancel: "Cancelar",
    },
  },
  freshness: {
    today: "hoje, {time}",
    yesterday: "ontem, {time}",
  },
  manualSync: {
    action: "Sincronizar agora",
    retry: "Tentar de novo",
    pending: "Sincronizando…",
    remaining: "Restam {remaining} das {limit} sincronizações manuais de hoje.",
    remainingOne: "Resta 1 das {limit} sincronizações manuais de hoje.",
    exhausted:
      "Sua casa já usou as {limit} sincronizações manuais de hoje. A sincronização diária roda de madrugada.",
    done: "Contas sincronizadas.",
    partial: "Algumas conexões não sincronizaram. Quando há um motivo, ele aparece no aviso acima.",
    failed: "Nenhuma conexão sincronizou. O motivo de cada uma aparece no aviso acima.",
    nothingToSync: "Esta casa não tem contas para sincronizar.",
    unexpected: "Não foi possível sincronizar agora. Tente de novo.",
  },
  repeated: {
    question:
      "{newer} ({newerDetails}) e {older} ({olderDetails}) parecem ser a mesma conta. Se forem, ela está contando duas vezes.",
    balance: "saldo {amount}",
    usedLimit: "limite usado {amount}",
    due: "vence em {date}",
    same: "É a mesma conta",
    separate: "São contas diferentes",
    pending: "Salvando…",
    merged: {
      other:
        "{account}, que {person} conectou em {institution}, ficou fora da casa. As marcações que só ela tinha passaram para a conta que ficou. Para desfazer, {person} usa Contar como outra conta, em Suas conexões.",
      own: "{account}, da sua conexão {institution}, ficou fora da casa. As marcações que só ela tinha passaram para a conta que ficou. Para desfazer, use Contar como outra conta, em Suas conexões.",
    },
    separated: "Anotado: são contas diferentes, e cada uma conta.",
    answeredTitle: "Marcadas como contas diferentes",
    answered:
      "{older} ({olderPerson}, {olderInstitution}) e {newer} ({newerPerson}, {newerInstitution})",
    askAgain: "Perguntar de novo",
    askAgainFor: "Perguntar de novo: {accounts}",
    askingAgain:
      "Pronto. Se elas ainda parecerem a mesma conta, a pergunta volta a aparecer no alto da página. Se as transações provarem que são a mesma, uma delas deixa de contar na próxima atualização.",
    changed: "Essas contas mudaram desde então. Recarregue a página.",
    failed: "Não foi possível salvar sua resposta. Tente de novo.",
  },
  syncNotices: {
    staleOne:
      "Uma conta desta casa está sem atualização há mais de 48 horas. Confira a conexão no Meu Pluggy.",
    staleMany:
      "{count} contas desta casa estão sem atualização há mais de 48 horas. Confira a conexão no Meu Pluggy.",
    failed: "A última sincronização de {institution} ({person}) falhou: {cause}",
    causes: {
      no_credentials:
        "as credenciais do Meu Pluggy foram removidas. Só quem conectou pode salvá-las de novo, em Conectar banco.",
      credentials_unreadable:
        "não foi possível ler as credenciais salvas. Quem conectou precisa removê-las e informá-las de novo.",
      invalid_credentials:
        "o Meu Pluggy recusou as credenciais. Quem conectou precisa removê-las e informá-las de novo.",
      reauthorization_required:
        "a autorização no Meu Pluggy venceu ou foi recusada pelo banco. Quem conectou precisa reautorizar em meu.pluggy.ai; se o Item ID mudar, essa pessoa precisa usar Trocar Item ID em Suas conexões.",
      item_not_found:
        "o Meu Pluggy não encontra mais esta conexão. Quem conectou precisa refazê-la no Meu Pluggy e usar Trocar Item ID em Suas conexões.",
      provider_unavailable: "o Meu Pluggy não respondeu. Tente de novo mais tarde.",
      listing_too_long:
        "o Meu Pluggy devolveu dados demais para ler de uma vez. Tente de novo mais tarde.",
      timed_out: "a leitura não coube no tempo disponível. Tente de novo.",
      too_slow: "o Meu Pluggy demorou demais para responder. Tente de novo mais tarde.",
      failed: "algo deu errado ao salvar os dados. Tente de novo.",
    },
  },
  connections: {
    sectionTitle: "Suas conexões",
    intro: "As conexões usam suas credenciais do Meu Pluggy. Só você as vê e administra.",
    noCredentials: "Você não tem credenciais do Meu Pluggy salvas.",
    credentialsSaved: "Credenciais do Meu Pluggy salvas em {date}.",
    addAction: "Adicionar conexão",
    removeCredentialsAction: "Remover credenciais",
    deleteAction: "Excluir conexão",
    deleteActionFor: "Excluir conexão com {institution}",
    renameAction: "Renomear",
    renameActionFor: "Renomear {institution}",
    replaceItemAction: "Trocar Item ID",
    replaceItemActionFor: "Trocar Item ID de {institution}",
    moveAction: "Mover",
    moveActionFor: "Mover {account}",
    accountInHousehold: "Em {household}",
    accountUnassigned: "Sem casa: ninguém vê esta conta até você movê-la para uma casa.",
    accountsCount: "{count} contas",
    accountsCountOne: "1 conta",
    syncedAt: "Sincronizada em {date}",
    neverSynced: "Nunca sincronizada",
    syncStopped: "Sincronização interrompida: credenciais removidas.",
    syncFailedBecause: "Última sincronização falhou: {cause}",
    empty: "Nenhuma conexão ainda.",
    heldOut: {
      other:
        "{account} já está na casa pela conexão de {person} e ficou fora, para não contar duas vezes.",
      own: "{account} já está no Feudo pela sua conexão {institution} e ficou fora, para não contar duas vezes.",
    },
    tookOver: {
      other:
        "{account} passou a contar no lugar da mesma conta que {person} conectou. Aquela ficou fora, para não contar duas vezes.",
      own: "{account} passou a contar no lugar da mesma conta na sua conexão {institution}. Aquela ficou fora, para não contar duas vezes.",
    },
    heldOutWayBack: "Se for outra conta, use Contar como outra conta, em Suas conexões.",
    looksAlike: {
      other: "{account} parece ser a conta que {person} já conectou.",
      own: "{account} parece ser a da sua conexão {institution}.",
    },
    looksAlikeAnswer:
      "Se for a mesma, está contando duas vezes: responda no aviso que aparece em Contas.",
    accountHeldOut: {
      other: "Fora de {household}: é a conta que {person} conectou em {institution}.",
      own: "Fora de {household}: é a conta da sua conexão {institution}.",
      otherClosed:
        "Fora de {household}: é a conta que {person} conectou em {institution}, que está encerrada.",
      ownClosed: "Fora de {household}: é a conta da sua conexão {institution}, que está encerrada.",
      unknown: "Fora de {household}, para não contar duas vezes.",
    },
    countHeldAction: "Contar como outra conta",
    countHeldActionFor: "Contar como outra conta: {account}",
    countHeldPending: "Salvando…",
    countedHeld: "{account} voltou a contar na casa.",
    confirmations: {
      leaveOut: "Adicionar mesmo assim, sem contar de novo o que esta casa já tem",
      move: "É outra conta, mover mesmo assim",
    },
    addDialog: {
      title: "Adicionar conexão",
      description:
        "Cole o Item ID de outra conexão MeuPluggy do Pluggy Dashboard. Suas credenciais salvas são reaproveitadas.",
      itemIdLabel: "Item ID da conexão",
      submit: "Adicionar e sincronizar",
      submitting: "Adicionando…",
      cancel: "Cancelar",
      added: "Conexão adicionada.",
    },
    deleteDialog: {
      title: "Excluir a conexão com {institution}?",
      description: [
        "Somem da casa na hora, sem como desfazer: as contas dela, as transações, as categorias escolhidas à mão, as marcações (transferência interna, conta conjunta, reserva) e os vínculos.",
        "Se você conectar o banco de novo, voltam só as contas que o Meu Pluggy ainda lista e, no máximo, os últimos 12 meses de transações. Nada muda no Meu Pluggy.",
      ],
      confirm: "Excluir",
      submitting: "Excluindo…",
      cancel: "Cancelar",
      deleted: "Conexão excluída.",
    },
    renameDialog: {
      title: "Renomear a conexão {institution}",
      description: "Muda só o nome que o Feudo mostra. Nada muda no Meu Pluggy.",
      label: "Nome do banco",
      submit: "Salvar",
      submitting: "Salvando…",
      cancel: "Cancelar",
      renamed: "Conexão renomeada.",
    },
    replaceItemDialog: {
      title: "Trocar o Item ID de {institution}",
      description:
        "Use quando a conexão foi refeita no Meu Pluggy e ganhou outro Item ID. As contas que o Feudo reconhecer mantêm as transações e o que você marcou.",
      newAccountsGoTo: "Se vierem contas novas, elas entram em {household}.",
      newAccountsUnassigned: "Se vierem contas novas, elas ficam sem casa até você movê-las.",
      itemIdLabel: "Novo Item ID",
      submit: "Trocar e sincronizar",
      submitting: "Trocando…",
      cancel: "Cancelar",
      replaced: "Item ID trocado.",
      closed: "O Feudo encerrou {list}.",
      arrived: "O Feudo criou {list}, sem as marcações de reserva e de conta conjunta.",
      counts: {
        account: "{count} conta",
        accounts: "{count} contas",
        investment: "{count} investimento",
        investments: "{count} investimentos",
        and: " e ",
      },
    },
    moveDialog: {
      title: "Mover {account} para outra casa",
      description:
        "O saldo e o histórico de transações vão junto, inclusive as marcações de transferência interna e as categorias escolhidas à mão, menos as que a casa de origem criou para si. As regras de categorização não vão: lá valem as regras da outra casa. As contas que essa conexão passar a listar depois também vão para essa casa.",
      label: "Casa",
      submit: "Mover",
      submitting: "Movendo…",
      cancel: "Cancelar",
      moved: "Conta movida.",
    },
    removeCredentialsDialog: {
      title: "Remover suas credenciais do Meu Pluggy?",
      description:
        "A sincronização para e as credenciais são destruídas na hora. As contas continuam como estão até você excluir as conexões.",
      confirm: "Remover",
      submitting: "Removendo…",
      cancel: "Cancelar",
      removed: "Credenciais removidas.",
    },
  },
  errors: {
    invalidDate: "Escolha uma data entre 01/01/2000 e hoje.",
    personNotMember: "Uma das pessoas escolhidas não está mais na casa. Recarregue a página.",
    invalidInput: "Confira os dados informados e tente novamente.",
    unauthenticated: "Entre novamente para continuar.",
    consentRequired: "Aceite o passo de consentimento de novo antes de conectar.",
    invalidCredentials: "O Meu Pluggy não aceitou essas credenciais.",
    malformedItemId: "O Item ID tem o formato 8-4-4-4-12, só com números e letras de A a F.",
    itemNotFound: "Nenhuma conexão com esse Item ID foi encontrada na sua conta do Meu Pluggy.",
    alreadyConnected: "Essa conexão já está no Feudo.",
    currentItem: "Esse já é o Item ID desta conexão.",
    onAnotherConnection:
      "Esse Item ID está na conexão {institution}. Para manter o histórico e as escolhas daqui, exclua aquela conexão e use Trocar Item ID aqui com o mesmo Item ID.",
    sameConnection: {
      one: "{accounts} já está no Feudo pela conexão {institution}.",
      many: "{accounts} já estão no Feudo pela conexão {institution}.",
      next: "Se ela foi refeita no Meu Pluggy, use Trocar Item ID nela, em Suas conexões: o que o Feudo reconhecer mantém categorias e marcações. Se não foi, marque a opção abaixo.",
    },
    credentialsSavedBut: "Suas credenciais foram salvas.",
    alreadyInHousehold:
      "Essa conta já está nessa casa pela conexão de {person}. Movê-la contaria o dinheiro duas vezes. Se for outra conta, marque a opção abaixo.",
    stillLoading:
      "O Meu Pluggy ainda está lendo os dados desse Item ID. Tente de novo em alguns minutos.",
    differentAccounts:
      "Essas contas não são as desta conexão. Se for outro banco, use Adicionar conexão. Se for o mesmo, exclua esta conexão e adicione de novo, para nada contar duas vezes.",
    reauthorizationRequired:
      "A autorização dessa conexão venceu ou foi recusada pelo banco. Reautorize em meu.pluggy.ai; se o Item ID mudar, use Trocar Item ID em Suas conexões.",
    reauthorizationRequiredPasteHere:
      "A autorização dessa conexão venceu ou foi recusada pelo banco. Reautorize em meu.pluggy.ai e, se o Item ID mudar, cole o novo aqui.",
    providerUnavailable: "O Meu Pluggy não respondeu. Tente de novo em alguns minutos.",
    rateLimited:
      "Muitas tentativas de conexão. Espere 15 minutos antes de tentar de novo: cada tentativa nesse meio-tempo recomeça a espera.",
    noCredentials: "Salve suas credenciais do Meu Pluggy primeiro.",
    credentialsUnreadable:
      "Não foi possível ler as credenciais salvas. Remova as credenciais e informe-as de novo.",
    connectionNotFound: "Essa conexão não existe mais.",
    accountNotFound: "Essa conta não existe mais ou não é sua para rotular.",
    accountNotHeldOut: "Essa conta não está mais fora da casa. Recarregue a página.",
    accountNotMovable: "Essa conta não existe mais ou não é sua para mover.",
    notAMember: "Você não faz mais parte dessa casa.",
    moveFailed: "Não foi possível mover essa conta. Tente novamente.",
    connectFailed: "Não foi possível salvar essa conexão. Tente novamente.",
    requestFailed: "O pedido não chegou ao fim. Tente de novo; se continuar, recarregue a página.",
    misconfigured: "O servidor ainda não está configurado para conexões bancárias.",
  },
} satisfies typeof en;

const syncStrings = { en, ptBR };

export const syncStringsByLocale = syncStrings;

export const t = syncStrings.ptBR;

export const MEU_PLUGGY_URL = "https://meu.pluggy.ai";
export const PLUGGY_DASHBOARD_URL = "https://dashboard.pluggy.ai";
