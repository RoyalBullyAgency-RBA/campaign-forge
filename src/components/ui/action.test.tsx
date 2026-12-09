// A control is off until the page is ready and while its own work runs, and a failure is shown.
import { fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";

import { ActionButton, ActionForm } from "./action";

/** Work that goes on until the test ends it. */
function work() {
  const started: number[] = [];
  const finishers: { finish: () => void; fail: (error: Error) => void }[] = [];
  const run = () => {
    started.push(started.length);
    return new Promise<void>((finish, fail) => finishers.push({ finish, fail }));
  };
  return { run, started, finishers };
}

describe("ActionButton", () => {
  it("is off in the page the server sends, before the browser has made it work", () => {
    const html = renderToString(<ActionButton onClick={() => undefined}>Save</ActionButton>);
    expect(html).toContain("disabled");
  });

  it("runs its work once, stays off while it runs, and comes back when it ends", async () => {
    const { run, started, finishers } = work();
    render(<ActionButton onClick={run}>Save</ActionButton>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(started).toHaveLength(1);
    expect(button).toBeDisabled();
    finishers[0]?.finish();
    await vi.waitFor(() => expect(button).toBeEnabled());
  });

  it("shows why its work failed", async () => {
    const shown = vi.spyOn(toast, "error").mockReturnValue("");
    const { run, finishers } = work();
    render(<ActionButton onClick={run}>Save</ActionButton>);
    const button = screen.getByRole("button", { name: "Save" });
    fireEvent.click(button);
    finishers[0]?.fail(new Error("The name is taken"));
    await vi.waitFor(() => expect(button).toBeEnabled());
    expect(shown).toHaveBeenCalledWith("The name is taken");
  });

  it("stays off when it's told to, whatever its work is doing", () => {
    render(
      <ActionButton disabled onClick={() => undefined}>
        Save
      </ActionButton>,
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});

describe("ActionForm", () => {
  it("has its submit button off in the page the server sends, so Enter loads nothing", () => {
    const html = renderToString(
      <ActionForm onSubmit={() => undefined}>
        <ActionButton type="submit">Join</ActionButton>
      </ActionForm>,
    );
    expect(html).toContain("disabled");
  });

  it("runs its work on submit, with its submit button off until the work ends", async () => {
    const { run, started, finishers } = work();
    render(
      <ActionForm onSubmit={run} aria-label="Join">
        <ActionButton type="submit">Join</ActionButton>
        <ActionButton type="button">Cancel</ActionButton>
      </ActionForm>,
    );
    const form = screen.getByRole("form", { name: "Join" });
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(started).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Join" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
    finishers[0]?.finish();
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Join" })).toBeEnabled());
  });
});
