import { useActionState, useEffect, useRef } from "react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { refuseWhenOffline } from "@/lib/offline-writes";
import { submitKeepingFields } from "@/lib/submit-keeping-fields";
import { t } from "../strings";

type FormAction = (state: ActionState, formData: FormData) => Promise<ActionState>;

// Passwords are the one thing emptied after an error.
export function useFormKeepingFields(action: FormAction) {
  const [state, dispatch, isPending] = useActionState(
    refuseWhenOffline(action, t.errors.offline),
    initialActionState,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status !== "error") {
      return;
    }
    formRef.current
      ?.querySelectorAll<HTMLInputElement>('input[type="password"]')
      .forEach((input) => {
        input.value = "";
      });
  }, [state]);

  return {
    state,
    isPending,
    formProps: { ref: formRef, action: dispatch, onSubmit: submitKeepingFields(dispatch) },
  };
}
