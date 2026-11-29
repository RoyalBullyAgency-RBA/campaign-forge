// The parts of https://deno.land/std@0.224.0/assert/mod.ts the function tests use.

export declare function assert(expr: unknown, msg?: string): asserts expr;

export declare function assertEquals<T>(
  actual: T,
  expected: T,
  msg?: string,
  options?: { formatter?: (value: unknown) => string },
): void;

export declare function assertNotEquals<T>(actual: T, expected: T, msg?: string): void;

export declare function assertMatch(actual: string, expected: RegExp, msg?: string): void;

export declare function assertStringIncludes(actual: string, expected: string, msg?: string): void;

export declare function assertRejects(fn: () => PromiseLike<unknown>, msg?: string): Promise<unknown>;
export declare function assertRejects<E extends Error>(
  fn: () => PromiseLike<unknown>,
  ErrorClass: abstract new (...args: never[]) => E,
  msgIncludes?: string,
  msg?: string,
): Promise<E>;
