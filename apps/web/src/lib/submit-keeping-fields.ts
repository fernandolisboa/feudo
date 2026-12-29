import { startTransition, type SubmitEvent } from "react";

// React empties a form after its `action` runs, even when the answer is an
// error, and leaves a controlled Base UI checkbox ticked on screen over an
// unticked input. Submitting from onSubmit keeps what the member chose.
export function submitKeepingFields(dispatch: (formData: FormData) => void) {
  return (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => {
      dispatch(formData);
    });
  };
}
