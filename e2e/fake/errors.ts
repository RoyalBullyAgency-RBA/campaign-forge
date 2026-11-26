/** The app asked for something the fake does not answer. It always fails the test. */
export class UnknownRequest extends Error {}

/** An error the real backend would answer with. */
export class BackendError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: string | null;

  constructor(status: number, code: string, message: string, details: string | null = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** A RAISE EXCEPTION in a trigger or a database function. */
export const raised = (message: string, code = "P0001") =>
  new BackendError(code === "42501" ? 403 : 400, code, message);
