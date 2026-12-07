import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  DeleteProjectResponse,
  ProjectResponse,
  ProjectSummaryResponse,
  WorkspaceResponse,
} from "@/api/types.gen";

vi.mock("@/api/sdk.gen");

import { client } from "@/api/client.gen";
import * as apiSdk from "@/api/sdk.gen";

import {
  ProjectsApiError,
  ProjectsApiUnavailableError,
  WorkspacesApiError,
} from "./errors";
import {
  createProject,
  deleteProject,
  getProject,
  listProjects,
  updateProject,
} from "./projectsService";
import { getWorkspace, listWorkspaces } from "./workspacesService";

const createMockApiResponse = <T>(data: T, status = 200) => ({
  data,
  error: undefined,
  request: new Request("http://test.local"),
  response: { status, ok: status >= 200 && status < 300 } as Response,
});

const createMockApiErrorResponse = (status: number) => ({
  data: undefined,
  error: {},
  request: new Request("http://test.local"),
  response: { status, ok: false } as Response,
});

const workspaceDto: WorkspaceResponse = {
  id: "w1",
  name: "Research",
  description: null,
  is_active: true,
  created_by: "admin@example.com",
  data: { seeded: true },
  created_at: "2024-01-02T03:04:05Z",
  updated_at: "2024-01-02T03:04:05Z",
};

const projectSummaryDto: ProjectSummaryResponse = {
  id: "p1",
  workspace_id: "w1",
  name: "My Project",
  description: "desc",
  created_by: "user@example.com",
  origin: "user",
  data: { archived: false },
  created_at: "2024-01-02T03:04:05Z",
  updated_at: "2024-02-03T04:05:06Z",
  resource_counts: { pipeline: 2, agent_session: 1 },
};

const projectDto: ProjectResponse = { ...projectSummaryDto };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("workspacesService", () => {
  it("lists and maps workspaces to domain types", async () => {
    vi.mocked(apiSdk.listWorkspacesApiWorkspacesGet).mockResolvedValue(
      createMockApiResponse({ workspaces: [workspaceDto], total_count: 1 }),
    );

    const backendUrl = "https://backend.example";
    const result = await listWorkspaces(backendUrl);

    expect(apiSdk.listWorkspacesApiWorkspacesGet).toHaveBeenCalledWith({
      baseUrl: backendUrl,
    });
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      id: "w1",
      name: "Research",
      description: null,
      isActive: true,
      metadata: { seeded: true },
      createdAt: new Date("2024-01-02T03:04:05Z"),
    });
  });

  it("fetches and maps a single workspace", async () => {
    vi.mocked(apiSdk.getWorkspaceApiWorkspacesWorkspaceIdGet).mockResolvedValue(
      createMockApiResponse(workspaceDto),
    );

    const result = await getWorkspace("w1");

    expect(apiSdk.getWorkspaceApiWorkspacesWorkspaceIdGet).toHaveBeenCalledWith(
      {
        path: { workspace_id: "w1" },
      },
    );
    expect(result.id).toBe("w1");
  });

  it("throws WorkspacesApiError with status on non-2xx", async () => {
    vi.mocked(apiSdk.listWorkspacesApiWorkspacesGet).mockResolvedValue(
      createMockApiErrorResponse(503),
    );

    await expect(listWorkspaces()).rejects.toBeInstanceOf(WorkspacesApiError);
    await expect(listWorkspaces()).rejects.toMatchObject({ status: 503 });
  });

  it("reads a 404 from the workspace list as a backend without the Projects API", async () => {
    vi.mocked(apiSdk.listWorkspacesApiWorkspacesGet).mockResolvedValue(
      createMockApiErrorResponse(404),
    );

    await expect(listWorkspaces()).rejects.toBeInstanceOf(
      ProjectsApiUnavailableError,
    );
    await expect(listWorkspaces()).rejects.toMatchObject({
      status: 404,
      message: "Failed to list workspaces",
    });
  });

  it("keeps a 404 for one workspace as that workspace's own failure", async () => {
    vi.mocked(apiSdk.getWorkspaceApiWorkspacesWorkspaceIdGet).mockResolvedValue(
      createMockApiErrorResponse(404),
    );

    await expect(getWorkspace("missing")).rejects.toBeInstanceOf(
      WorkspacesApiError,
    );
  });
});

describe("projectsService", () => {
  it("lists projects and maps pagination fields", async () => {
    vi.mocked(apiSdk.listProjectsApiProjectsGet).mockResolvedValue(
      createMockApiResponse({
        projects: [projectSummaryDto],
        total_count: 5,
        next_page_token: "tok-2",
      }),
    );

    const backendUrl = "https://backend.example";
    const page = await listProjects(
      { workspaceId: "w1", pageSize: 20 },
      backendUrl,
    );

    expect(apiSdk.listProjectsApiProjectsGet).toHaveBeenCalledWith({
      baseUrl: backendUrl,
      query: {
        workspace_id: "w1",
        created_by: undefined,
        page_token: undefined,
        page_size: 20,
      },
    });
    expect(page.totalCount).toBe(5);
    expect(page.nextPageToken).toBe("tok-2");
    expect(page.items[0]).toEqual({
      id: "p1",
      workspaceId: "w1",
      name: "My Project",
      description: "desc",
      createdBy: "user@example.com",
      origin: "user",
      metadata: { archived: false },
      createdAt: new Date("2024-01-02T03:04:05Z"),
      updatedAt: new Date("2024-02-03T04:05:06Z"),
      resourceCounts: { pipeline: 2, agent_session: 1 },
    });
  });

  it("asks for the signed-in user's projects without sending their ID", async () => {
    const get = vi.spyOn(client, "get").mockResolvedValueOnce(
      createMockApiResponse({
        projects: [projectSummaryDto],
        total_count: 8,
        next_page_token: "page",
      }),
    );
    const page = await listProjects(
      {
        myProjectsFor: "someone",
        createdBy: "another",
        workspaceId: "w",
        pageToken: "next",
      },
      "https://backend.example",
    );
    expect(get).toHaveBeenCalledWith({
      url: "/api/users/me/projects",
      baseUrl: "https://backend.example",
      query: {
        workspace_id: "w",
        created_by: "another",
        page_token: "next",
        page_size: undefined,
      },
    });
    expect(page).toMatchObject({
      items: [{ id: "p1" }],
      nextPageToken: "page",
      totalCount: 8,
    });
    get.mockRestore();
  });

  it("preserves the creator list on older servers without silently broadening a filtered or refused request", async () => {
    const get = vi
      .spyOn(client, "get")
      .mockResolvedValue(createMockApiErrorResponse(404));
    vi.mocked(apiSdk.listProjectsApiProjectsGet).mockResolvedValue(
      createMockApiResponse({ projects: [], total_count: 0 }),
    );
    await listProjects({ myProjectsFor: "someone", workspaceId: "w" });
    expect(apiSdk.listProjectsApiProjectsGet).toHaveBeenCalledWith({
      query: expect.objectContaining({
        workspace_id: "w",
        created_by: "someone",
      }),
    });
    const empty = await listProjects({
      myProjectsFor: "someone",
      createdBy: "another",
    });
    expect(empty.totalCount).toBe(0);
    get.mockResolvedValueOnce(createMockApiErrorResponse(403));
    await expect(
      listProjects({ myProjectsFor: "someone" }),
    ).rejects.toMatchObject({ status: 403 });
    expect(apiSdk.listProjectsApiProjectsGet).toHaveBeenCalledTimes(1);
    get.mockRestore();
  });

  it("defaults nextPageToken to null when absent", async () => {
    vi.mocked(apiSdk.listProjectsApiProjectsGet).mockResolvedValue(
      createMockApiResponse({
        projects: [],
        total_count: 0,
      }),
    );

    const page = await listProjects();

    expect(page.nextPageToken).toBeNull();
    expect(page.items).toEqual([]);
  });

  it("fetches a single project", async () => {
    vi.mocked(apiSdk.getProjectApiProjectsProjectIdGet).mockResolvedValue(
      createMockApiResponse(projectDto),
    );

    const project = await getProject("p1");

    expect(project.workspaceId).toBe("w1");
    expect(project.metadata).toEqual({ archived: false });
  });

  it("creates a project mapping input to the request body", async () => {
    vi.mocked(apiSdk.createProjectApiProjectsPost).mockResolvedValue(
      createMockApiResponse(projectDto, 201),
    );

    const project = await createProject({
      workspaceId: "w1",
      name: "My Project",
      description: "desc",
      origin: "user",
      metadata: { archived: false },
    });

    expect(apiSdk.createProjectApiProjectsPost).toHaveBeenCalledWith({
      body: {
        workspace_id: "w1",
        name: "My Project",
        description: "desc",
        origin: "user",
        data: { archived: false },
      },
    });
    expect(project.id).toBe("p1");
    expect(project.metadata).toEqual({ archived: false });
  });

  it("updates a project", async () => {
    vi.mocked(apiSdk.updateProjectApiProjectsProjectIdPatch).mockResolvedValue(
      createMockApiResponse(projectDto),
    );

    const project = await updateProject("p1", { name: "Renamed" });

    expect(apiSdk.updateProjectApiProjectsProjectIdPatch).toHaveBeenCalledWith({
      path: { project_id: "p1" },
      body: {
        name: "Renamed",
        description: undefined,
        data: undefined,
      },
    });
    expect(project.id).toBe("p1");
  });

  it("deletes a project and maps the removal summary", async () => {
    const deleteDto: DeleteProjectResponse = {
      id: "p1",
      deleted_resource_counts: { document: 3, agent_session: 2 },
      deleted_resource_total: 5,
    };
    vi.mocked(apiSdk.deleteProjectApiProjectsProjectIdDelete).mockResolvedValue(
      createMockApiResponse(deleteDto),
    );

    const result = await deleteProject("p1");

    expect(result).toEqual({
      id: "p1",
      deletedResourceCounts: { document: 3, agent_session: 2 },
      deletedResourceTotal: 5,
    });
  });

  it("says why the backend refused a project", async () => {
    vi.mocked(apiSdk.createProjectApiProjectsPost).mockResolvedValue({
      ...createMockApiErrorResponse(422),
      error: {
        detail: "Workspace 'Legacy' is no longer accepting new projects.",
      } as never,
    });

    await expect(
      createProject({ workspaceId: "w-retired", name: "P" }),
    ).rejects.toMatchObject({
      status: 422,
      message:
        "Failed to create project: Workspace 'Legacy' is no longer accepting new projects.",
    });
  });

  it("falls back to a plain failure when the refusal explains nothing", async () => {
    vi.mocked(apiSdk.createProjectApiProjectsPost).mockResolvedValue(
      createMockApiErrorResponse(503),
    );

    await expect(
      createProject({ workspaceId: "w1", name: "P" }),
    ).rejects.toMatchObject({ message: "Failed to create project" });
  });

  it("throws ProjectsApiError with status on non-2xx", async () => {
    vi.mocked(apiSdk.getProjectApiProjectsProjectIdGet).mockResolvedValue(
      createMockApiErrorResponse(404),
    );

    await expect(getProject("missing")).rejects.toBeInstanceOf(
      ProjectsApiError,
    );
    await expect(getProject("missing")).rejects.toMatchObject({ status: 404 });
  });

  it("reads a 404 from the project list as a backend without the Projects API", async () => {
    vi.mocked(apiSdk.listProjectsApiProjectsGet).mockResolvedValue(
      createMockApiErrorResponse(404),
    );

    await expect(listProjects()).rejects.toBeInstanceOf(
      ProjectsApiUnavailableError,
    );
    await expect(listProjects()).rejects.toMatchObject({
      status: 404,
      message: "Failed to list projects",
    });
  });

  it("throws ProjectsApiError with status when the list fails otherwise", async () => {
    vi.mocked(apiSdk.listProjectsApiProjectsGet).mockResolvedValue(
      createMockApiErrorResponse(503),
    );

    await expect(listProjects()).rejects.toBeInstanceOf(ProjectsApiError);
    await expect(listProjects()).rejects.toMatchObject({ status: 503 });
  });
});
