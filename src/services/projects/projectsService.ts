import { client } from "@/api/client.gen";
import {
  createProjectApiProjectsPost,
  deleteProjectApiProjectsProjectIdDelete,
  getProjectApiProjectsProjectIdGet,
  listProjectsApiProjectsGet,
  updateProjectApiProjectsProjectIdPatch,
} from "@/api/sdk.gen";
import type { ListProjectsApiProjectsGetResponses } from "@/api/types.gen";
import { describeErrorBody } from "@/services/requestFailureMessage";

import {
  NOT_FOUND,
  ProjectsApiError,
  ProjectsApiUnavailableError,
} from "./errors";
import { mapDeleteResult, mapProject, mapProjectSummary } from "./mappers";
import type {
  CreateProjectInput,
  DeleteProjectResult,
  ListProjectsParams,
  Project,
  ProjectPage,
  UpdateProjectInput,
} from "./types";

export async function listProjects(
  params: ListProjectsParams = {},
  backendUrl?: string,
): Promise<ProjectPage> {
  const options = {
    ...(backendUrl && { baseUrl: backendUrl }),
    query: {
      workspace_id: params.workspaceId,
      created_by: params.createdBy,
      page_token: params.pageToken,
      page_size: params.pageSize,
    },
  };
  let result = params.myProjectsFor
    ? await client.get<ListProjectsApiProjectsGetResponses>({
        ...options,
        url: "/api/users/me/projects",
      })
    : await listProjectsApiProjectsGet(options);
  if (params.myProjectsFor && [404, 405].includes(result.response.status)) {
    // Older servers can only look up projects by their creator.
    if (params.createdBy && params.createdBy !== params.myProjectsFor) {
      return { items: [], nextPageToken: null, totalCount: 0 };
    }
    result = await listProjectsApiProjectsGet({
      ...options,
      query: { ...options.query, created_by: params.myProjectsFor },
    });
  }
  if (!result.data) {
    const { status } = result.response;
    throw status === NOT_FOUND
      ? new ProjectsApiUnavailableError("Failed to list projects")
      : new ProjectsApiError("Failed to list projects", status);
  }
  return {
    items: result.data.projects.map(mapProjectSummary),
    nextPageToken: result.data.next_page_token ?? null,
    totalCount: result.data.total_count,
  };
}

export async function getProject(id: string): Promise<Project> {
  const result = await getProjectApiProjectsProjectIdGet({
    path: { project_id: id },
  });
  if (!result.data) {
    throw new ProjectsApiError(
      `Failed to fetch project ${id}`,
      result.response.status,
    );
  }
  return mapProject(result.data);
}

export async function createProject(
  input: CreateProjectInput,
): Promise<Project> {
  const result = await createProjectApiProjectsPost({
    body: {
      workspace_id: input.workspaceId,
      name: input.name,
      description: input.description,
      origin: input.origin,
      data: input.metadata,
    },
  });
  if (!result.data) {
    const reason = describeErrorBody(result.error);
    throw new ProjectsApiError(
      reason
        ? `Failed to create project: ${reason}`
        : "Failed to create project",
      result.response.status,
    );
  }
  return mapProject(result.data);
}

export async function updateProject(
  id: string,
  input: UpdateProjectInput,
): Promise<Project> {
  const result = await updateProjectApiProjectsProjectIdPatch({
    path: { project_id: id },
    body: {
      name: input.name,
      description: input.description,
      data: input.metadata,
    },
  });
  if (!result.data) {
    throw new ProjectsApiError(
      `Failed to update project ${id}`,
      result.response.status,
    );
  }
  return mapProject(result.data);
}

export async function deleteProject(id: string): Promise<DeleteProjectResult> {
  const result = await deleteProjectApiProjectsProjectIdDelete({
    path: { project_id: id },
  });
  if (!result.data) {
    throw new ProjectsApiError(
      `Failed to delete project ${id}`,
      result.response.status,
    );
  }
  return mapDeleteResult(result.data);
}
