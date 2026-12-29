// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useActionState, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Checkbox } from "./checkbox";

afterEach(() => {
  cleanup();
});

type Sent = (value: FormDataEntryValue | null) => void;

function FailingForm({ onSent }: { onSent: Sent }) {
  const [checked, setChecked] = useState(false);
  const [attempts, formAction] = useActionState((count: number, formData: FormData) => {
    onSent(formData.get("agreed"));
    return count + 1;
  }, 0);

  return (
    <form action={formAction}>
      <Checkbox name="agreed" checked={checked} onCheckedChange={setChecked} />
      <button type="submit">send</button>
      <output>{attempts}</output>
    </form>
  );
}

async function submit(attempt: number) {
  fireEvent.click(screen.getByRole("button", { name: "send" }));
  await waitFor(() => {
    expect(screen.getByRole("status").textContent).toBe(String(attempt));
  });
}

describe("controlled Checkbox in a form action", () => {
  it("still sends its value on the submit after a failed one", async () => {
    const onSent = vi.fn<Sent>();
    render(<FailingForm onSent={onSent} />);
    fireEvent.click(screen.getByRole("checkbox"));

    await submit(1);
    await submit(2);

    expect(onSent.mock.calls).toEqual([["on"], ["on"]]);
  });

  it("still sends nothing once unticked", async () => {
    const onSent = vi.fn<Sent>();
    render(<FailingForm onSent={onSent} />);
    fireEvent.click(screen.getByRole("checkbox"));
    await submit(1);
    fireEvent.click(screen.getByRole("checkbox"));

    await submit(2);
    await submit(3);

    expect(onSent.mock.calls).toEqual([["on"], [null], [null]]);
  });
});
