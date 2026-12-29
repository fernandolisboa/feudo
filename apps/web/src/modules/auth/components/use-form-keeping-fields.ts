import { useActionState, useEffect, useRef } from "react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { refuseWhenOffline } from "@/lib/offline-writes";
import { submitKeepingFields } from "@/lib/submit-keeping-fields";
import { t } from "../strings";

type FormAction<State> = (state: ActionState, formData: FormData) => Promise<State>;

export function useFormKeepingFields<State extends ActionState>(action: FormAction<State>) {
  const [state, dispatch, isPending] = useActionState<ActionState | State, FormData>(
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
