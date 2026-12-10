// A refresh after a change reads again, even when a read is already on its way.
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { refreshed } from "./refreshed";

/** A read whose answer the test gives when it chooses. */
function pending() {
  let answer: (rows: string[]) => void = () => undefined;
  const promise = new Promise<string[]>((done) => {
    answer = done;
  });
  return { promise, answer: (rows: string[]) => answer(rows) };
}

describe("refreshed", () => {
  it("drops a first read that began before the change, and reads again", async () => {
    const queryClient = new QueryClient();
    const reads = [pending(), pending()];
    const asked: number[] = [];
    const list = new QueryObserver(queryClient, {
      queryKey: ["invites"],
      queryFn: () => {
        asked.push(asked.length);
        return reads[asked.length - 1]?.promise ?? [];
      },
    });
    const stop = list.subscribe(() => undefined);
    expect(asked).toHaveLength(1);

    // Someone saves while the list is still loading, and the save's refresh begins.
    const refresh = refreshed(queryClient, [["invites"]]);
    // The first read asked before the save, so its answer lacks the new row. It arrives late.
    reads[0]?.answer(["old"]);
    reads[1]?.answer(["old", "new"]);
    await refresh;

    expect(asked).toHaveLength(2);
    expect(queryClient.getQueryData(["invites"])).toEqual(["old", "new"]);
    stop();
    queryClient.clear();
  });

  it("reads a loaded list again", async () => {
    const queryClient = new QueryClient();
    const answers = [["old"], ["old", "new"]];
    const list = new QueryObserver(queryClient, {
      queryKey: ["invites"],
      queryFn: () => answers.shift() ?? [],
    });
    const stop = list.subscribe(() => undefined);
    await expect.poll(() => queryClient.getQueryData(["invites"])).toEqual(["old"]);

    await refreshed(queryClient, [["invites"]]);

    expect(queryClient.getQueryData(["invites"])).toEqual(["old", "new"]);
    stop();
    queryClient.clear();
  });
});
