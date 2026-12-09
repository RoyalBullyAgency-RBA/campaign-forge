// everyRow reads a whole list from a data API that stops each answer at a row limit of its own.
import { describe, expect, it } from "vitest";

import { everyRow } from "@/data/supabase";

/**
 * A list that answers like the data API: the rows asked for, never more than `limit`, and how
 * many rows the list holds. `changes` run in turn, one after each answer, as other people's
 * saves would.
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

  it("gives up on a list that changes every time it's read", async () => {
    const add = (rows: number[]) => [0, ...rows];
    const { list } = listOf([1, 2, 3, 4], 3, add, add, add, add, add, add);
    await expect(everyRow(list)).rejects.toThrow("kept changing");
  });

  it("refuses a list that wasn't asked for its count", async () => {
    const uncounted = () => ({
      range: () => Promise.resolve({ data: [1], error: null, count: null }),
    });
    await expect(everyRow(uncounted)).rejects.toThrow('{ count: "exact" }');
  });

  it("throws the database's own message when a request fails", async () => {
    const failing = () => ({
      range: () =>
        Promise.resolve({ data: null, error: { message: "permission denied" }, count: null }),
    });
    await expect(everyRow(failing)).rejects.toThrow("permission denied");
  });
});
