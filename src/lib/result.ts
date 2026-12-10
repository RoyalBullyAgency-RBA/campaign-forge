// What a call that can fail in a way the person should see gives back: the value, or the failure
// in words they can read. The caller has to look at `ok` before it can reach either, so a failure
// can't be dropped on the way. A failure nobody can act on is thrown instead.

export type Result<T, E = string> = { ok: true; value: T } | { ok: false; error: E };

export const success = <T>(value: T): Result<T, never> => ({ ok: true, value });

export const failure = <E>(error: E): Result<never, E> => ({ ok: false, error });
