import { and, eq } from "drizzle-orm";

import { accountKind, resolveAccountPeople, type AccountKind } from "@feudo/core";

import { member, user } from "@/modules/auth/schema";
import type { HouseholdScope } from "@/modules/households";
import { bankAccount, bankAccountPerson, bankConnection } from "@/modules/sync/schema";
import type { DatabaseOrTransaction } from "@/platform/db/client";

export type AccountPeople = {
  accountId: string;
  kind: AccountKind;
  // The connection's owner first, the others by name.
  people: { userId: string; name: string }[];
  pickedMemberIds: string[];
  heldCopyOwnerIds: string[];
};

// Who each of the household's accounts belongs to: the one reading of the
// rules, for Contas and for the calculations alike.
export async function readAccountPeople(
  db: DatabaseOrTransaction,
  scope: HouseholdScope,
): Promise<AccountPeople[]> {
  const [accounts, picked, heldCopies] = await Promise.all([
    db
      .select({
        id: bankAccount.id,
        label: bankAccount.label,
        sharedKind: bankAccount.sharedKind,
        ownerId: bankConnection.userId,
        ownerName: user.name,
      })
      .from(bankAccount)
      .innerJoin(bankConnection, eq(bankConnection.id, bankAccount.connectionId))
      .innerJoin(user, eq(user.id, bankConnection.userId))
      .where(eq(bankAccount.householdId, scope.householdId)),
    db
      .select({
        accountId: bankAccountPerson.accountId,
        memberId: member.id,
        userId: member.userId,
        name: user.name,
      })
      .from(bankAccountPerson)
      .innerJoin(
        bankAccount,
        and(
          eq(bankAccount.id, bankAccountPerson.accountId),
          eq(bankAccount.householdId, bankAccountPerson.householdId),
        ),
      )
      .innerJoin(
        member,
        and(
          eq(member.id, bankAccountPerson.memberId),
          eq(member.organizationId, bankAccountPerson.householdId),
        ),
      )
      .innerJoin(user, eq(user.id, member.userId))
      .where(eq(bankAccountPerson.householdId, scope.householdId)),
    db
      .select({
        accountId: bankAccount.sameAsAccountId,
        userId: member.userId,
        name: user.name,
      })
      .from(bankAccount)
      .innerJoin(bankConnection, eq(bankConnection.id, bankAccount.connectionId))
      .innerJoin(
        member,
        and(
          eq(member.userId, bankConnection.userId),
          eq(member.organizationId, bankAccount.heldOutHouseholdId),
        ),
      )
      .innerJoin(user, eq(user.id, member.userId))
      .where(eq(bankAccount.heldOutHouseholdId, scope.householdId)),
  ]);

  return accounts.map((account) => {
    const own = picked.filter((person) => person.accountId === account.id);
    const copies = heldCopies.filter((copy) => copy.accountId === account.id);
    const names = new Map(
      [...own, ...copies].map((person) => [person.userId, person.name] as const),
    ).set(account.ownerId, account.ownerName);
    const kind = accountKind(account.label, account.sharedKind);
    const nameOf = (userId: string) => names.get(userId) ?? "";
    const [ownerId, ...others] = resolveAccountPeople({
      kind,
      ownerId: account.ownerId,
      pickedIds: own.map((person) => person.userId),
      copyOwnerIds: copies.map((copy) => copy.userId),
    });
    others.sort((a, b) => nameOf(a).localeCompare(nameOf(b), "pt-BR") || a.localeCompare(b));
    return {
      accountId: account.id,
      kind,
      people: [ownerId, ...others].map((userId) => ({ userId, name: nameOf(userId) })),
      pickedMemberIds: kind === "individual" ? [] : own.map((person) => person.memberId),
      heldCopyOwnerIds: copies.map((copy) => copy.userId),
    };
  });
}
