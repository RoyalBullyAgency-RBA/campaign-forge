import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { PeopleConnectionStatus, PeopleConnectionSummary, PeopleProfileListItem } from "@/lib/peopleProfilesApi";

const authState = {
  user: { id: "u1" },
  activeTeamId: "team-1" as string | null,
  canManageActiveTeam: false,
};

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => authState,
}));

function connection(status: string, lastErrorCode: string | null): PeopleConnectionSummary {
  return {
    id: "c1",
    team_id: "team-1",
    provider: "people_cloner",
    status,
    token_prefix: "pc_live_ab",
    last_synced_at: null,
    last_checked_at: null,
    last_error_code: lastErrorCode,
  };
}

interface QueryState<T> {
  data: T | undefined;
  isLoading: boolean;
  isError: boolean;
}

const connectionState: QueryState<PeopleConnectionStatus> = {
  data: { connected: true, connection: connection("connected", null) },
  isLoading: false,
  isError: false,
};
const profilesState: QueryState<PeopleProfileListItem[]> = {
  data: [],
  isLoading: false,
  isError: false,
};

vi.mock("@/hooks/usePeopleProfiles", () => ({
  usePeopleConnection: () => ({ ...connectionState, refetch: vi.fn() }),
  usePeopleProfilesList: () => ({ ...profilesState, refetch: vi.fn() }),
  usePeopleProfileDetail: () => ({ data: null, isLoading: false, isError: false, refetch: vi.fn() }),
}));

import PeopleProfilesPage from "./PeopleProfilesPage";

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PeopleProfilesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("PeopleProfilesPage", () => {
  beforeEach(() => {
    authState.activeTeamId = "team-1";
    authState.canManageActiveTeam = false;
    connectionState.data = {
      connected: true,
      connection: connection("connected", null),
    };
    profilesState.data = [];
  });

  it("requires a team workspace when none is active", () => {
    authState.activeTeamId = null;
    renderPage();
    expect(screen.getByText(/team workspace is required/i)).toBeInTheDocument();
  });

  it("hides owner/admin controls from plain members", () => {
    renderPage();
    expect(screen.queryByRole("button", { name: /sync now/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /disconnect/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /rotate token/i })).toBeNull();
  });

  it("shows owner/admin controls when the user can manage the team", () => {
    authState.canManageActiveTeam = true;
    renderPage();
    expect(screen.getByRole("button", { name: /sync now/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /rotate token/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /disconnect/i })).toBeInTheDocument();
  });

  it("explains the three onboarding steps when there is nothing imported", () => {
    renderPage();
    expect(screen.getByText(/integration token in People Cloner/i)).toBeInTheDocument();
  });

  it("surfaces a revoked connection as reconnect required", () => {
    connectionState.data = {
      connected: true,
      connection: connection("revoked", "unauthorized"),
    };
    renderPage();
    expect(screen.getByText(/reconnect required/i)).toBeInTheDocument();
    expect(screen.getByText(/rejected the stored token/i)).toBeInTheDocument();
  });

  it("lists profiles with status and version", () => {
    profilesState.data = [
      { id: "p1", display_name: "Dana Reed", availability: "active", current_version: 2, latest_version: 3, last_seen_at: null, updated_at: "", status: "update_available" },
    ];
    renderPage();
    expect(screen.getByText("Dana Reed")).toBeInTheDocument();
    expect(screen.getByText("Update available")).toBeInTheDocument();
    expect(screen.getByText("v2")).toBeInTheDocument();
  });
});
