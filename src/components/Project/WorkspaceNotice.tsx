import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Icon } from "@/components/ui/icon";
import { Link } from "@/components/ui/link";
import { Paragraph } from "@/components/ui/typography";
import { useBackend } from "@/providers/BackendProvider";
import { activeWorkspaces } from "@/services/projects/defaultWorkspace";
import { isProjectsApiUnavailable } from "@/services/projects/errors";
import { useWorkspaces } from "@/services/projects/useWorkspaces";

import { ProjectsApiUnavailableNotice } from "./ProjectsApiUnavailableNotice";

export function WorkspaceNotice() {
  const { data: workspaces, error } = useWorkspaces();
  const { backendUrl } = useBackend();

  if (isProjectsApiUnavailable(error)) {
    return <ProjectsApiUnavailableNotice />;
  }

  if (error) {
    return (
      <Alert className="w-fit">
        <Icon name="CircleExclamationPoint" />
        <AlertDescription>
          {`Could not load workspaces, so a project cannot be created: ${error.message}`}
        </AlertDescription>
      </Alert>
    );
  }

  if (!workspaces || activeWorkspaces(workspaces).length > 0) return null;

  return (
    <Alert className="w-fit">
      <Icon name="CircleExclamationPoint" />
      <AlertTitle>Projects cannot be created yet</AlertTitle>
      <AlertDescription>
        <Paragraph size="sm" tone="subdued">
          Every project belongs to a workspace, and there is no active workspace
          yet. If you run your own backend, create one with Create Workspace in
          its API docs. Otherwise, ask your Tangle admin.
        </Paragraph>
        <Link href={`${backendUrl}/docs`} external size="sm" variant="primary">
          Open backend API docs
        </Link>
      </AlertDescription>
    </Alert>
  );
}
