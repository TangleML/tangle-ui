import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { client } from "@/api/client.gen";
import useToastNotification from "@/hooks/useToastNotification";
import { useBackend } from "@/providers/BackendProvider";

import { ProjectsApiError } from "./errors";
import { projectQueryDefaults } from "./queryDefaults";

const contributorKey = (projectId: string, backendUrl: string) =>
  ["projects", projectId, "contributors", backendUrl] as const;

export function useProjectContributors(projectId: string) {
  const { backendUrl, configured, available } = useBackend();
  return useQuery({
    queryKey: contributorKey(projectId, backendUrl),
    queryFn: async () => {
      const { data, response } = await client.get<{
        200: { contributors: string[] };
      }>({
        baseUrl: backendUrl,
        url: "/api/projects/{project_id}/contributors",
        path: { project_id: projectId },
      });
      if ([404, 405].includes(response.status)) return null;
      if (!data) {
        throw new ProjectsApiError(
          "Unable to load contributors",
          response.status,
        );
      }
      return data.contributors;
    },
    enabled: configured && available,
    ...projectQueryDefaults,
  });
}

/** Called only after a person's own action succeeds. The server identifies the contributor. */
export function useRecordProjectContribution() {
  const { backendUrl } = useBackend();
  const queries = useQueryClient();
  const notify = useToastNotification();
  const { mutate } = useMutation({
    mutationFn: async ({
      projectId,
      backend,
    }: {
      projectId: string;
      backend: string;
    }) => {
      const { response } = await client.put({
        baseUrl: backend,
        url: "/api/projects/{project_id}/contributors/me",
        path: { project_id: projectId },
      });
      if ([404, 405].includes(response.status)) return false;
      if (!response.ok) {
        throw new ProjectsApiError(
          "Unable to record your project contribution",
          response.status,
        );
      }
      return true;
    },
    onSuccess: (recorded, { projectId, backend }) => {
      if (!recorded) return;
      void queries.invalidateQueries({
        queryKey: contributorKey(projectId, backend),
      });
      void queries.invalidateQueries({ queryKey: ["projects", "list"] });
    },
    onError: () => notify("Unable to add this project to My projects", "error"),
  });
  return (projectId: string) => mutate({ projectId, backend: backendUrl });
}
