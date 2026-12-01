import {
  hashKey,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { useFavorites } from "@/hooks/useFavorites";
import { removeRecentlyViewed } from "@/hooks/useRecentlyViewed";
import useToastNotification from "@/hooks/useToastNotification";
import { useBackend } from "@/providers/BackendProvider";

import { ProjectsApiError } from "./errors";
import {
  createProject,
  deleteProject,
  getProject,
  listProjects,
  updateProject,
} from "./projectsService";
import { projectQueryDefaults } from "./queryDefaults";
import type {
  CreateProjectInput,
  ListProjectsParams,
  UpdateProjectInput,
} from "./types";
import { ProjectsQueryKeys, WorkspacesQueryKeys } from "./types";
import { updateProjectMetadata } from "./updateProjectMetadata";
import { useRecordProjectContribution } from "./useProjectContributors";

export function useProjects(
  params: ListProjectsParams = {},
  { enabled = true }: { enabled?: boolean } = {},
) {
  const { backendUrl, configured, available } = useBackend();

  return useQuery({
    queryKey: [...ProjectsQueryKeys.List(params), backendUrl] as const,
    queryFn: () => listProjects(params, backendUrl),
    enabled: enabled && configured && available,
    placeholderData: (previous, previousQuery) => {
      if (!previousQuery) return undefined;
      const pageToken = previousQuery.queryKey[2].pageToken;
      const previousPageKey = [
        ...ProjectsQueryKeys.List({ ...params, pageToken }),
        backendUrl,
      ];
      return previousQuery.queryHash === hashKey(previousPageKey)
        ? previous
        : undefined;
    },
    ...projectQueryDefaults,
  });
}

export function useProject(
  id: string | undefined,
  {
    refetchOnMount = true,
    refetchOnWindowFocus = projectQueryDefaults.refetchOnWindowFocus,
  }: {
    refetchOnMount?: boolean | "always";
    refetchOnWindowFocus?: boolean | "always";
  } = {},
) {
  const { configured, available } = useBackend();

  return useQuery({
    queryKey: ProjectsQueryKeys.Id(id ?? ""),
    queryFn: () => {
      if (!id) {
        throw new Error("Project id is required");
      }
      return getProject(id);
    },
    enabled: configured && available && Boolean(id),
    ...projectQueryDefaults,
    refetchOnMount,
    refetchOnWindowFocus,
  });
}

/**
 * Only the ids that still exist, in the order asked for. A run's attribution
 * outlives the project it names, and there is nothing a reader can do about a
 * project that is gone, so those are absent rather than reported.
 */
export function useProjectsById(ids: readonly string[]) {
  const { configured, available } = useBackend();

  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: ProjectsQueryKeys.Id(id),
      queryFn: () => getProject(id),
      enabled: configured && available,
      ...projectQueryDefaults,
    })),
  });

  return results.flatMap((result) => (result.data ? [result.data] : []));
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  const notify = useToastNotification();

  return useMutation({
    mutationFn: (input: CreateProjectInput) => createProject(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ProjectsQueryKeys.All(),
      });
    },
    onError: (error) => {
      void queryClient.invalidateQueries({
        queryKey: WorkspacesQueryKeys.All(),
      });
      notify(
        error instanceof ProjectsApiError
          ? error.message
          : "Failed to create project",
        "error",
      );
    },
  });
}

export function useUpdateProject() {
  const record = useRecordProjectContribution();
  const queryClient = useQueryClient();
  const notify = useToastNotification();

  return useMutation({
    mutationFn: async ({
      id,
      input,
    }: {
      id: string;
      input: UpdateProjectInput;
    }) => {
      const project = await updateProject(id, input);
      record(id);
      return project;
    },
    onSuccess: (_project, { id }) => {
      void queryClient.invalidateQueries({
        queryKey: ProjectsQueryKeys.All(),
      });
      void queryClient.invalidateQueries({
        queryKey: ProjectsQueryKeys.Id(id),
      });
    },
    onError: () => {
      notify("Failed to update project", "error");
    },
  });
}

/**
 * `useUpdateProject` for a change to the project's metadata, which has to be
 * made to the metadata as it is now and in turn with the project's other
 * metadata writes.
 */
export function useUpdateProjectMetadata() {
  const queryClient = useQueryClient();
  const notify = useToastNotification();

  return useMutation({
    mutationFn: ({
      id,
      change,
      name,
    }: {
      id: string;
      change: Parameters<typeof updateProjectMetadata>[1];
      name?: string;
    }) => updateProjectMetadata(id, change, { name }),
    onSuccess: (_update, { id }) => {
      void queryClient.invalidateQueries({
        queryKey: ProjectsQueryKeys.All(),
      });
      void queryClient.invalidateQueries({
        queryKey: ProjectsQueryKeys.Id(id),
      });
    },
    onError: () => {
      notify("Failed to update project", "error");
    },
  });
}

export function useDeleteProject() {
  const queryClient = useQueryClient();
  const notify = useToastNotification();
  const { removeFavorite } = useFavorites();

  return useMutation({
    mutationFn: (id: string) => deleteProject(id),
    onSuccess: (_result, id) => {
      void queryClient.invalidateQueries({
        queryKey: ProjectsQueryKeys.All(),
      });
      // Removed rather than invalidated: an invalidated query keeps its data,
      // so the project's page would come up fully furnished from the cache of a
      // project that is gone, and only then refetch its way to an error.
      queryClient.removeQueries({ queryKey: ProjectsQueryKeys.Id(id) });

      // The link outlives the project everywhere it was recorded.
      removeRecentlyViewed("project", id);
      void removeFavorite("project", id);
    },
    onError: () => {
      notify("Failed to delete project", "error");
    },
  });
}
