const en = {
  overline: "Help",
  title: "How to use Feudo",
  intro:
    "What each screen does and the steps nobody can guess on their own. If you are just getting started, begin with the first two sections.",
  tocLabel: "On this page",
  goTo: "Go to {screen}",
  sections: {
    choice: {
      title: "Our bank",
      screen: "Our bank",
      topics: [
        {
          title: "The bank for your joint account",
          body: "Our bank is the first screen, with four parts: Recommendation, Banks, Criteria and Analyses. In Recommendation, the AI chooses, among the banks with everything your household requires, including ones you already use, the one that suits you, and says why, the best argument against, the second place and what to confirm at the branch. It works from figures Feudo calculated and your household's choices: it does no maths and invents no value. The choice is a starting point, and you decide.",
        },
        {
          title: "Asking for the analysis",
          body: "Nothing is sent to the AI just by opening the screen. Ask with Ask the AI to analyse, or wait for the monthly reading; each request counts in the household's three readings a day. The household needs an Anthropic key, registered in Settings, under AI. When a month closes or what the choice rests on changes, the screen says so.",
        },
        {
          title: "What can change the answer",
          body: "At the foot of the screen are transactions without a category, members who have no bank account in the household yet (only the person can connect their own) and banks Feudo did not recognize.",
        },
        {
          title: "Analyst's reading",
          body: "An AI analyst writes a reading of the last closed month, the reserve and the bank comparison, from the figures Feudo already shows and your household's choices. Analyses, a part of Our bank, shows the whole reading with its trade-offs, the figures it used and the earlier readings; the bank it chose appears under Recommendation. A new reading arrives at the start of each month; Generate new reading asks for one now, up to three a day for the whole household. It does not change any number and is not investment advice.",
        },
      ],
    },
    firstSteps: {
      title: "First steps",
      screen: "Settings",
      topics: [
        {
          title: "Create a household or accept an invite",
          body: "After you confirm your email, Feudo asks you to create a household or to join one you were invited to. The household is where you and the people who share your finances follow the money together.",
        },
        {
          title: "Invite your partner",
          body: "In Settings, under People, the owner and the admins invite people by email. The invite expires in 24 hours; if it expires, send a new one.",
        },
        {
          title: "More than one household",
          body: "You can belong to several households and work in one at a time. Switch the active household in the Household selector, in the navigation bar (with the side menu expanded; on a phone, at the top of the screen): every screen then shows that household's data.",
        },
      ],
    },
    meuPluggy: {
      title: "Connect your bank (Meu Pluggy)",
      screen: "Connect bank",
      topics: [
        {
          title: "Two Pluggy sites",
          body: "Feudo reads your banks through Meu Pluggy, Pluggy's free personal Open Finance service. At meu.pluggy.ai you connect your banks. The credentials Feudo asks for come from another site, the Pluggy Dashboard (dashboard.pluggy.ai), where you create your own account.",
        },
        {
          title: "Client id and client secret",
          body: "In the Pluggy Dashboard, create an application. Its Application tab shows the client id and the client secret. You paste them once; Feudo stores them encrypted and never shows them again.",
        },
        {
          title: "What the Item ID is",
          body: "Inside the application, create a connection with the MeuPluggy connector (not your bank's) and sign in with your Meu Pluggy account. Each bank becomes one connection, and its Item ID, a code in the 8-4-4-4-12 format, is in the connection details. Connect the first bank with the wizard and the next ones with Add connection, which reuses your saved credentials. If you authorize a bank again and it gets another Item ID, use Replace Item ID on that connection instead of adding it again. If Feudo recognizes accounts you already have, it asks before adding and does not count them again; if they only look alike, the connection is added and Accounts asks whether they are the same account.",
        },
        {
          title: "Each person connects with their own CPF",
          body: "Meu Pluggy is personal: one account per CPF, with only that person's banks. So each member of the household connects their own banks with their own credentials, and Feudo never shares them. Only you see and manage your connections; the household sees the accounts, balances and transactions.",
        },
        {
          title: "Consent and attempt limit",
          body: "Before the first connection, Feudo explains what it reads and asks for your authorization; each new connection asks for it again, and so does replacing an Item ID. You can make 5 connection attempts every 15 minutes, counting failed ones, added connections and Item ID replacements. Past that, wait 15 minutes without trying: each attempt in the meantime restarts the wait.",
        },
      ],
    },
    accounts: {
      title: "Accounts and households",
      screen: "Accounts",
      topics: [
        {
          title: "Individual, joint and shared accounts",
          body: "The accounts you connect join your active household as individual accounts. In Finances, under Accounts, whoever connected an account can open its menu, choose Mark as joint or shared, say whether it is a joint account (more than one holder at the bank) or a shared one (one holder, others use it), pick who else it belongs to and say since when. Edit sharing and Mark as individual account are in the same menu. Everyone in the household sees the accounts, balances and transactions, whatever the label.",
        },
        {
          title: "Start of calculations",
          body: "In Settings, under People, an owner or admin can set the day calculations count from, for example the day you started sharing money. Whoever started on another day can have their own date, set from their row menu, and go back to the household's. An account counts once, from the earliest date among its people, and a transfer between two accounts is only internal once both count. Earlier transactions stay listed and can still be categorized, but they count in no total, average, reserve target or analyst reading. Averages use only full months in which everyone counts; until there is one, they stay those of the previous group. Count everything removes the household's date, not anyone's own.",
        },
        {
          title: "No household",
          body: "An account with no household is still yours, but it shows up in no household: only you see it, in Your connections, until you move it to one. It happens when you leave a household or are removed from one, and when a household is erased. An account also stays this way when the household already counts the same one through another connection, yours or another person's, so it does not count twice. If the one that counts is closed or stops being updated, the other takes its place, with what the household had marked.",
        },
        {
          title: "Moving an account",
          body: "If you belong to another household, Move, in Your connections, takes an account there with its balance and its transaction history. Categorization rules stay behind: the other household's rules apply there. Accounts the same connection lists later go to that household too. If the other household already has the same account up to date, Feudo asks you to confirm that yours is another one.",
        },
        {
          title: "When someone leaves",
          body: "A member who leaves or is removed takes along the accounts they connected: those accounts leave the household and wait, with no household, until that person moves them. If the last member leaves, that asks for the household to be deleted: there are 7 days to restore it, and the accounts are left with no household only once it is erased.",
        },
        {
          title: "Deleting the household",
          body: "The owner can delete the household in Settings, under Privacy. It disappears for everyone at once, and for 7 days the owner can restore it there or on the create household screen. The other people see a notice with that deadline. Meanwhile anyone who belongs to another household can still move their own accounts there in Your connections; once the 7 days are over the household is erased, and the accounts still in it are left with no household, with their transactions, until their owner moves them.",
        },
        {
          title: "Bank name",
          body: "Pluggy calls every Meu Pluggy connection MeuPluggy. Use Rename in Your connections to give it your bank's name. Only the name in Feudo changes.",
        },
      ],
    },
    sync: {
      title: "Sync",
      screen: "Accounts",
      topics: [
        {
          title: "Once a day",
          body: "Feudo reads every connection once a day, before dawn. The first sync brings up to 12 months of history; after that it reads the most recent days. Connecting a bank or adding a connection syncs it right away. Sync now, at the top of Finances > Accounts, reads the household's connections again on the spot, up to 3 times a day per household; it only brings what Meu Pluggy has already updated.",
        },
        {
          title: "Where to see it",
          body: "The Last update column in Accounts shows when Meu Pluggy last fetched each account's data from the bank, and a notice appears when one has gone more than 48 hours without an update. Accounts flags with “Last sync failed” an account whose last sync did not go through, and a notice says why; the button then reads Try again. Your connections shows when each connection last synced.",
        },
        {
          title: "When a sync fails",
          body: "If Meu Pluggy was down, use Try again later, or let the next day's sync try on its own. If your credentials stopped working, remove them in Your connections and paste the new ones in Connect bank; Feudo then confirms the credentials were saved and the connection syncs again. If your bank asks to be reconnected in Meu Pluggy, do it there: Feudo picks it up on the next sync. If that changes the Item ID, use Replace Item ID on that connection, under Your connections.",
        },
      ],
    },
    transactions: {
      title: "Transactions",
      screen: "Transactions",
      topics: [
        {
          title: "Finding a transaction",
          body: "The screen opens on the current month. Use the arrows to change months and filter by account, category or kind, or search by description. On a phone, the filters sit behind the Filters button and the search stays on screen. The income and spending totals follow the filters. A transaction dated after today is tagged Scheduled and counts in the totals only from its day on.",
        },
        {
          title: "Categorizing",
          body: "Feudo recognizes many transactions on its own. For the rest, use Categorize and pick a subcategory; on a transaction that already has one, the button is Change. To do the same with every transaction whose description contains certain words, check the rule option: the rule becomes the household's, matches whole words, covers only incoming or only outgoing transactions (like the one you are categorizing) and applies to past and future transactions. Tick the amount option as well and the rule only takes transactions of that same amount (a few centavos of difference, as between installments, still count), which helps when the description is as generic as a Pix or a person's name. Back to automatic undoes a choice made by hand. When the household has an Anthropic key, the Categorize part offers Suggest categories with AI for the transactions without a suggestion; a suggestion only fills in the choice, and you check it and save.",
        },
        {
          title: "Transactions without a category",
          body: "A transaction without a category counts in no total until it gets one. A notice in the Overview and above the list says how many there are in the month, and its button opens Categorize, where you go through them one by one. Categorize reaches the current month and the six before it: for older months, or when some are in another currency, the button is See uncategorized and opens the list filtered to them.",
        },
        {
          title: "Transfers between the household's accounts are not spending",
          body: "Money moving from one household account to another is not income or spending: it only changed place. Feudo pairs these transfers on its own (same amount, opposite directions, up to two business days apart) and leaves them out of the totals. When it misses one, use the Categorize or Change button on that transaction in the list and mark it under Internal transfer.",
        },
        {
          title: "Linking two transactions on the same account",
          body: "When a withdrawal only exists to pay a bill moments later, or an inflow and an outflow of the same amount on the same day cancel each other, Feudo recommends linking them under Links, in Transactions: it never links on its own. One cancels the other turns both into a pass-through transfer, counted as neither income nor spending. The inflow covered this payment only annotates both rows; neither one's category changes. A linked row shows a small icon next to its description; open it to see the counterpart or undo the link.",
        },
        {
          title: "Credit card",
          body: "Each card purchase is spending on its own date, and each installment on the day it falls. Paying the bill is a transfer, not spending, so the same purchase never counts twice.",
        },
      ],
    },
    categories: {
      title: "Categories",
      screen: "Categories and rules",
      topics: [
        {
          title: "Categories and subcategories",
          body: "The categories are fixed, so every household's numbers mean the same thing. Inside each one, your household can create its own subcategories.",
        },
        {
          title: "Why a subcategory's kind matters",
          body: "Every subcategory has a kind: Income, Fixed, Variable or Transfer. Feudo calculates by kind, never by name. Fixed spending makes up the average fixed cost, and the average fixed cost sets the reserve target. A subcategory marked Variable when it is really a fixed expense lowers the target. Change the kind under Rules, in Transactions; it applies to every month.",
        },
        {
          title: "Rules and suggestions",
          body: "The household's rules are listed there, and you can remove any of them. A choice made by hand beats a rule, a rule beats what Feudo recognizes, and that beats the bank's category. Between two rules, the one tied to an amount wins. Looks like a fixed cost suggests subcategories that repeated with a similar amount in each of the last three months.",
        },
      ],
    },
    overview: {
      title: "Overview",
      screen: "Overview",
      topics: [
        {
          title: "The headline",
          body: "It says how much of its income the household kept in the month. In the current month, the numbers are partial.",
        },
        {
          title: "The tiles",
          body: "Income and Spending add up the month's transactions, with spending split into fixed and variable. The savings rate is the share of income that was not spent. Average fixed cost is the average of the last complete months; with less than three months of history, it is an estimate.",
        },
        {
          title: "Parts and charts",
          body: "Finances has three parts: Overview, Accounts and Reserve. In the Overview, Spending by category shows where the money went in the month, and Month by month compares the income and spending of up to six months. Transfers, transactions without a category, scheduled transactions (dated after today) and accounts in other currencies stay out of every number; the Overview shows the scheduled ones apart. Accounts and Your connections live under Accounts.",
        },
      ],
    },
    reserve: {
      title: "Reserve",
      screen: "Reserve",
      topics: [
        {
          title: "Target",
          body: "The target is the reserve multiple times the average fixed cost, so categorizing well is what makes it right. The owner or an admin changes the multiple at the top of the screen.",
        },
        {
          title: "What is part of the reserve",
          body: "In Accounts and investments, use Adjust to say which accounts make up the reserve. When the product does not tell whether it can be redeemed within one business day, say so there too, and pick the issuing institution when needed. For CDB, LCI and the like, the issuer is the one the bank informs; when it informs none, Feudo assumes the connection's institution and says so. Coverage shows how much of the target the reserve holds, in reais, percent and months of fixed cost.",
        },
        {
          title: "Where the next reais should go",
          body: "Only what can be redeemed within one business day and is protected by the FGC, or is Tesouro Selic, enters the ranking, ordered by what it earns after income tax and inflation. Everything else is listed under Also evaluated with the reason. A balance at a payment institution, such as the Nubank, PicPay or Mercado Pago account, has no FGC. When Feudo does not know who the holder is, the amount counts against everyone's FGC limit, and the screen says “at least”. It says the same when the issuer of an investment is assumed or unknown.",
        },
      ],
    },
    banks: {
      title: "Banks",
      screen: "Banks",
      topics: [
        {
          title: "Candidates and scores",
          body: "Banks, a part of Our bank, lays out the comparison behind the choice. It shows the reviewed banks with a joint account that best fit your household's weights, including ones you already use, which are marked (three by default; the household can show from one to five). Account types the household marked as required narrow the list further. Each criterion gets a score from 0 to 100 from sources Feudo cites and reviews, and the bank's score is the average weighted by the household's weights. On the page, that score shows as five stars, each worth 20 points; hover over or tap them to see the exact score, such as 65/100. A criterion with insufficient evidence stays out of the average and is shown as such. The review date sits under each bank. A bank without a joint account, or without a required account type, never shows up as a candidate, even with a good score; All reviewed banks shows it with what it is missing. If no bank has everything required, the page says so instead of naming a candidate.",
        },
        {
          title: "Account types",
          body: "A joint account is always required. In Criteria, the household also sets Investing together and MEI account each to Optional or Required. Required is a filter, not part of the score: a bank without it is simply left out of the candidates, however good its score. The sentence under the headline, on Banks and on Criteria, says how many of the reviewed banks have what is required.",
        },
        {
          title: "What the card would cost you",
          body: "Under the candidates, Feudo compares one card with points and lounge access per bank, with what waives its annual fee and what you would pay a year, using the average card spend of the last complete months and what you already have invested at each bank. It also shows each bank's simplest package. Banks and Criteria show your own figures, so opening them appears in Your recent access.",
        },
        {
          title: "For and against",
          body: "For and against compare the candidate, criterion by criterion, with the best score your other banks reach; if you use no other, with the median bank. By default a gap of 10 points or more counts as a pro or a con; the household can widen or narrow that gap. Feudo recognizes those banks by the name of each connection; if a connection still says MeuPluggy, whoever made it can rename it to the bank's name.",
        },
        {
          title: "Criteria weights",
          body: "In Criteria, the owner and the admins choose how much each criterion counts, from Doesn't count to Very high, shown live as a percentage of the score, and can go back to Feudo's defaults at any time. At least one criterion has to count.",
        },
        {
          title: "A bank's page and corrections",
          body: "Click a bank's name to open its page: the score and place with your weights, the deposit guarantee, the account types it offers and, for each criterion, what Feudo found, the sources and the review date. Feudo reviews this data from time to time. If something changed before that, the owner or an admin can use Correct to give a criterion the household's own score, or an account type the household's own Has it/Doesn't have it answer, with what changed and, optionally, a link. The correction applies only to your household and counts in its comparison; Feudo's updates never overwrite it. When Feudo reviews that criterion or account type after your correction, the page asks whether to use the new version or keep yours.",
        },
      ],
    },
    privacy: {
      title: "Privacy",
      topics: [
        {
          title: "What Feudo reads",
          body: "Only what you connect in Meu Pluggy: accounts, cards and investments, with balances and transactions. It does not move money and does not see your bank password. The account holder's CPF is stored only as an irreversible code, used to tell your accounts from those of the people you share the household with.",
        },
        {
          title: "Stopping",
          body: "In Your connections, removing your credentials stops the sync and destroys them on the spot, and deleting a connection removes its accounts and their transactions. Revoking Feudo's access in Meu Pluggy only stops future syncs: what Feudo has already read stays here until you remove your credentials and delete your connections. After you remove your credentials, your accounts show “Last sync failed”; that is expected.",
        },
        {
          title: "What the analyst receives",
          body: "To write a reading, Feudo sends Anthropic, the company behind the AI model, what it computed for your household, with labels, and your household's choices that shape it: the month's income, spending, savings rate and average fixed cost; spending by category; how many transactions have no category and how much they add up to; earlier months and whether there are entries in another currency; the reserve, how many months it should cover and where to keep it; average income and card spending, saved, invested and checking balances, the bank comparison and what each bank would cost you; your criteria weights and the account types you require; the corrections you made to bank data (what was corrected and the score or answer given, never the text written); the names of the institutions and, if set, the date from which your calculations count. Never transactions, descriptions, account names, documents or your credentials. To suggest categories, and only when you press Suggest categories with AI, what goes is the description of the transactions without a suggestion, as the bank wrote it, their amount and direction. The description may carry a name, a date or part of a document number; Feudo removes sequences that look like a CPF or CNPJ from it before sending. The transactions' date, account and bank are never sent.",
        },
        {
          title: "Deleting your account",
          body: "In Settings, under Privacy, Delete my account signs you out of every device and destroys your Meu Pluggy credentials at once. For 7 days you can cancel by signing in again; after that your account, your connections and their transactions are erased from every household. Before you confirm, Feudo shows which months each household loses and who becomes the owner of the households you own, and the other members get an email saying the same.",
        },
        {
          title: "Exporting your data",
          body: "In Settings, under Privacy, Your data → Download my data gives you a JSON file: your sign-up details, your sign-in sessions, the households you belong to, your connections, accounts, transactions, your own categorizations and marks, your access log and your tutorial preferences. It never includes another member's data, your Meu Pluggy credentials or CPF codes. Up to 3 downloads every 24 hours; each one shows up in Your recent access, on the same screen.",
        },
        {
          title: "Summary for Arca",
          body: "In Settings, under Privacy, Download summary for Arca gives you a JSON file to open in Arca, a separate app for planning a move abroad: the balances of your accounts and investments in this household and your average monthly income by type. It leaves out transactions and other members' accounts. Up to 10 downloads every 24 hours; each one shows up in Your recent access. Arca can also read the summary directly: tap Connect to Feudo in Arca, choose here what it may read and authorize. The connection is for the household open at that moment, lasts up to 12 months and you can disconnect it under Arca connection, in the same part. Each reading shows up in Your recent access.",
        },
      ],
    },
    faq: {
      title: "Frequently asked questions",
      topics: [
        {
          title: "My transaction did not show up",
          body: "Meu Pluggy updates your banks once a day and Feudo reads Meu Pluggy once a day, so a new transaction can take up to two days. Sync now brings it as soon as it reaches Meu Pluggy. Also check the month, clear the filters and make sure the account is in this household.",
        },
        {
          title: "The sync failed",
          body: "See When a sync fails, in Sync. Most of the time the next day's sync fixes it on its own.",
        },
        {
          title: "The invite expired",
          body: "Invites last 24 hours. Ask the household's owner or an admin to send you a new one in Settings, under People.",
        },
        {
          title: "I can't see the other members' accounts",
          body: "Each person connects their own banks. The other person needs to connect theirs, in the same household you are working in.",
        },
      ],
    },
  },
};

const ptBR = {
  overline: "Ajuda",
  title: "Como usar o Feudo",
  intro:
    "O que cada tela faz e os passos que ninguém descobre sozinho. Se está chegando agora, comece pelas duas primeiras seções.",
  tocLabel: "Nesta página",
  goTo: "Ir para {screen}",
  sections: {
    choice: {
      title: "Nosso banco",
      screen: "Nosso banco",
      topics: [
        {
          title: "O banco da conta conjunta",
          body: "Nosso banco é a primeira tela e tem quatro partes: Indicação, Bancos, Critérios e Análises. Na Indicação, entre os bancos que têm tudo o que vocês exigem, inclusive os que já usam, a IA indica o que combina com a casa e diz por quê, o melhor argumento contra, o segundo colocado e o que confirmar na agência. Ela parte dos números que o Feudo calculou e das escolhas de vocês: não faz contas nem inventa valor. A indicação é um ponto de partida, e quem decide são vocês.",
        },
        {
          title: "Como pedir a análise",
          body: "Abrir a tela não manda nada para a IA. Use o botão Pedir a análise da IA ou espere a leitura mensal; cada pedido conta nas três leituras por dia da casa. É preciso ter uma chave da Anthropic registrada em Configurações, na parte IA. Quando um mês fecha ou muda algo em que a indicação se apoia, a tela avisa.",
        },
        {
          title: "O que pode mudar a resposta",
          body: "No fim da tela ficam as transações sem categoria, quem ainda não tem conta de banco na casa (só a própria pessoa conecta a dela) e os bancos que o Feudo não reconheceu.",
        },
        {
          title: "Leitura do analista",
          body: "Um analista de IA escreve uma leitura do último mês fechado, da reserva e da comparação de bancos, a partir dos números que o Feudo já mostra e das escolhas de vocês. Em Análises, uma parte de Nosso banco, ficam a leitura inteira, com os prós e contras e os números usados, e as leituras anteriores; o banco indicado aparece em Indicação. Uma leitura nova chega no começo de cada mês; Gerar nova leitura pede uma na hora, até três por dia para a casa toda. Ela não muda nenhum número e não é recomendação de investimento.",
        },
      ],
    },
    firstSteps: {
      title: "Primeiros passos",
      screen: "Configurações",
      topics: [
        {
          title: "Crie uma casa ou aceite um convite",
          body: "Depois de confirmar seu e-mail, o Feudo pede que você crie uma casa ou entre numa casa para a qual foi convidado. A casa é onde você e as pessoas com quem divide as finanças acompanham o dinheiro juntas.",
        },
        {
          title: "Convide quem divide as contas com você",
          body: "Em Configurações, na parte Pessoas, o responsável e os administradores convidam pessoas por e-mail. O convite vale por 24 horas; se expirar, é só mandar um novo.",
        },
        {
          title: "Mais de uma casa",
          body: "Você pode participar de várias casas e trabalha em uma de cada vez. Mude a casa ativa no seletor Casa, na barra de navegação (com o menu lateral expandido; no celular, no topo da tela): todas as telas passam a mostrar os dados dela.",
        },
      ],
    },
    meuPluggy: {
      title: "Conectar seu banco (Meu Pluggy)",
      screen: "Conectar banco",
      topics: [
        {
          title: "Dois sites da Pluggy",
          body: "O Feudo lê seus bancos pelo Meu Pluggy, o serviço gratuito de Open Finance pessoal da Pluggy. No meu.pluggy.ai você conecta seus bancos. As credenciais que o Feudo pede vêm de outro site, o Pluggy Dashboard (dashboard.pluggy.ai), onde você cria uma conta sua.",
        },
        {
          title: "Client id e client secret",
          body: "No Pluggy Dashboard, crie uma aplicação. O client id e o client secret ficam na aba Aplicação. Você cola os dois uma vez só; o Feudo os guarda criptografados e nunca mais os exibe.",
        },
        {
          title: "O que é o Item ID",
          body: "Dentro da aplicação, crie uma conexão com o conector MeuPluggy (não com o do seu banco) e entre com sua conta do Meu Pluggy. Cada banco vira uma conexão, e o Item ID dela, um código no formato 8-4-4-4-12, aparece nos detalhes. Conecte o primeiro banco pelo assistente e os seguintes em Adicionar conexão, que reaproveita as credenciais salvas. Se você reautorizar um banco e ele ganhar outro Item ID, use Trocar Item ID nessa conexão em vez de adicioná-la de novo. Se o Feudo reconhecer contas que você já tem, ele pergunta antes de adicionar e não conta de novo; se elas só forem parecidas, a conexão entra e Contas pergunta se são a mesma conta.",
        },
        {
          title: "Cada pessoa conecta com o próprio CPF",
          body: "O Meu Pluggy é pessoal: uma conta por CPF, só com os bancos daquela pessoa. Por isso cada membro da casa conecta os próprios bancos com as próprias credenciais, e o Feudo nunca as compartilha. Só você vê e administra suas conexões; a casa vê as contas, os saldos e as transações.",
        },
        {
          title: "Consentimento e limite de tentativas",
          body: "Antes da primeira conexão, o Feudo explica o que vai ler e pede sua autorização; cada conexão nova pede a autorização de novo, assim como trocar o Item ID. Dá para fazer 5 tentativas de conexão a cada 15 minutos, contando as que falharam, as conexões adicionadas e as trocas de Item ID. Passou disso, espere 15 minutos sem tentar: cada tentativa nesse meio-tempo recomeça a espera.",
        },
      ],
    },
    accounts: {
      title: "Contas e casas",
      screen: "Contas",
      topics: [
        {
          title: "Contas individuais, conjuntas e compartilhadas",
          body: "As contas que você conecta entram na sua casa ativa como conta individual. Em Finanças, na parte Contas, quem conectou a conta pode abrir o menu dela, escolher Marcar como conjunta ou compartilhada, dizer se a conta é conjunta (com mais de um titular no banco) ou compartilhada (de um só titular, mas usada por outras pessoas), marcar de quem mais ela é e dizer desde quando. Alterar compartilhamento e Marcar como conta individual ficam no mesmo menu. Todos na casa veem as contas, os saldos e as transações, independentemente do rótulo.",
        },
        {
          title: "Início dos cálculos",
          body: "Em Configurações, na parte Pessoas, o responsável ou um administrador pode definir a partir de que dia os cálculos contam, por exemplo o dia em que vocês passaram a dividir o dinheiro. Quem começou em outro dia pode ter uma data própria, definida no menu da sua linha, e pode voltar à data da casa. Cada conta entra uma vez só, a partir da data mais antiga entre as pessoas dela, e uma transferência entre duas contas só é interna quando as duas já contam. O que veio antes continua listado e pode ser categorizado, mas não entra em totais, médias, meta da reserva nem leitura do analista. As médias usam só meses completos em que todo mundo já conta; enquanto não houver um, continuam as do grupo anterior. Contar tudo remove a data da casa, não a data própria de ninguém.",
        },
        {
          title: "Sem casa",
          body: "Uma conta sem casa continua sua, mas não aparece em nenhuma casa: só você a vê, em Suas conexões, até movê-la para uma. Isso acontece quando você sai de uma casa ou é removido dela, e quando a casa é apagada. Uma conta também fica assim quando a casa já conta a mesma por outra conexão, sua ou de outra pessoa, para não contar duas vezes. Se a que conta for encerrada ou parar de atualizar, a outra assume o lugar, com o que a casa tinha marcado.",
        },
        {
          title: "Mover uma conta",
          body: "Se você participa de outra casa, Mover, em Suas conexões, leva a conta para lá com o saldo e o histórico de transações. As regras de categorização não vão junto: na outra casa valem as regras dela. As contas que essa conexão trouxer depois também vão para essa casa. Se a outra casa já tiver a mesma conta em dia, o Feudo pede para você confirmar que a sua é outra.",
        },
        {
          title: "Quando alguém sai da casa",
          body: "Quem sai ou é removido leva consigo as contas que conectou: elas saem da casa e ficam sem casa até essa pessoa movê-las. Se a última pessoa sair, isso vale como pedir a exclusão da casa: há 7 dias para restaurá-la, e as contas só ficam sem casa quando ela for apagada.",
        },
        {
          title: "Excluir a casa",
          body: "O responsável pode excluir a casa em Configurações, na parte Privacidade. Ela some para todos na hora e, por 7 dias, o responsável pode restaurá-la ali mesmo ou na tela de criar casa. As outras pessoas veem um aviso com esse prazo. Enquanto isso, quem participa de outra casa ainda pode mover as próprias contas para ela em Suas conexões; passados os 7 dias, a casa é apagada, e as contas que ficaram nela ficam sem casa, com as transações, até quem as conectou movê-las.",
        },
        {
          title: "Nome do banco",
          body: "A Pluggy chama toda conexão do Meu Pluggy de MeuPluggy. Use Renomear, em Suas conexões, para dar a ela o nome do seu banco. Só muda o nome no Feudo.",
        },
      ],
    },
    sync: {
      title: "Sincronização",
      screen: "Contas",
      topics: [
        {
          title: "Uma vez por dia",
          body: "O Feudo lê cada conexão uma vez por dia, de madrugada. A primeira sincronização traz até 12 meses de histórico; depois, ele lê só os dias mais recentes. Ao conectar um banco ou adicionar uma conexão, ela é sincronizada na hora. O botão Sincronizar agora, no alto de Finanças > Contas, lê de novo as conexões da casa na hora, até 3 vezes por dia por casa; ele só traz o que o Meu Pluggy já atualizou.",
        },
        {
          title: "Onde acompanhar",
          body: "Em Contas, a coluna Atualização mostra quando o Meu Pluggy buscou os dados de cada conta no banco pela última vez, e um aviso aparece quando alguma passa de 48 horas sem atualização. O aviso “Última sincronização falhou” marca a conta cuja última leitura não deu certo, e outro aviso explica o motivo; o botão passa a se chamar Tentar de novo. Suas conexões mostra quando cada conexão foi sincronizada pela última vez.",
        },
        {
          title: "Quando a sincronização falha",
          body: "Se o Meu Pluggy estava fora do ar, use Tentar de novo mais tarde ou deixe a sincronização do dia seguinte tentar sozinha. Se suas credenciais pararam de funcionar, remova-as em Suas conexões e cole as novas em Conectar banco; o Feudo confirma que as credenciais foram salvas e que a conexão volta a sincronizar. Se o seu banco pedir uma nova conexão no Meu Pluggy, refaça por lá: o Feudo pega na próxima sincronização. Se com isso o Item ID mudar, use Trocar Item ID nessa conexão, em Suas conexões.",
        },
      ],
    },
    transactions: {
      title: "Transações",
      screen: "Transações",
      topics: [
        {
          title: "Encontrar uma transação",
          body: "A tela abre no mês atual. Use as setas para trocar de mês e filtre por conta, categoria ou tipo, ou busque pela descrição. No celular, os filtros ficam atrás do botão Filtros e a busca continua à vista. Os totais de renda e gastos acompanham os filtros. Uma transação com data depois de hoje aparece como Agendado e só entra nos totais a partir do dia dela.",
        },
        {
          title: "Categorizar",
          body: "O Feudo reconhece muitas transações sozinho. Para as outras, use Categorizar e escolha uma subcategoria; numa transação que já tem categoria, o botão é Alterar. Para fazer o mesmo com toda transação cuja descrição tenha certas palavras, marque a opção de regra: ela passa a valer para a casa inteira, procura palavras inteiras, vale só para entradas ou só para saídas (como a transação que você está categorizando) e se aplica às transações passadas e futuras. Se marcar também a opção do valor, a regra só pega transações com aquele mesmo valor (uns poucos centavos de diferença, como entre parcelas, ainda contam), o que ajuda quando a descrição é genérica, como um Pix ou o nome de uma pessoa. Voltar ao automático desfaz uma escolha feita à mão. Quando a casa tem uma chave da Anthropic, a parte Categorizar oferece Sugerir categorias com IA para as transações sem sugestão; a sugestão só preenche a escolha, e você confere e salva.",
        },
        {
          title: "Transações sem categoria",
          body: "Uma transação sem categoria fica fora de todos os totais até ganhar uma. Um aviso na Visão geral e acima da lista diz quantas existem no mês, e o botão dele abre a parte Categorizar, onde você resolve uma por uma. Categorizar alcança o mês atual e os seis anteriores: em meses mais antigos, ou quando há transações em outra moeda, o botão é Ver sem categoria e abre a lista filtrada nelas.",
        },
        {
          title: "Transferência entre contas da casa não é gasto",
          body: "Dinheiro que passa de uma conta da casa para outra não é renda nem gasto: só mudou de lugar. O Feudo agrupa essas transferências automaticamente (mesmo valor, sentidos opostos, até dois dias úteis de diferença) e as deixa fora dos totais. Quando ele deixar passar alguma, toque no botão Categorizar ou Alterar da própria transação, na lista, e marque em Transferência interna.",
        },
        {
          title: "Vincular duas transações da mesma conta",
          body: "Quando um resgate só existe para pagar uma conta momentos depois, ou uma entrada e uma saída do mesmo valor no mesmo dia se anulam, o Feudo sugere vincular as duas em Vínculos, dentro de Transações: ele nunca vincula por conta própria. Com “Uma anula a outra”, as duas viram repasse e deixam de contar como renda ou como gasto. Com “A entrada cobriu este pagamento”, o Feudo só anota a ligação entre elas e nenhuma categoria muda. Uma transação vinculada mostra um pequeno ícone ao lado da descrição; abra-a para ver a outra ponta ou desfazer o vínculo.",
        },
        {
          title: "Cartão de crédito",
          body: "Cada compra no cartão é gasto na própria data, e cada parcela no dia em que cai. O pagamento da fatura é transferência, não gasto, e assim a mesma compra nunca conta duas vezes.",
        },
      ],
    },
    categories: {
      title: "Categorias",
      screen: "Categorias e regras",
      topics: [
        {
          title: "Categorias e subcategorias",
          body: "As categorias são fixas, para que os números signifiquem a mesma coisa em qualquer casa. Dentro de cada uma, sua casa pode criar as próprias subcategorias.",
        },
        {
          title: "Por que o tipo da subcategoria importa",
          body: "Toda subcategoria tem um tipo: Renda, Fixo, Variável ou Transferência. O Feudo calcula pelo tipo, nunca pelo nome. Os gastos fixos formam o custo fixo médio, e o custo fixo médio define a meta da reserva. Uma subcategoria marcada como Variável quando na verdade é uma despesa fixa diminui a meta. Mude o tipo em Regras, dentro de Transações; a mudança vale para todos os meses.",
        },
        {
          title: "Regras e sugestões",
          body: "As regras da casa ficam listadas ali, e você pode remover qualquer uma. Uma escolha feita à mão vale mais que uma regra, a regra vale mais que o que o Feudo reconhece, e isso vale mais que a categoria do banco. Entre duas regras, ganha a que está presa a um valor. Parece custo fixo sugere subcategorias que se repetiram com valor parecido em cada um dos últimos três meses.",
        },
      ],
    },
    overview: {
      title: "Visão geral",
      screen: "Visão geral",
      topics: [
        {
          title: "A frase do topo",
          body: "Diz quanto da renda a casa guardou no mês. No mês atual, os números são parciais.",
        },
        {
          title: "Os quadros",
          body: "Renda e Gastos somam as transações do mês, com os gastos divididos entre fixos e variáveis. A taxa de poupança é a parte da renda que não foi gasta. O custo fixo médio é a média dos últimos meses completos; com menos de três meses de histórico, é uma estimativa.",
        },
        {
          title: "Partes e gráficos",
          body: "Finanças tem três partes: Visão geral, Contas e Reserva. Na Visão geral, Gastos por categoria mostra para onde foi o dinheiro no mês, e Mês a mês compara renda e gastos de até seis meses. Transferências, transações sem categoria, transações agendadas (com data depois de hoje) e contas em outras moedas ficam fora de todos os números; as agendadas aparecem à parte na Visão geral. Contas e Suas conexões ficam na parte Contas.",
        },
      ],
    },
    reserve: {
      title: "Reserva",
      screen: "Reserva",
      topics: [
        {
          title: "Meta",
          body: "A meta é o número de meses de reserva vezes o custo fixo médio, então categorizar bem é o que deixa esse número certo. O responsável pela casa ou um administrador muda os meses no alto da tela.",
        },
        {
          title: "O que faz parte da reserva",
          body: "Em Contas e investimentos, use Ajustar para dizer quais contas fazem parte da reserva. Quando o produto não deixa claro se dá para resgatar em até 1 dia útil, informe ali também, e escolha a instituição emissora quando precisar. Em CDB, LCI e afins, vale o emissor que o banco informa; quando ele não informa, o Feudo supõe a instituição da conexão e avisa. A cobertura mostra quanto da meta a reserva já tem, em reais, em porcentagem e em meses de custo fixo.",
        },
        {
          title: "Onde colocar os próximos reais",
          body: "Só entra no ranking o que resgata em até 1 dia útil e tem proteção do FGC, ou é Tesouro Selic, em ordem do que rende depois do IR e da inflação. O resto aparece em Também avaliados, com o motivo. Saldo em instituição de pagamento, como a conta do Nubank, do PicPay ou do Mercado Pago, não tem FGC. Quando o Feudo não sabe quem é o titular, o valor conta no limite do FGC de todo mundo, e a tela diz “pelo menos”. O mesmo vale quando o emissor de um investimento é suposto ou desconhecido.",
        },
      ],
    },
    banks: {
      title: "Bancos",
      screen: "Bancos",
      topics: [
        {
          title: "Candidatos e notas",
          body: "Bancos, uma parte de Nosso banco, traz a comparação por trás da indicação. Ela mostra os bancos avaliados com conta conjunta que mais combinam com os pesos da casa, inclusive os que vocês já usam, que aparecem marcados (três por padrão; a casa pode mostrar de um a cinco). Os tipos de conta que a casa marcou como obrigatórios restringem ainda mais a lista. Cada critério recebe uma nota de 0 a 100 com base em fontes citadas e revisadas pelo Feudo, e a nota do banco é a média ponderada pelos pesos da casa. Na página, essa nota aparece em cinco estrelas, cada uma valendo 20 pontos; passe o mouse ou toque nelas para ver a nota exata, como 65/100. Critério com evidência insuficiente fica fora da média e aparece indicado. A data da revisão aparece embaixo de cada banco. Um banco sem conta conjunta, ou sem um tipo de conta obrigatório, nunca entra na lista de candidatos, mesmo com boa nota; Todos os bancos avaliados mostra esse banco e o que falta. Se nenhum banco tem tudo o que é obrigatório, a página avisa em vez de indicar um candidato.",
        },
        {
          title: "Tipos de conta",
          body: "A conta conjunta é sempre obrigatória. Em Critérios, a casa também marca Investimentos em conjunto e Conta MEI como Opcional ou Obrigatório. Obrigatório é um filtro, não entra na nota: um banco sem aquele tipo de conta simplesmente sai da lista de candidatos, por melhor que seja a nota dele. A frase embaixo do título, em Bancos e em Critérios, diz quantos dos bancos avaliados têm o que é obrigatório.",
        },
        {
          title: "Quanto o cartão custaria",
          body: "Abaixo dos candidatos, o Feudo compara um cartão com pontos e acesso a salas VIP de cada banco, mostra o que isenta a anuidade e quanto vocês pagariam por ano, usando o gasto médio no cartão nos últimos meses completos e o que vocês já têm investido em cada banco. Mostra também o pacote mais simples de cada um. Como Bancos e Critérios usam os números da casa, abrir uma dessas telas aparece em Seus acessos recentes.",
        },
        {
          title: "A favor e contra",
          body: "A favor e Contra comparam o candidato, critério por critério, com a melhor nota dos outros bancos que vocês usam; se não usam outro, com o banco mediano. Por padrão, uma diferença de 10 pontos ou mais conta como a favor ou contra; a casa pode aumentar ou diminuir essa diferença. O Feudo reconhece esses bancos pelo nome de cada conexão; se uma conexão ainda se chama MeuPluggy, quem a fez pode renomeá-la com o nome do banco.",
        },
        {
          title: "Pesos dos critérios",
          body: "Em Critérios, o responsável e os administradores escolhem quanto cada critério conta, de Não conta a Muito alto, com o percentual da nota atualizado na hora, e podem voltar ao padrão do Feudo quando quiserem. Pelo menos um critério precisa contar.",
        },
        {
          title: "Página do banco e correções",
          body: "Clique no nome de um banco para abrir a página dele: a nota e a posição com os pesos da casa, a garantia dos depósitos, os tipos de conta que ele oferece e, em cada critério, o que o Feudo encontrou, as fontes e a data da revisão. O Feudo revisa esses dados de tempos em tempos. Se algo mudou antes disso, o responsável ou um administrador pode usar Corrigir para dar ao critério uma nota da casa, ou a um tipo de conta a resposta Tem/Não tem da casa, com o que mudou e, se quiser, um link. A correção vale só para a sua casa e conta na comparação dela; as atualizações do Feudo nunca a sobrescrevem. Quando o Feudo revisar esse critério ou tipo de conta depois da correção, a página pergunta se vocês querem usar a versão nova ou manter a de vocês.",
        },
      ],
    },
    privacy: {
      title: "Privacidade",
      topics: [
        {
          title: "O que o Feudo lê",
          body: "Só o que você conecta no Meu Pluggy: contas, cartões e investimentos, com saldos e transações. Ele não movimenta dinheiro e não vê a senha do seu banco. O CPF do titular é guardado só como um código irreversível, usado para distinguir suas contas das de quem divide a casa com você.",
        },
        {
          title: "Como parar",
          body: "Em Suas conexões, remover suas credenciais interrompe a sincronização e as destrói na hora, e excluir uma conexão remove as contas dela, com todas as transações. Revogar o acesso do Feudo no Meu Pluggy só interrompe as próximas sincronizações: o que o Feudo já leu continua aqui até você remover suas credenciais e excluir suas conexões. Depois de remover as credenciais, suas contas passam a mostrar “Última sincronização falhou”, e isso é esperado.",
        },
        {
          title: "O que o analista recebe",
          body: "Para escrever uma leitura, o Feudo envia à Anthropic, a empresa por trás do modelo de IA, o que ele calculou para a sua casa, com os nomes de cada número, e as escolhas de vocês que entram nesses cálculos: renda, gastos, taxa de poupança e custo fixo médio do mês; gasto por categoria; quantas transações estão sem categoria e quanto somam; meses anteriores e se há lançamentos em outra moeda; a reserva, quantos meses ela deve cobrir e onde guardá-la; médias de renda e de gasto no cartão, saldo guardado, investido e em conta corrente, a comparação de bancos e quanto cada um custaria para vocês; os pesos dos critérios e os tipos de conta que vocês exigem; as correções que vocês fizeram nos dados dos bancos (o que foi corrigido e a nota ou resposta dada, nunca o texto escrito); os nomes das instituições e, se definida, a data a partir da qual os cálculos contam. Nunca transações, descrições, nomes de contas, documentos ou suas credenciais. Para sugerir categorias, e só quando você toca em Sugerir categorias com IA, vai a descrição das transações sem sugestão como o banco a escreveu, o valor delas e se é entrada ou saída. A descrição pode trazer um nome, uma data ou parte de um documento; o Feudo remove dela sequências que parecem CPF ou CNPJ antes de enviar. Não vão a data, a conta nem o banco das transações.",
        },
        {
          title: "Excluir seu cadastro",
          body: "Em Configurações, na parte Privacidade, Excluir meu cadastro tira você de todos os aparelhos e destrói suas credenciais do Meu Pluggy na hora. Por 7 dias, você pode cancelar entrando de novo; depois disso, seu cadastro, suas conexões e as transações delas são apagadas de todas as casas. Antes de você confirmar, o Feudo mostra quais meses cada casa perde e quem passa a ser o responsável pelas casas de que você é responsável, e os outros membros recebem um e-mail dizendo o mesmo.",
        },
        {
          title: "Exportar seus dados",
          body: "Em Configurações, na parte Privacidade, Seus dados → Baixar meus dados gera um arquivo JSON: seu cadastro, suas sessões de acesso, as casas de que você participa, suas conexões, contas, transações, suas próprias categorizações e marcações, seu histórico de acessos e suas preferências de tutorial. Ele nunca inclui dados de outro membro, suas credenciais do Meu Pluggy ou números de CPF. Até 3 downloads a cada 24 horas; cada um aparece em Seus acessos recentes, na mesma tela.",
        },
        {
          title: "Resumo para o Arca",
          body: "Em Configurações, na parte Privacidade, Baixar resumo para o Arca gera um arquivo JSON para abrir no Arca, um aplicativo separado para planejar mudanças de país: os saldos das suas contas e investimentos nesta casa e a média mensal da sua renda por tipo. Ficam de fora as transações e as contas de outros membros. Até 10 downloads a cada 24 horas; cada um aparece em Seus acessos recentes. O Arca também pode ler o resumo direto: toque em Conectar ao Feudo no Arca, escolha aqui o que ele pode ler e autorize. A conexão vale para a casa aberta naquele momento, dura até 12 meses e você pode desconectar em Conexão com o Arca, na mesma parte. Cada leitura aparece em Seus acessos recentes.",
        },
      ],
    },
    faq: {
      title: "Perguntas frequentes",
      topics: [
        {
          title: "Minha transação não apareceu",
          body: "O Meu Pluggy atualiza seus bancos uma vez por dia e o Feudo lê o Meu Pluggy uma vez por dia, então uma transação nova pode levar até dois dias. Sincronizar agora traz a transação assim que ela chegar ao Meu Pluggy. Confira também o mês, limpe os filtros e veja se a conta está nesta casa.",
        },
        {
          title: "A sincronização falhou",
          body: "Veja Quando a sincronização falha, em Sincronização. Na maioria das vezes, a sincronização do dia seguinte resolve sozinha.",
        },
        {
          title: "O convite expirou",
          body: "O convite vale por 24 horas. Peça ao responsável pela casa ou a um administrador que mande um novo, em Configurações, na parte Pessoas.",
        },
        {
          title: "Não vejo as contas de quem divide a casa comigo",
          body: "Cada pessoa conecta os próprios bancos. A outra pessoa precisa conectar os dela, na mesma casa em que você está.",
        },
      ],
    },
  },
} satisfies typeof en;

const guideStrings = { en, ptBR };

export const guideStringsByLocale = guideStrings;

export const t = guideStrings.ptBR;
