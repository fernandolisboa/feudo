export type AccountKind = "individual" | "joint" | "shared";

// A shared label saved without a kind is a joint account.
export function accountKind(
  label: "individual" | "shared",
  sharedKind: "joint" | "shared" | null,
): AccountKind {
  return label === "individual" ? "individual" : (sharedKind ?? "joint");
}

// Who an account belongs to, its connection's owner first.
export function resolveAccountPeople(account: {
  kind: AccountKind;
  ownerId: string;
  pickedIds: readonly string[];
  copyOwnerIds: readonly string[];
}): [string, ...string[]] {
  const { kind, ownerId, pickedIds, copyOwnerIds } = account;
  if (kind === "individual") {
    return [ownerId];
  }
  const others = new Set([...pickedIds, ...copyOwnerIds]);
  others.delete(ownerId);
  return [ownerId, ...others];
}
