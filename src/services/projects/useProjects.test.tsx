import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./projectsService");
vi.mock("./useProjectContributors", () => ({
  useRecordProjectContribution: () => vi.fn(),
}));
vi.mock("./workspacesService");

const removeFavorite = vi.fn().mockResolvedValue(undefined);
vi.mock("@/hooks/useFavorites", () => ({
  useFavorites: () => ({ removeFavorite }),
}));

vi.mock("@/hooks/useRecentlyViewed", () => ({
  removeRecentlyViewed: vi.fn(),
}));

const notify = vi.fn();
vi.mock("@/hooks/useToastNotification", () => ({
  default: () => notify,
}));

const defaultBackend = {
  configured: true,
  available: true,
  backendUrl: "https://first.example",
};
let backend = defaultBackend;
vi.mock("@/providers/BackendProvider", () => ({
  useBackend: () => backend,
}));

import { removeRecentlyViewed } from "@/hooks/useRecentlyViewed";

import { ProjectsApiError } from "./errors";
import * as projectsService from "./projectsService";
import type {
  ListProjectsParams,
  Project,
  ProjectPage,
  Workspace,
} from "./types";
import { useProjectAuthor } from "./useProjectAuthor";
import {
  useCreateProject,
  useDeleteProject,
  useProject,
  useProjects,
  useUpdateProject,
  useUpdateProjectMetadata,
} from "./useProjects";
import { useWorkspace, useWorkspaces } from "./useWorkspaces";
import * as workspacesService from "./workspacesService";

const workspace: Workspace = {
  id: "w1",
  name: "Research",
  description: null,
  isActive: true,
  metadata: null,
  createdAt: new Date("2024-01-02T03:04:05Z"),
};

const project: Project = {
  id: "p1",
  workspaceId: "w1",
  name: "My Project",
  description: null,
  createdBy: null,
  origin: "user",
  createdAt: new Date("2024-01-02T03:04:05Z"),
  updatedAt: new Date("2024-02-03T04:05:06Z"),
  resourceCounts: {},
  metadata: null,
};

const projectPage: ProjectPage = {
  items: [project],
  nextPageToken: null,
  totalCount: 1,
};

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function makeImpatientClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retryDelay: 0 },
      mutations: { retry: false },
    },
  });
}

function wrapperFor(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  backend = defaultBackend;
});

describe("workspace query hooks", () => {
  it("useWorkspaces returns mapped list", async () => {
    vi.mocked(workspacesService.listWorkspaces).mockResolvedValue([workspace]);

    const { result } = renderHook(() => useWorkspaces(), {
      wrapper: wrapperFor(makeClient()),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([workspace]);
  });

  it("requests the new backend's workspaces after a switch", async () => {
    const nextWorkspace = { ...workspace, id: "w2", name: "Design" };
    vi.mocked(workspacesService.listWorkspaces)
      .mockResolvedValueOnce([workspace])
      .mockResolvedValueOnce([nextWorkspace]);
    const { result, rerender } = renderHook(() => useWorkspaces(), {
      wrapper: wrapperFor(makeClient()),
    });
    await waitFor(() => expect(result.current.data).toEqual([workspace]));

    backend = { ...defaultBackend, backendUrl: "https://second.example" };
    rerender();

    await waitFor(() => expect(result.current.data).toEqual([nextWorkspace]));
    expect(workspacesService.listWorkspaces).toHaveBeenLastCalledWith(
      backend.backendUrl,
    );
  });

  it("useWorkspace is disabled without an id", () => {
    const { result } = renderHook(() => useWorkspace(undefined), {
      wrapper: wrapperFor(makeClient()),
    });

    expect(result.current.fetchStatus).toBe("idle");
    expect(workspacesService.getWorkspace).not.toHaveBeenCalled();
  });

  it("useWorkspace fetches when given an id", async () => {
    vi.mocked(workspacesService.getWorkspace).mockResolvedValue(workspace);

    const { result } = renderHook(() => useWorkspace("w1"), {
      wrapper: wrapperFor(makeClient()),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(workspacesService.getWorkspace).toHaveBeenCalledWith("w1");
  });

  it("is disabled when the backend is unavailable", () => {
    backend = { ...defaultBackend, available: false };
    const { result } = renderHook(() => useWorkspaces(), {
      wrapper: wrapperFor(makeClient()),
    });

    expect(result.current.fetchStatus).toBe("idle");
    expect(workspacesService.listWorkspaces).not.toHaveBeenCalled();
  });
});

describe("project query hooks", () => {
  it("resolves the current creator on each selected backend", async ({
    onTestFinished,
  }) => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ id: "alice", permissions: [] }))
      .mockResolvedValueOnce(Response.json({ id: "bob", permissions: [] }));
    onTestFinished(() => fetch.mockRestore());

    const { result, rerender } = renderHook(() => useProjectAuthor(), {
      wrapper: wrapperFor(makeClient()),
    });
    await waitFor(() => expect(result.current.createdBy).toBe("alice"));

    backend = { ...defaultBackend, backendUrl: "https://second.example" };
    rerender();
    expect(result.current.createdBy).toBeUndefined();
    await waitFor(() => expect(result.current.createdBy).toBe("bob"));
    const urls = fetch.mock.calls.map(([request]) => (request as Request).url);
    expect(urls).toEqual([
      `${defaultBackend.backendUrl}/api/users/me`,
      `${backend.backendUrl}/api/users/me`,
    ]);
  });

  it("keeps the visible page while paging within the same project list", async () => {
    vi.mocked(projectsService.listProjects)
      .mockResolvedValueOnce(projectPage)
      .mockImplementation(() => new Promise(() => {}));
    const filters: ListProjectsParams = {
      workspaceId: "w1",
      createdBy: "me@example.com",
    };
    const { result, rerender } = renderHook((params) => useProjects(params), {
      initialProps: filters,
      wrapper: wrapperFor(makeClient()),
    });
    await waitFor(() => expect(result.current.data).toEqual(projectPage));

    rerender({ ...filters, pageToken: "next" });
    expect(result.current.isFetching).toBe(true);
    expect(result.current.data).toEqual(projectPage);

    rerender({ workspaceId: "w1" });
    expect(result.current.data).toBeUndefined();
  });

  it("useProjects returns a page", async () => {
    vi.mocked(projectsService.listProjects).mockResolvedValue(projectPage);

    const { result } = renderHook(() => useProjects({ workspaceId: "w1" }), {
      wrapper: wrapperFor(makeClient()),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(projectsService.listProjects).toHaveBeenCalledWith(
      { workspaceId: "w1" },
      backend.backendUrl,
    );
    expect(result.current.data).toEqual(projectPage);
  });

  it("requests a fresh project list when the backend changes", async () => {
    const nextBackendPage = { ...projectPage, items: [], totalCount: 0 };
    vi.mocked(projectsService.listProjects)
      .mockResolvedValueOnce(projectPage)
      .mockResolvedValueOnce(nextBackendPage);
    const { result, rerender } = renderHook(() => useProjects(), {
      wrapper: wrapperFor(makeClient()),
    });
    await waitFor(() => expect(result.current.data).toEqual(projectPage));

    backend = { ...defaultBackend, backendUrl: "https://second.example" };
    rerender();
    await waitFor(() => expect(result.current.data).toEqual(nextBackendPage));
    expect(projectsService.listProjects).toHaveBeenLastCalledWith(
      {},
      backend.backendUrl,
    );
  });

  it("useProject fetches by id", async () => {
    vi.mocked(projectsService.getProject).mockResolvedValue(project);

    const { result } = renderHook(() => useProject("p1"), {
      wrapper: wrapperFor(makeClient()),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(project);
  });

  it("useProject takes a 404 as the answer and does not ask again", async () => {
    vi.mocked(projectsService.getProject).mockRejectedValue(
      new ProjectsApiError("not found", 404),
    );

    const { result } = renderHook(() => useProject("missing"), {
      wrapper: wrapperFor(makeImpatientClient()),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(projectsService.getProject).toHaveBeenCalledTimes(1);
  });

  it("useProject asks again when the backend merely faltered", async () => {
    vi.mocked(projectsService.getProject).mockRejectedValue(
      new ProjectsApiError("gateway", 502),
    );

    const { result } = renderHook(() => useProject("p1"), {
      wrapper: wrapperFor(makeImpatientClient()),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(projectsService.getProject).toHaveBeenCalledTimes(4);
  });

  it("useProjects takes a refused list as the answer", async () => {
    vi.mocked(projectsService.listProjects).mockRejectedValue(
      new ProjectsApiError("forbidden", 403),
    );

    const { result } = renderHook(() => useProjects(), {
      wrapper: wrapperFor(makeImpatientClient()),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(projectsService.listProjects).toHaveBeenCalledTimes(1);
  });
});

describe("project mutation hooks", () => {
  it("useCreateProject invalidates the projects list on success", async () => {
    vi.mocked(projectsService.createProject).mockResolvedValue(project);
    const client = makeClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");

    const { result } = renderHook(() => useCreateProject(), {
      wrapper: wrapperFor(client),
    });

    await act(async () => {
      await result.current.mutateAsync({ workspaceId: "w1", name: "P" });
    });

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["projects"] });
  });

  describe("useCreateProject refused", () => {
    async function createRefused(error: Error, client = makeClient()) {
      vi.mocked(projectsService.createProject).mockRejectedValue(error);
      const { result } = renderHook(() => useCreateProject(), {
        wrapper: wrapperFor(client),
      });

      await act(async () => {
        await result.current
          .mutateAsync({ workspaceId: "w-retired", name: "P" })
          .catch(() => undefined);
      });
    }

    it("says why the backend refused", async () => {
      await createRefused(
        new ProjectsApiError(
          "Failed to create project: Workspace 'Legacy' is no longer accepting new projects.",
          422,
        ),
      );

      expect(notify).toHaveBeenCalledWith(
        "Failed to create project: Workspace 'Legacy' is no longer accepting new projects.",
        "error",
      );
    });

    it("keeps a generic message for a failure that never reached the API", async () => {
      await createRefused(new TypeError("Failed to fetch"));

      expect(notify).toHaveBeenCalledWith("Failed to create project", "error");
    });

    it("asks for the workspaces again", async () => {
      const client = makeClient();
      const invalidate = vi.spyOn(client, "invalidateQueries");

      await createRefused(new ProjectsApiError("refused", 422), client);

      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["workspaces"] });
    });
  });

  it("useUpdateProject invalidates list and detail", async () => {
    vi.mocked(projectsService.updateProject).mockResolvedValue(project);
    const client = makeClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");

    const { result } = renderHook(() => useUpdateProject(), {
      wrapper: wrapperFor(client),
    });

    await act(async () => {
      await result.current.mutateAsync({ id: "p1", input: { name: "New" } });
    });

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["projects"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["projects", "p1"] });
  });

  describe("useUpdateProjectMetadata", () => {
    it("changes the metadata as it is now, then invalidates list and detail", async () => {
      vi.mocked(projectsService.getProject).mockResolvedValue({
        ...project,
        metadata: { pinned: true },
      });
      vi.mocked(projectsService.updateProject).mockResolvedValue(project);
      const client = makeClient();
      const invalidate = vi.spyOn(client, "invalidateQueries");
      const { result } = renderHook(() => useUpdateProjectMetadata(), {
        wrapper: wrapperFor(client),
      });

      await act(async () => {
        await result.current.mutateAsync({
          id: "p1",
          name: "New",
          change: (metadata) => ({ ...metadata, archived: true }),
        });
      });

      expect(projectsService.updateProject).toHaveBeenCalledWith("p1", {
        name: "New",
        metadata: { pinned: true, archived: true },
      });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["projects"] });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["projects", "p1"] });
    });

    it("says so when the project can't be read or saved", async () => {
      vi.mocked(projectsService.getProject).mockRejectedValue(
        new Error("down"),
      );
      const { result } = renderHook(() => useUpdateProjectMetadata(), {
        wrapper: wrapperFor(makeClient()),
      });

      await act(async () => {
        await result.current
          .mutateAsync({ id: "p1", change: (metadata) => ({ ...metadata }) })
          .catch(() => undefined);
      });

      expect(projectsService.updateProject).not.toHaveBeenCalled();
      expect(notify).toHaveBeenCalledWith("Failed to update project", "error");
    });
  });

  describe("useDeleteProject", () => {
    beforeEach(() => {
      vi.mocked(projectsService.deleteProject).mockResolvedValue({
        id: "p1",
        deletedResourceCounts: {},
        deletedResourceTotal: 0,
      });
    });

    async function deleteProject(client: QueryClient) {
      const { result } = renderHook(() => useDeleteProject(), {
        wrapper: wrapperFor(client),
      });
      await act(async () => {
        await result.current.mutateAsync("p1");
      });
    }

    it("invalidates the list", async () => {
      const client = makeClient();
      const invalidate = vi.spyOn(client, "invalidateQueries");

      await deleteProject(client);

      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["projects"] });
    });

    /**
     * Invalidating leaves the data in place, so the project's own page would
     * mount, render the cached project in full, and only then refetch its way
     * to an error — a deleted project, on screen, complete.
     */
    it("drops the project from the cache rather than marking it stale", async () => {
      const client = makeClient();
      client.setQueryData(["projects", "p1"], project);

      await deleteProject(client);

      expect(client.getQueryData(["projects", "p1"])).toBeUndefined();
    });

    it("forgets the links left pointing at it", async () => {
      await deleteProject(makeClient());

      expect(removeRecentlyViewed).toHaveBeenCalledWith("project", "p1");
      expect(removeFavorite).toHaveBeenCalledWith("project", "p1");
    });

    it("leaves the lists alone when the delete fails", async () => {
      vi.mocked(projectsService.deleteProject).mockRejectedValue(
        new Error("nope"),
      );
      const { result } = renderHook(() => useDeleteProject(), {
        wrapper: wrapperFor(makeClient()),
      });

      await act(async () => {
        await result.current.mutateAsync("p1").catch(() => undefined);
      });

      expect(removeRecentlyViewed).not.toHaveBeenCalled();
      expect(removeFavorite).not.toHaveBeenCalled();
    });
  });
});
