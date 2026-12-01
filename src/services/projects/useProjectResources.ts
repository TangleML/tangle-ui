import type { QueryClient } from "@tanstack/react-query";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import useToastNotification from "@/hooks/useToastNotification";
import { useBackend } from "@/providers/BackendProvider";

import {
  createProjectResource,
  deleteProjectResource,
  getProjectResource,
  listEveryProjectResource,
  listProjectResources,
  updateProjectResource,
} from "./projectResourcesService";
import { projectQueryDefaults } from "./queryDefaults";
import type {
  CreateResourceInput,
  ListProjectResourcesParams,
  ProjectResourceEntity,
  ProjectResourcePage,
  UpdateResourceInput,
} from "./types";
import { ProjectResourcesQueryKeys, ProjectsQueryKeys } from "./types";
import { useRecordProjectContribution } from "./useProjectContributors";

/**
 * `ProjectsQueryKeys.Id` is a prefix of the project's resources *and* its runs,
 * so invalidate the exact project row separately from its resource list.
 * The project-list prefix refreshes the dashboard's resource counts.
 */
export function invalidateProjectResources(
  queryClient: QueryClient,
  projectId: string,
) {
  void queryClient.invalidateQueries({
    queryKey: ProjectResourcesQueryKeys.All(projectId),
  });
  void queryClient.invalidateQueries({
    queryKey: ["projects", "list"],
  });
  void queryClient.invalidateQueries({
    queryKey: ProjectsQueryKeys.Id(projectId),
    exact: true,
  });
}

export function projectResourcesQueryOptions(
  projectId: string | undefined,
  params: ListProjectResourcesParams = {},
) {
  return queryOptions({
    queryKey: ProjectResourcesQueryKeys.List(projectId ?? "", params),
    queryFn: () => {
      if (!projectId) {
        throw new Error("Project id is required");
      }
      return listProjectResources(projectId, params);
    },
    ...projectQueryDefaults,
  });
}

/** Every one of a project's resources of these kinds, however many pages. */
export function everyProjectResourceQueryOptions(
  projectId: string | undefined,
  entity: ProjectResourceEntity[],
) {
  return queryOptions({
    queryKey: [
      ...ProjectResourcesQueryKeys.All(projectId ?? ""),
      "every",
      entity,
    ],
    queryFn: () => {
      if (!projectId) {
        throw new Error("Project id is required");
      }
      return listEveryProjectResource(projectId, entity);
    },
    ...projectQueryDefaults,
  });
}

export function useEveryProjectResource(
  projectId: string | undefined,
  entity: ProjectResourceEntity[],
) {
  const { configured, available } = useBackend();

  return useQuery({
    ...everyProjectResourceQueryOptions(projectId, entity),
    enabled: configured && available && Boolean(projectId),
  });
}

export function useProjectResources(
  projectId: string | undefined,
  params: ListProjectResourcesParams = {},
) {
  const { configured, available } = useBackend();

  return useQuery({
    ...projectResourcesQueryOptions(projectId, params),
    enabled: configured && available && Boolean(projectId),
  });
}

export function useProjectResource(
  projectId: string | undefined,
  resourceId: string | undefined,
) {
  const { configured, available } = useBackend();

  return useQuery({
    queryKey: ProjectResourcesQueryKeys.Id(projectId ?? "", resourceId ?? ""),
    queryFn: () => {
      if (!projectId || !resourceId) {
        throw new Error("Project id and resource id are required");
      }
      return getProjectResource(projectId, resourceId);
    },
    enabled:
      configured && available && Boolean(projectId) && Boolean(resourceId),
    ...projectQueryDefaults,
  });
}

export function useCreateProjectResource(
  projectId: string,
  { recordContribution = false } = {},
) {
  const record = useRecordProjectContribution();
  const queryClient = useQueryClient();
  const notify = useToastNotification();

  return useMutation({
    mutationFn: async (input: CreateResourceInput) => {
      const resource = await createProjectResource(projectId, input);
      if (recordContribution) record(projectId);
      return resource;
    },
    onSuccess: () => {
      invalidateProjectResources(queryClient, projectId);
    },
    onError: () => {
      notify("Failed to create resource", "error");
    },
  });
}

/** For a caller that only learns the project as it adds — a "which project?" dialog. */
export function useAddResourceToProject() {
  const record = useRecordProjectContribution();
  const queryClient = useQueryClient();
  const notify = useToastNotification();

  return useMutation({
    mutationFn: async ({
      projectId,
      input,
    }: {
      projectId: string;
      input: CreateResourceInput;
    }) => {
      const resource = await createProjectResource(projectId, input);
      record(projectId);
      return resource;
    },
    onSuccess: (_resource, { projectId }) => {
      invalidateProjectResources(queryClient, projectId);
    },
    onError: () => {
      notify("Failed to create resource", "error");
    },
  });
}

export function useUpdateProjectResource(
  projectId: string,
  { recordContribution = false } = {},
) {
  const record = useRecordProjectContribution();
  const queryClient = useQueryClient();
  const notify = useToastNotification();

  return useMutation({
    mutationFn: async ({
      resourceId,
      input,
    }: {
      resourceId: string;
      input: UpdateResourceInput;
    }) => {
      const resource = await updateProjectResource(
        projectId,
        resourceId,
        input,
      );
      if (recordContribution) record(projectId);
      return resource;
    },
    onSuccess: (resource) => {
      queryClient.setQueryData(
        ProjectResourcesQueryKeys.Id(projectId, resource.id),
        resource,
      );
      invalidateProjectResources(queryClient, projectId);
    },
    onError: () => {
      notify("Failed to update resource", "error");
    },
  });
}

export function useDeleteProjectResource(projectId: string) {
  const queryClient = useQueryClient();
  const notify = useToastNotification();

  return useMutation({
    mutationFn: (resourceId: string) =>
      deleteProjectResource(projectId, resourceId),
    // Waiting for the delete and then a re-read of the whole list is two round
    // trips of nothing happening, which reads as a click that did not land.
    onMutate: async (resourceId: string) => {
      const listsKey = ProjectResourcesQueryKeys.Lists(projectId);
      await queryClient.cancelQueries({ queryKey: listsKey });
      const lists = queryClient.getQueriesData<ProjectResourcePage>({
        queryKey: listsKey,
      });

      for (const [key, page] of lists) {
        if (!page) continue;
        queryClient.setQueryData<ProjectResourcePage>(key, {
          ...page,
          items: page.items.filter((item) => item.id !== resourceId),
          totalCount: Math.max(0, page.totalCount - 1),
        });
      }

      return { lists };
    },
    onError: (_error, _resourceId, context) => {
      for (const [key, page] of context?.lists ?? []) {
        queryClient.setQueryData(key, page);
      }
      notify("Failed to delete resource", "error");
    },
    onSettled: () => {
      invalidateProjectResources(queryClient, projectId);
    },
  });
}
