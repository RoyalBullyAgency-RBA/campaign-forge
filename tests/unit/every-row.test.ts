// everyRow reads a whole list from a data API that stops each answer at a row limit of its own.
import { describe, expect, it } from "vitest";

import { everyRow } from "@/data/supabase";

/** A list that answers like the data API: the rows asked for, but never more than `limit`. */
function listOf(rows: number[], limit: number) {
  const asked: [number, number][] = [];
  const list = () => ({
    range: (from: number, to: number) => {
      asked.push([from, to]);
      return Promise.resolve({
        data: rows.slice(from, Math.min(to + 1, from + limit)),
        error: null,
      });
    },
  });
  return { list, asked };
}

describe("everyRow", () => {
  it("keeps asking from where the last answer ended, until an answer is empty", async () => {
    const rows = [1, 2, 3, 4, 5, 6, 7];
    const { list, asked } = listOf(rows, 3);
    expect(await everyRow(list)).toEqual(rows);
    expect(asked.map(([from]) => from)).toEqual([0, 3, 6, 7]);
  });

  it("answers an empty list after one request", async () => {
    const { list, asked } = listOf([], 3);
    expect(await everyRow(list)).toEqual([]);
    expect(asked).toHaveLength(1);
  });

  it("throws the database's own message when a request fails", async () => {
    const failing = () => ({
      range: () => Promise.resolve({ data: null, error: { message: "permission denied" } }),
    });
    await expect(everyRow(failing)).rejects.toThrow("permission denied");
  });
});
