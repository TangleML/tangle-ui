import { useFlagValue } from "@/components/shared/Settings/useFlags";
import { resolveStudioEmbedConfig } from "@/services/projects/agenticWorkflows";
import { useProject } from "@/services/projects/useProjects";
import { useWorkspace } from "@/services/projects/useWorkspaces";

export interface AgenticWorkflows {
  enabled: boolean;
  studioBaseUrl: string | null;
  runtimeUrl: string | null;
  apiBase: string | null;
}

export function useAgenticWorkflows(projectId: string): AgenticWorkflows {
  const flagEnabled = useFlagValue("agentic-workflows");
  const { data: project } = useProject(projectId);
  const { data: workspace } = useWorkspace(project?.workspaceId);

  const config = workspace
    ? resolveStudioEmbedConfig(workspace.metadata)
    : null;

  return {
    enabled: flagEnabled && config !== null,
    studioBaseUrl: config?.studioBaseUrl ?? null,
    runtimeUrl: config?.runtimeUrl ?? null,
    apiBase: config?.apiBase ?? null,
  };
}
