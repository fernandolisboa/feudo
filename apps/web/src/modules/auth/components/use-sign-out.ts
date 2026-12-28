import { useActionInTransition } from "@/lib/use-action-in-transition";
import { clearOfflineCopies } from "@/platform/pwa/offline-copies";
import { forgetThisDevice } from "@/platform/pwa/push-device";
// Direct file import, not the auth module's index: this file is bundled for
// the client, and the auth index also re-exports getCurrentSession, which
// reaches "next/headers". signOutAction is itself a "use server" export,
// safe to import directly either way.
import { signOutAction } from "../actions";
import { t } from "../strings";

export function useSignOut(next?: string) {
  const { errorMessage, isPending, run } = useActionInTransition(t.errors.signOutFailed);

  // The copies and the notifications go even when the sign-out itself cannot
  // reach the server: whoever pressed Sair is leaving this browser (ADR-0007,
  // ADR-0012). Feudo forgets the device before the session ends, since only
  // the session says whose it is.
  function signOut() {
    const clearing = Promise.all([clearOfflineCopies(), forgetThisDevice().catch(() => undefined)]);
    run(async () => {
      await clearing;
      return signOutAction(next);
    });
  }

  return { errorMessage, isPending, signOut };
}
