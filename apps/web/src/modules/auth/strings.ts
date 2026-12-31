const emailQuotaEn =
  "Each address gets at most 5 of these emails an hour: if you've already asked for several, wait an hour.";
const emailQuotaPtBR =
  "Cada endereço recebe no máximo 5 destes e-mails por hora: se você já pediu vários, espere uma hora.";

const en = {
  signUp: {
    title: "Create your sign-up",
    nameLabel: "Name",
    emailLabel: "Email",
    passwordLabel: "Password",
    termsLabelBefore: "I accept the ",
    termsLink: "terms of use",
    termsLabelBetween: " and the ",
    privacyLink: "privacy policy",
    submit: "Sign up",
    alreadyHaveAccount: "Already signed up?",
    signInLink: "Sign in",
  },
  acceptTerms: {
    title: "Updated terms",
    body: "Feudo published a new version of its terms of use and privacy policy. Read both and accept them to keep using Feudo.",
    unconfirmedTitle: "Confirm your details",
    unconfirmedBody:
      "Check the name, read the terms of use and the privacy policy, and accept them to continue.",
    nameLabel: "Your name",
    version: "Version {version}",
    submit: "Accept and continue",
    failed: "We couldn't record your acceptance. Try again.",
    refuse:
      "If you don't agree, you can still download your data and delete your sign-up below, without accepting.",
    refuseWithoutHousehold:
      "If you don't agree, you can still delete your sign-up below, without accepting. To get a copy of your data first, write to the contact in the privacy policy.",
  },
  signIn: {
    title: "Sign in",
    emailLabel: "Email",
    passwordLabel: "Password",
    submit: "Sign in",
    noAccount: "Not signed up yet?",
    signUpLink: "Sign up",
    magicLinkLink: "Sign in with an email link",
    forgotPasswordLink: "Forgot your password?",
    passwordSaved: "Password saved. Sign in with the new one.",
    emailConfirmed: "Email confirmed. Just sign in.",
    passwordSavedOwn: "Password saved.",
    passwordSavedSignedIn: "Password saved. To sign in with that sign-up, switch account.",
    emailConfirmedSignedIn: "Email confirmed. To sign in with that sign-up, switch account.",
  },
  magicLink: {
    title: "Sign in with an email link",
    subtitle: "We'll send a single-use link to your email.",
    emailLabel: "Email",
    submit: "Send link",
    sent: `Request received. If this email has a sign-up, look there for the link to sign in. ${emailQuotaEn}`,
    invalidOrExpired: "This link is invalid or has expired. Request a new one.",
    backToSignIn: "Back to sign in",
  },
  forgotPassword: {
    title: "Reset your password",
    subtitle: "We'll send a link to reset your password.",
    emailLabel: "Email",
    submit: "Send link",
    sent: `Request received. If this email has a sign-up, look there for the link to reset the password. ${emailQuotaEn}`,
    backToSignIn: "Back to sign in",
  },
  resetPassword: {
    title: "Choose a new password",
    passwordLabel: "New password",
    submit: "Save new password",
    invalidOrExpired: "This link is invalid or has expired. Request a new one.",
    linkRemoved:
      "The link left your address bar for safety. Request a new one to keep resetting your password.",
    requestNewLink: "Request a new link",
  },
  verifyEmail: {
    title: "Confirm your sign-up",
    body: `Look in {email} for the message with the link to confirm your sign-up. If this email already has a sign-up, the message explains how to get in. ${emailQuotaEn}`,
    bodyMissingEmail:
      "We couldn't find the email for this sign-up attempt. Go back to sign up or try signing in.",
    resend: "Resend email",
    resent: `Request received. If this sign-up still needs confirming, look for a new link in your email. ${emailQuotaEn}`,
    backToSignIn: "Back to sign in",
    linkExpired:
      "This confirmation link is invalid or has expired. Enter your email to get a new one.",
    linkExpiredSignedIn: "This confirmation link is invalid or has expired.",
    newLinkForAnother: "To confirm another sign-up, enter its email and get a new link.",
    emailLabel: "Email",
    sendNewLink: "Send a new link",
    signUpAgain: "Sign up again",
  },
  confirmEmail: {
    emailLabel: "Email",
    passwordLabel: "Password",
    submit: "Confirm and sign in",
    notThisPassword:
      "This isn't the password of this sign-up. If you signed up more than once, use the first password. If you don't remember it, use the email link below.",
    linkInstead:
      "Don't remember the password, or didn't create this sign-up? Get a link by email: it confirms your address and removes this sign-up's password.",
    sendLink: "Send link by email",
  },
  userMenu: {
    signOut: "Sign out",
    switchAccount: "Switch account",
    signedInAs: "You're signed in as {email}.",
    goToApp: "Go to Feudo",
  },
  verificationEmail: {
    subject: "Confirm your email at Feudo",
    text: "Confirm your email to start using Feudo: {url}\n\nThe page asks for the password created at sign-up. The link expires in {expiresIn}.\n\nIf you didn't create this sign-up, ignore this email.",
    html: '<p>Confirm your email to start using Feudo:</p><p><a href="{url}">{url}</a></p><p>The page asks for the password created at sign-up. The link expires in {expiresIn}.</p><p>If you didn\'t create this sign-up, ignore this email.</p>',
  },
  passwordRemoved: {
    title: "Your password was removed",
    body: "You're signed in. This email hadn't been confirmed yet, so the password created at sign-up was removed for safety.",
    create: "Send a link to create a password",
    skip: "Continue without a password",
  },
  existingSignUpEmail: {
    subject: "You already have a sign-up at Feudo",
    text: "Someone tried to sign up with this email, which already has a sign-up.\n\nSign in: {signInUrl}\nForgot your password: {resetUrl}\n\nIf it wasn't you, ignore this email: nothing changed.",
    html: '<p>Someone tried to sign up with this email, which already has a sign-up.</p><p><a href="{signInUrl}">Sign in</a> · <a href="{resetUrl}">Forgot your password</a></p><p>If it wasn\'t you, ignore this email: nothing changed.</p>',
  },
  unconfirmedSignUpEmail: {
    subject: "You already have a sign-up at Feudo",
    text: "Someone tried to sign up with this email, which already has a sign-up that was never confirmed.\n\nTo confirm it and get in, choose a new password: {resetUrl}\n\nOr ask for an email link: {magicLinkUrl}\nSigning in that way removes the password created before; you can create another one right after.\n\nIf it wasn't you, ignore this email: nothing changed.",
    html: '<p>Someone tried to sign up with this email, which already has a sign-up that was never confirmed.</p><p>To confirm it and get in, <a href="{resetUrl}">choose a new password</a>.</p><p>Or <a href="{magicLinkUrl}">ask for an email link</a>. Signing in that way removes the password created before; you can create another one right after.</p><p>If it wasn\'t you, ignore this email: nothing changed.</p>',
  },
  magicLinkEmail: {
    passwordRemovalWarning:
      "This sign-up was never confirmed, so signing in with this link removes the password created at sign-up. You can create another one right after.",
    subject: "Your sign-in link for Feudo",
    text: "Use this link to sign in to Feudo: {url}\n\nThe link expires in {expiresIn} and works once.",
    html: '<p>Use this link to sign in to Feudo:</p><p><a href="{url}">{url}</a></p><p>The link expires in {expiresIn} and works once.</p>',
  },
  resetPasswordEmail: {
    subject: "Reset your password at Feudo",
    text: "Use this link to set a new password: {url}\n\nThe link expires in {expiresIn} and works once. If you didn't request this, ignore this email.",
    html: '<p>Use this link to set a new password:</p><p><a href="{url}">{url}</a></p><p>The link expires in {expiresIn} and works once. If you didn\'t request this, ignore this email.</p>',
  },
  invitationEmail: {
    subject: "{inviterName} invited you to the {householdName} household on Feudo",
    text: "{inviterName} invited you to join {householdName} on Feudo as {role}.\n\nAccept the invite: {url}\n\nThe invite expires in {expiresIn}.",
    html: '<p>{inviterName} invited you to join <strong>{householdName}</strong> on Feudo as {role}.</p><p><a href="{url}">Accept the invite</a></p><p>The invite expires in {expiresIn}.</p>',
  },
  invitationEmailWithoutInviter: {
    subject: "Invite to the {householdName} household on Feudo",
    text: "You were invited to join {householdName} on Feudo as {role}.\n\nAccept the invite: {url}\n\nThe invite expires in {expiresIn}.",
    html: '<p>You were invited to join <strong>{householdName}</strong> on Feudo as {role}.</p><p><a href="{url}">Accept the invite</a></p><p>The invite expires in {expiresIn}.</p>',
  },
  invitationEmailWithoutHousehold: {
    subject: "{inviterName} invited you to a household on Feudo",
    text: "{inviterName} invited you to join a household on Feudo as {role}.\n\nAccept the invite: {url}\n\nThe invite expires in {expiresIn}.",
    html: '<p>{inviterName} invited you to join a household on Feudo as {role}.</p><p><a href="{url}">Accept the invite</a></p><p>The invite expires in {expiresIn}.</p>',
  },
  invitationEmailWithoutNames: {
    subject: "Invite to a household on Feudo",
    text: "You were invited to join a household on Feudo as {role}.\n\nAccept the invite: {url}\n\nThe invite expires in {expiresIn}.",
    html: '<p>You were invited to join a household on Feudo as {role}.</p><p><a href="{url}">Accept the invite</a></p><p>The invite expires in {expiresIn}.</p>',
  },
  // Only admin and member ever reach an invitation email — options.ts's
  // beforeCreateInvitation hook rejects "owner" before either the invitation
  // or this email can be built for it (households never invites an owner,
  // ADR-0001), so this has no "owner" entry to keep in sync.
  roleLabels: {
    admin: "admin",
    member: "member",
  },
  errors: {
    invalidInput: "Check the information you entered and try again.",
    offline: "You're offline: nothing was sent. Try again when the connection is back.",
    termsRequired: "You must accept the terms of use and the privacy policy.",
    registrationClosed: "Registration is closed at the moment.",
    inviteRequired: "Registration is invite-only at the moment.",
    signUpFailed: "We couldn't complete your sign-up. Try again.",
    invalidCredentials: "Incorrect email or password.",
    emailNotVerified: "Confirm your email before signing in.",
    resendFailed: "We couldn't resend the email. Try again.",
    confirmFailed: "We couldn't confirm your sign-up. Try again.",
    rateLimited: "Too many attempts. Try again shortly.",
    magicLinkFailed: "We couldn't send the sign-in link. Try again.",
    resetRequestFailed: "We couldn't send the reset link. Try again.",
    resetFailed: "We couldn't reset your password. Try again.",
    signOutFailed: "We couldn't sign you out. Try again.",
    otherViewer: "Someone else signed in on this browser. Reload the page.",
  },
};

const ptBR = {
  signUp: {
    title: "Crie seu cadastro",
    nameLabel: "Nome",
    emailLabel: "E-mail",
    passwordLabel: "Senha",
    termsLabelBefore: "Aceito os ",
    termsLink: "termos de uso",
    termsLabelBetween: " e a ",
    privacyLink: "política de privacidade",
    submit: "Criar cadastro",
    alreadyHaveAccount: "Já tem cadastro?",
    signInLink: "Entrar",
  },
  acceptTerms: {
    title: "Termos atualizados",
    body: "O Feudo publicou uma nova versão dos termos de uso e da política de privacidade. Leia os dois e aceite para continuar usando o Feudo.",
    unconfirmedTitle: "Confirme seus dados",
    unconfirmedBody:
      "Confira o nome, leia os termos de uso e a política de privacidade e aceite para continuar.",
    nameLabel: "Seu nome",
    version: "Versão {version}",
    submit: "Aceitar e continuar",
    failed: "Não foi possível registrar seu aceite. Tente novamente.",
    refuse:
      "Se não concordar, você ainda pode baixar seus dados e excluir seu cadastro abaixo, sem aceitar.",
    refuseWithoutHousehold:
      "Se não concordar, você ainda pode excluir seu cadastro abaixo, sem aceitar. Para receber uma cópia dos seus dados antes, escreva para o contato da política de privacidade.",
  },
  signIn: {
    title: "Entrar",
    emailLabel: "E-mail",
    passwordLabel: "Senha",
    submit: "Entrar",
    noAccount: "Ainda não tem cadastro?",
    signUpLink: "Criar cadastro",
    magicLinkLink: "Entrar com link por e-mail",
    forgotPasswordLink: "Esqueci minha senha",
    passwordSaved: "Senha salva. Entre com a nova.",
    emailConfirmed: "E-mail confirmado. Agora é só entrar.",
    passwordSavedOwn: "Senha salva.",
    passwordSavedSignedIn: "Senha salva. Para entrar com esse cadastro, troque de conta.",
    emailConfirmedSignedIn: "E-mail confirmado. Para entrar com esse cadastro, troque de conta.",
  },
  magicLink: {
    title: "Entrar com link por e-mail",
    subtitle: "Enviaremos um link de uso único para o seu e-mail.",
    emailLabel: "E-mail",
    submit: "Enviar link",
    sent: `Pedido recebido. Se este e-mail tiver cadastro, procure nele o link para entrar. ${emailQuotaPtBR}`,
    invalidOrExpired: "Este link é inválido ou expirou. Peça um novo link.",
    backToSignIn: "Voltar para entrar",
  },
  forgotPassword: {
    title: "Redefinir sua senha",
    subtitle: "Enviaremos um link para redefinir sua senha.",
    emailLabel: "E-mail",
    submit: "Enviar link",
    sent: `Pedido recebido. Se este e-mail tiver cadastro, procure nele o link para redefinir a senha. ${emailQuotaPtBR}`,
    backToSignIn: "Voltar para entrar",
  },
  resetPassword: {
    title: "Defina uma nova senha",
    passwordLabel: "Nova senha",
    submit: "Salvar nova senha",
    invalidOrExpired: "Este link é inválido ou expirou. Peça um novo link.",
    linkRemoved:
      "Por segurança, o link saiu da barra de endereços. Peça um novo link para continuar redefinindo sua senha.",
    requestNewLink: "Pedir novo link",
  },
  verifyEmail: {
    title: "Confirme seu cadastro",
    body: `Procure em {email} a mensagem com o link para confirmar seu cadastro. Se este e-mail já tiver cadastro, a mensagem explica como entrar. ${emailQuotaPtBR}`,
    bodyMissingEmail:
      "Não encontramos o e-mail para este cadastro. Comece novamente ou tente entrar.",
    resend: "Reenviar e-mail",
    resent: `Pedido recebido. Se este cadastro ainda não foi confirmado, procure um novo link no seu e-mail. ${emailQuotaPtBR}`,
    backToSignIn: "Voltar para entrar",
    linkExpired:
      "Este link de confirmação é inválido ou expirou. Informe seu e-mail para receber outro.",
    linkExpiredSignedIn: "Este link de confirmação é inválido ou expirou.",
    newLinkForAnother:
      "Para confirmar outro cadastro, informe o e-mail dele e receba um novo link.",
    emailLabel: "E-mail",
    sendNewLink: "Enviar novo link",
    signUpAgain: "Criar cadastro de novo",
  },
  confirmEmail: {
    emailLabel: "E-mail",
    passwordLabel: "Senha",
    submit: "Confirmar e entrar",
    notThisPassword:
      "Esta não é a senha deste cadastro. Se você se cadastrou mais de uma vez, vale a senha da primeira. Se não lembrar, use o link por e-mail abaixo.",
    linkInstead:
      "Não lembra a senha ou não criou este cadastro? Receba um link por e-mail: ele confirma seu endereço e remove a senha deste cadastro.",
    sendLink: "Enviar link por e-mail",
  },
  userMenu: {
    signOut: "Sair",
    switchAccount: "Trocar de conta",
    signedInAs: "Você entrou como {email}.",
    goToApp: "Ir para o Feudo",
  },
  verificationEmail: {
    subject: "Confirme seu e-mail no Feudo",
    text: "Confirme seu e-mail para começar a usar o Feudo: {url}\n\nA página pede a senha criada no cadastro. O link expira em {expiresIn}.\n\nSe você não criou este cadastro, ignore este e-mail.",
    html: '<p>Confirme seu e-mail para começar a usar o Feudo:</p><p><a href="{url}">{url}</a></p><p>A página pede a senha criada no cadastro. O link expira em {expiresIn}.</p><p>Se você não criou este cadastro, ignore este e-mail.</p>',
  },
  passwordRemoved: {
    title: "Sua senha foi removida",
    body: "Você entrou. Como este e-mail ainda não tinha sido confirmado, a senha criada no cadastro foi removida por segurança.",
    create: "Enviar link para criar senha",
    skip: "Continuar sem senha",
  },
  existingSignUpEmail: {
    subject: "Você já tem cadastro no Feudo",
    text: "Alguém tentou criar um cadastro com este e-mail, que já tem um.\n\nPara entrar: {signInUrl}\nEsqueceu a senha: {resetUrl}\n\nSe não foi você, ignore este e-mail: nada mudou.",
    html: '<p>Alguém tentou criar um cadastro com este e-mail, que já tem um.</p><p><a href="{signInUrl}">Entrar</a> · <a href="{resetUrl}">Esqueci minha senha</a></p><p>Se não foi você, ignore este e-mail: nada mudou.</p>',
  },
  unconfirmedSignUpEmail: {
    subject: "Você já tem cadastro no Feudo",
    text: "Alguém tentou criar um cadastro com este e-mail. Já existe um, ainda não confirmado.\n\nPara confirmar e entrar, escolha uma nova senha: {resetUrl}\n\nOu peça um link por e-mail: {magicLinkUrl}\nAo entrar por ele, a senha criada antes é removida; logo depois, você pode criar outra.\n\nSe não foi você, ignore este e-mail: nada mudou.",
    html: '<p>Alguém tentou criar um cadastro com este e-mail. Já existe um, ainda não confirmado.</p><p>Para confirmar e entrar, <a href="{resetUrl}">escolha uma nova senha</a>.</p><p>Ou <a href="{magicLinkUrl}">peça um link por e-mail</a>. Ao entrar por ele, a senha criada antes é removida; logo depois, você pode criar outra.</p><p>Se não foi você, ignore este e-mail: nada mudou.</p>',
  },
  magicLinkEmail: {
    passwordRemovalWarning:
      "Este cadastro ainda não foi confirmado. Ao entrar por este link, a senha criada no cadastro é removida. Logo depois, você pode criar outra.",
    subject: "Seu link para entrar no Feudo",
    text: "Use este link para entrar no Feudo: {url}\n\nO link expira em {expiresIn} e funciona uma única vez.",
    html: '<p>Use este link para entrar no Feudo:</p><p><a href="{url}">{url}</a></p><p>O link expira em {expiresIn} e funciona uma única vez.</p>',
  },
  resetPasswordEmail: {
    subject: "Redefina sua senha no Feudo",
    text: "Use este link para definir uma nova senha: {url}\n\nO link expira em {expiresIn} e funciona uma única vez. Se você não pediu isso, ignore este e-mail.",
    html: '<p>Use este link para definir uma nova senha:</p><p><a href="{url}">{url}</a></p><p>O link expira em {expiresIn} e funciona uma única vez. Se você não pediu isso, ignore este e-mail.</p>',
  },
  invitationEmail: {
    subject: "{inviterName} convidou você para a casa {householdName} no Feudo",
    text: "{inviterName} convidou você para entrar na casa {householdName} no Feudo como {role}.\n\nAceite o convite: {url}\n\nO convite expira em {expiresIn}.",
    html: '<p>{inviterName} convidou você para entrar na casa <strong>{householdName}</strong> no Feudo como {role}.</p><p><a href="{url}">Aceitar convite</a></p><p>O convite expira em {expiresIn}.</p>',
  },
  invitationEmailWithoutInviter: {
    subject: "Convite para a casa {householdName} no Feudo",
    text: "Você recebeu um convite para entrar na casa {householdName} no Feudo como {role}.\n\nAceite o convite: {url}\n\nO convite expira em {expiresIn}.",
    html: '<p>Você recebeu um convite para entrar na casa <strong>{householdName}</strong> no Feudo como {role}.</p><p><a href="{url}">Aceitar convite</a></p><p>O convite expira em {expiresIn}.</p>',
  },
  invitationEmailWithoutHousehold: {
    subject: "{inviterName} convidou você para uma casa no Feudo",
    text: "{inviterName} convidou você para entrar em uma casa no Feudo como {role}.\n\nAceite o convite: {url}\n\nO convite expira em {expiresIn}.",
    html: '<p>{inviterName} convidou você para entrar em uma casa no Feudo como {role}.</p><p><a href="{url}">Aceitar convite</a></p><p>O convite expira em {expiresIn}.</p>',
  },
  invitationEmailWithoutNames: {
    subject: "Convite para uma casa no Feudo",
    text: "Você recebeu um convite para entrar em uma casa no Feudo como {role}.\n\nAceite o convite: {url}\n\nO convite expira em {expiresIn}.",
    html: '<p>Você recebeu um convite para entrar em uma casa no Feudo como {role}.</p><p><a href="{url}">Aceitar convite</a></p><p>O convite expira em {expiresIn}.</p>',
  },
  roleLabels: {
    admin: "administrador",
    member: "membro",
  },
  errors: {
    invalidInput: "Confira os dados informados e tente novamente.",
    offline: "Você está sem conexão: nada foi enviado. Tente de novo quando a internet voltar.",
    termsRequired: "Você precisa aceitar os termos de uso e a política de privacidade.",
    registrationClosed: "O cadastro está fechado no momento.",
    inviteRequired: "O cadastro é somente por convite no momento.",
    signUpFailed: "Não foi possível concluir seu cadastro. Tente novamente.",
    invalidCredentials: "E-mail ou senha incorretos.",
    emailNotVerified: "Confirme seu e-mail antes de entrar.",
    resendFailed: "Não foi possível reenviar o e-mail. Tente novamente.",
    confirmFailed: "Não foi possível confirmar seu cadastro. Tente novamente.",
    rateLimited: "Muitas tentativas. Tente novamente em instantes.",
    magicLinkFailed: "Não foi possível enviar o link para entrar. Tente novamente.",
    resetRequestFailed: "Não foi possível enviar o link de redefinição. Tente novamente.",
    resetFailed: "Não foi possível redefinir sua senha. Tente novamente.",
    signOutFailed: "Não foi possível sair. Tente novamente.",
    otherViewer: "Outra pessoa entrou neste navegador. Recarregue a página.",
  },
} satisfies typeof en;

const authStrings = { en, ptBR };

export const t = authStrings.ptBR;
