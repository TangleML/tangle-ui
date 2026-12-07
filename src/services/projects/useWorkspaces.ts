import { useQuery } from "@tanstack/react-query";

import { useBackend } from "@/providers/BackendProvider";

import { projectQueryDefaults } from "./queryDefaults";
import { WorkspacesQueryKeys } from "./types";
import { getWorkspace, listWorkspaces } from "./workspacesService";

export function useWorkspaces() {
  const { backendUrl, configured, available } = useBackend();

  return useQuery({
    queryKey: [...WorkspacesQueryKeys.All(), "list", backendUrl],
    queryFn: () => listWorkspaces(backendUrl),
    enabled: configured && available,
    ...projectQueryDefaults,
    // Workspaces are created outside the app, in the backend's API docs, so
    // returning to the app has to refetch even while the list is still fresh.
    refetchOnWindowFocus: "always",
  });
}

export function useWorkspace(id: string | undefined) {
  const { configured, available } = useBackend();

  return useQuery({
    queryKey: WorkspacesQueryKeys.Id(id ?? ""),
    queryFn: () => {
      if (!id) {
        throw new Error("Workspace id is required");
      }
      return getWorkspace(id);
    },
    enabled: configured && available && Boolean(id),
    ...projectQueryDefaults,
  });
}
