import { describe, it, expect, vi, beforeEach } from "vitest";

type Row = Record<string, unknown>;

interface Result<T> {
  data: T;
  error: null;
}

/** The part of Supabase's query builder that peopleProfilesApi calls, over in-memory tables. */
interface FakeQuery extends PromiseLike<Result<Row[]>> {
  select: () => FakeQuery;
  order: () => FakeQuery;
  eq: (col: string, val: unknown) => FakeQuery;
  in: (col: string, vals: unknown[]) => FakeQuery;
  maybeSingle: () => Promise<Result<Row | null>>;
}

const tables: Record<string, Row[]> = {
  people_profiles: [],
  people_profile_versions: [],
};

function builder(table: string): FakeQuery {
  let rows = [...(tables[table] ?? [])];
  const api: FakeQuery = {
    select: () => api,
    order: () => api,
    eq: (col, val) => {
      rows = rows.filter((r) => r[col] === val);
      return api;
    },
    in: (col, vals) => {
      rows = rows.filter((r) => vals.includes(r[col]));
      return api;
    },
    maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
    then: (onfulfilled, onrejected) => Promise.resolve({ data: rows, error: null }).then(onfulfilled, onrejected),
  };
  return api;
}

const rpcMock = vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ error: null }>>().mockResolvedValue({
  error: null,
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => builder(table),
    rpc: (fn: string, args: Record<string, unknown>) => rpcMock(fn, args),
  },
}));

import {
  fetchSelectablePeopleProfiles,
  fetchCampaignProfilePin,
  setCampaignProfileVersion,
} from "./peopleProfilesApi";

beforeEach(() => {
  rpcMock.mockClear();
  tables["people_profiles"] = [
    { id: "p1", team_id: "team-1", display_name: "Ada", availability: "active", current_version_id: "v1" },
    { id: "p2", team_id: "team-1", display_name: "No import", availability: "active", current_version_id: null },
    { id: "p3", team_id: "team-1", display_name: "Gone", availability: "revoked", current_version_id: "v3" },
    { id: "p4", team_id: "team-2", display_name: "Other team", availability: "active", current_version_id: "v4" },
  ];
  tables["people_profile_versions"] = [
    { id: "v1", version: 2, people_profile_id: "p1" },
    { id: "v0", version: 1, people_profile_id: "p1" },
    { id: "v3", version: 1, people_profile_id: "p3" },
    { id: "v4", version: 1, people_profile_id: "p4" },
  ];
});

describe("Content Voice selection", () => {
  it("offers only Ready profiles of the active team", async () => {
    const list = await fetchSelectablePeopleProfiles("team-1", "connected");
    expect(list.map((p) => p.display_name)).toEqual(["Ada"]);
    expect(list[0]).toMatchObject({ current_version_id: "v1", current_version: 2 });
  });

  it("offers nothing from another team", async () => {
    const list = await fetchSelectablePeopleProfiles("team-3", "connected");
    expect(list).toEqual([]);
  });

  it("offers nothing while the connection is revoked", async () => {
    const list = await fetchSelectablePeopleProfiles("team-1", "revoked");
    expect(list).toEqual([]);
  });
});

describe("pinned version resolution", () => {
  it("keeps the pinned version and reports a newer import", async () => {
    const pin = await fetchCampaignProfilePin("v0");
    expect(pin).toMatchObject({ version: 1, latest_version: 2, display_name: "Ada", availability: "active" });
  });

  it("reports a revoked source as not active", async () => {
    const pin = await fetchCampaignProfilePin("v3");
    expect(pin?.availability).toBe("revoked");
  });

  it("returns null when the pinned version is unreadable", async () => {
    expect(await fetchCampaignProfilePin("missing")).toBeNull();
  });
});

describe("repinning", () => {
  it("goes through the validated server action", async () => {
    await setCampaignProfileVersion("camp-1", "v1");
    expect(rpcMock).toHaveBeenCalledWith("campaign_set_people_profile_version", {
      p_campaign_id: "camp-1",
      p_version_id: "v1",
    });
  });

  it("supports clearing the pin", async () => {
    await setCampaignProfileVersion("camp-1", null);
    expect(rpcMock).toHaveBeenCalledWith("campaign_set_people_profile_version", {
      p_campaign_id: "camp-1",
      p_version_id: null,
    });
  });
});
