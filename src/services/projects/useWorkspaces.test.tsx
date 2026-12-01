import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./workspacesService");

vi.mock("@/providers/BackendProvider", () => ({
  useBackend: () => ({ configured: true, available: true }),
}));

import type { Workspace } from "./types";
import { useWorkspaces } from "./useWorkspaces";
import { listWorkspaces } from "./workspacesService";

const research: Workspace = {
  id: "ws-1",
  name: "Research",
  description: null,
  isActive: true,
  metadata: null,
  createdAt: new Date("2026-01-01T00:00:00Z"),
};

function wrapperFor(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}

afterEach(() => {
  focusManager.setFocused(undefined);
  vi.resetAllMocks();
});

describe("useWorkspaces", () => {
  it("picks up a workspace created in another tab when the window regains focus", async () => {
    vi.mocked(listWorkspaces)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([research]);
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { result } = renderHook(() => useWorkspaces(), {
      wrapper: wrapperFor(client),
    });
    await waitFor(() => expect(result.current.data).toEqual([]));

    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    await waitFor(() => expect(result.current.data).toEqual([research]));
    expect(listWorkspaces).toHaveBeenCalledTimes(2);
  });
});
