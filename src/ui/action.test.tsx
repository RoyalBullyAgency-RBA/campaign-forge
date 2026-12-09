// A control is off until the page is hydrated and while its own work runs, and a failure is shown.
import { fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";

import { ActionButton, ActionForm } from "./action";

/** Work that goes on until the test ends it. */
function work() {
  const started: number[] = [];
  const endings: { finish: () => void; fail: (error: Error) => void }[] = [];
  const run = () => {
    started.push(started.length);
    return new Promise<void>((finish, fail) => endings.push({ finish, fail }));
  };
  return { run, started, endings };
}

describe("ActionButton", () => {
  it("is off in the page the server sends, before the browser has made it work", () => {
    const html = renderToString(<ActionButton onClick={() => undefined}>Save</ActionButton>);
    expect(html).toContain("disabled");
  });

  it("runs its work once, stays off while it runs, and comes back when it ends", async () => {
    const { run, started, endings } = work();
    render(<ActionButton onClick={run}>Save</ActionButton>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(started).toHaveLength(1);
    expect(button).toBeDisabled();
    endings[0]?.finish();
    await vi.waitFor(() => expect(button).toBeEnabled());
  });

  it("shows why its work failed", async () => {
    const shown = vi.spyOn(toast, "error").mockReturnValue("");
    const { run, endings } = work();
    render(<ActionButton onClick={run}>Save</ActionButton>);
    const button = screen.getByRole("button", { name: "Save" });
    fireEvent.click(button);
    endings[0]?.fail(new Error("The name is taken"));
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
  it("runs its work on submit, with its submit button off until the work ends", async () => {
    const { run, started, endings } = work();
    render(
      <ActionForm onSubmit={run} aria-label="Rename">
        <ActionButton type="submit">Rename</ActionButton>
      </ActionForm>,
    );
    const button = screen.getByRole("button", { name: "Rename" });
    fireEvent.submit(screen.getByRole("form", { name: "Rename" }));
    expect(started).toHaveLength(1);
    expect(button).toBeDisabled();
    fireEvent.submit(screen.getByRole("form", { name: "Rename" }));
    expect(started).toHaveLength(1);
    endings[0]?.finish();
    await vi.waitFor(() => expect(button).toBeEnabled());
  });

  it("leaves a plain button in it alone while the form's work runs", () => {
    const { run } = work();
    render(
      <ActionForm onSubmit={run} aria-label="Rename">
        <ActionButton type="button">Cancel</ActionButton>
      </ActionForm>,
    );
    fireEvent.submit(screen.getByRole("form", { name: "Rename" }));
    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
  });
});
