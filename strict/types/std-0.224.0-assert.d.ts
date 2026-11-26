// The parts of https://deno.land/std@0.224.0/assert/mod.ts the function tests use.

export declare function assert(expr: unknown, msg?: string): asserts expr;

export declare function assertEquals<T>(
  actual: T,
  expected: T,
  msg?: string,
  options?: { formatter?: (value: unknown) => string },
): void;

export declare function assertNotEquals<T>(actual: T, expected: T, msg?: string): void;
