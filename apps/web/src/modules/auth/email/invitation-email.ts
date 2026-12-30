import { t } from "../strings";
import { isPlainName } from "./invitation-name";
import { renderEmail, type EmailCopy } from "./render";

export type InvitationEmail = EmailCopy;

function describeRolePtBR(role: string): string {
  if (role === "admin" || role === "member") {
    return t.roleLabels[role];
  }
  return role;
}

function invitationCopy(namesInviter: boolean, namesHousehold: boolean): EmailCopy {
  if (namesInviter) {
    return namesHousehold ? t.invitationEmail : t.invitationEmailWithoutHousehold;
  }
  return namesHousehold ? t.invitationEmailWithoutInviter : t.invitationEmailWithoutNames;
}

export function buildInvitationEmail(params: {
  url: string;
  householdName: string;
  inviterName: string;
  role: string;
  expiresIn: string;
}): InvitationEmail {
  return renderEmail(
    invitationCopy(isPlainName(params.inviterName), isPlainName(params.householdName)),
    {
      url: params.url,
      householdName: params.householdName,
      inviterName: params.inviterName,
      role: describeRolePtBR(params.role),
      expiresIn: params.expiresIn,
    },
  );
}
