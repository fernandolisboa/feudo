import { startTransition, useActionState, useEffect, useRef, type SubmitEvent } from "react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { refuseWhenOffline } from "@/lib/offline-writes";
import { t } from "../strings";

type FormAction = (state: ActionState, formData: FormData) => Promise<ActionState>;

// React empties a form after its `action` runs, even when the answer is an
// error. Submitting from onSubmit keeps what was typed; passwords are the one
// thing still emptied.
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

  function onSubmit(event: SubmitEvent<HTMLFormElement>): void {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => {
      dispatch(formData);
    });
  }

  return { state, isPending, formProps: { ref: formRef, action: dispatch, onSubmit } };
}
