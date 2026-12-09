// The helpers every database read goes through: a failure is thrown, never dropped, and a list is
// read whole or by pages from a data API that stops each answer at a row limit of its own.
import { describe, expect, it } from "vitest";

import { everyRow, maybe, must, ok, pageOf } from "./db";

/**
 * A list that answers like the data API: the rows asked for, never more than `limit`, and how
 * many the list holds. Each of `changes` runs after an answer, in turn, as another person's save.
 */
function listOf(start: number[], limit: number, ...changes: ((rows: number[]) => number[])[]) {
  let rows = start;
  const asked: number[] = [];
  const list = () => ({
    range: (from: number, to: number) => {
      asked.push(from);
      const answer = {
        data: rows.slice(from, Math.min(to + 1, from + limit)),
        error: null,
        count: rows.length,
      };
      rows = changes.shift()?.(rows) ?? rows;
      return Promise.resolve(answer);
    },
  });
  return { list, asked };
}

const failed = { data: null, error: { message: "permission denied for table leads" } };

describe("must, maybe and ok", () => {
  it("hand back the data", () => {
    expect(must({ data: { id: 1 }, error: null })).toEqual({ id: 1 });
    expect(maybe({ data: { id: 1 }, error: null })).toEqual({ id: 1 });
    expect(maybe({ data: null, error: null })).toBeNull();
    expect(() => ok({ error: null })).not.toThrow();
  });

  it("throw the database's own words when the call failed", () => {
    expect(() => must(failed)).toThrow("permission denied for table leads");
    expect(() => maybe(failed)).toThrow("permission denied for table leads");
    expect(() => ok(failed)).toThrow("permission denied for table leads");
  });

  it("refuse to hand back nothing as if it were something", () => {
    expect(() => must({ data: null, error: null })).toThrow("The database answered with nothing.");
  });
});

describe("everyRow", () => {
  it("reads a list that fits in one answer with one request", async () => {
    const { list, asked } = listOf([1, 2, 3], 5);
    expect(await everyRow(list)).toEqual([1, 2, 3]);
    expect(asked).toEqual([0]);
  });

  it("answers an empty list after one request", async () => {
    const { list, asked } = listOf([], 5);
    expect(await everyRow(list)).toEqual([]);
    expect(asked).toEqual([0]);
  });

  it("keeps asking from where the last answer ended, until it has as many rows as the count", async () => {
    const rows = [1, 2, 3, 4, 5, 6, 7];
    const { list, asked } = listOf(rows, 3);
    expect(await everyRow(list)).toEqual(rows);
    expect(asked).toEqual([0, 3, 6]);
  });

  it("isn't fooled by a row someone adds right after a short list was read", async () => {
    const { list, asked } = listOf([5], 3, (rows) => [9, ...rows]);
    expect(await everyRow(list)).toEqual([5]);
    expect(asked).toEqual([0]);
  });

  it("reads a long list again from its start when a row is added between two answers", async () => {
    const { list, asked } = listOf([1, 2, 3, 4], 3, (rows) => [0, ...rows]);
    expect(await everyRow(list)).toEqual([0, 1, 2, 3, 4]);
    expect(asked).toEqual([0, 3, 0, 3]);
  });

  it("gives up on a list that changes on every read", async () => {
    const grow = (rows: number[]) => [rows.length, ...rows];
    const { list } = listOf([1, 2, 3, 4], 3, grow, grow, grow, grow, grow, grow);
    await expect(everyRow(list)).rejects.toThrow("This list kept changing while it was read.");
  });

  it("says how to ask for the count when the query didn't", async () => {
    const list = () => ({
      range: () => Promise.resolve({ data: [1], error: null, count: null }),
    });
    await expect(everyRow(list)).rejects.toThrow('{ count: "exact" }');
  });

  it("throws the database's own words when a read failed", async () => {
    const list = () => ({
      range: () => Promise.resolve({ ...failed, count: null }),
    });
    await expect(everyRow(list)).rejects.toThrow("permission denied for table leads");
  });
});

describe("pageOf", () => {
  it("gives a page and says where the next one starts", async () => {
    const { list, asked } = listOf([1, 2, 3, 4, 5], 1000);
    expect(await pageOf(list, 0, 2)).toEqual({ rows: [1, 2], next: 2 });
    expect(await pageOf(list, 2, 2)).toEqual({ rows: [3, 4], next: 4 });
    expect(asked).toEqual([0, 2]);
  });

  it("says when a page is the last, even one that's exactly full", async () => {
    const { list } = listOf([1, 2, 3, 4], 1000);
    expect(await pageOf(list, 2, 2)).toEqual({ rows: [3, 4], next: null });
  });

  it("refuses a page the data API would cut short", async () => {
    const { list } = listOf([1], 1000);
    await expect(pageOf(list, 0, 1000)).rejects.toThrow("A page holds from 1 to 999 rows");
  });
});
