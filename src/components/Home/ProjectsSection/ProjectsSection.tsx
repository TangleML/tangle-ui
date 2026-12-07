import { ProjectsApiUnavailableNotice } from "@/components/Project/ProjectsApiUnavailableNotice";
import { WorkspaceNotice } from "@/components/Project/WorkspaceNotice";
import { InfoBox } from "@/components/shared/InfoBox";
import { Button } from "@/components/ui/button";
import { BlockStack, InlineStack } from "@/components/ui/layout";
import { Spinner } from "@/components/ui/spinner";
import { Heading, Text } from "@/components/ui/typography";
import { useBackend } from "@/providers/BackendProvider";
import { activeWorkspaces } from "@/services/projects/defaultWorkspace";
import { isProjectsApiUnavailable } from "@/services/projects/errors";
import { usePinnedProjects } from "@/services/projects/usePinnedProjects";
import { useWorkspaces } from "@/services/projects/useWorkspaces";

import { AllProjectsTable } from "./AllProjectsTable";
import { CreateProjectDialog } from "./CreateProjectDialog";
import { NewProjectCard } from "./NewProjectCard";
import { ProjectCard } from "./ProjectCard";
import { PROJECT_GRID } from "./projectGrid";
import { useMyProjects } from "./useMyProjects";

const LoadingProjects = () => (
  <InlineStack gap="2" blockAlign="center">
    <Spinner /> Loading...
  </InlineStack>
);

export function ProjectsSection() {
  const { configured, available, ready, backendUrl } = useBackend();

  if (!ready) {
    return <LoadingProjects />;
  }

  if (!configured) {
    return (
      <InfoBox title="Backend not configured" variant="warning">
        Configure a backend to create and view projects.
      </InfoBox>
    );
  }

  if (!available) {
    return (
      <InfoBox title="Backend not available" variant="warning">
        The configured backend is currently unavailable.
      </InfoBox>
    );
  }

  return (
    <BlockStack gap="6">
      <section aria-labelledby="my-projects" className="w-full space-y-4">
        <Heading level={2} id="my-projects">
          My projects
        </Heading>
        <ProjectsGrid />
      </section>
      <section
        aria-labelledby="all-projects"
        className="min-w-0 w-full space-y-4"
      >
        <Heading level={2} id="all-projects">
          All projects
        </Heading>
        <AllProjectsTable key={backendUrl} />
      </section>
    </BlockStack>
  );
}

function ProjectsGrid() {
  const {
    projects: allProjects,
    createdBy,
    totalCount,
    isPending,
    error,
    hasMore,
    isLoadingMore,
    loadMore,
  } = useMyProjects();
  const { data: workspaces } = useWorkspaces();
  const { projects: pinned } = usePinnedProjects();

  // Pinned projects lead the grid, so a pinned project of the caller's own is
  // dropped from the tail to move rather than appear twice.
  const pinnedIds = new Set(pinned.map((project) => project.id));
  const rest = allProjects.filter((project) => !pinnedIds.has(project.id));
  const shown = pinned.length + rest.length;

  // By authorship rather than by what has been paged in: the caller's own
  // pinned project is inside `totalCount` whether or not its page is fetched.
  // Without a resolved user the list is everyone's, pins included.
  const sharedPins = createdBy
    ? pinned.filter((project) => project.createdBy !== createdBy).length
    : 0;
  const available = totalCount + sharedPins;

  if (isPending) {
    return <LoadingProjects />;
  }

  if (isProjectsApiUnavailable(error)) {
    return <ProjectsApiUnavailableNotice />;
  }

  if (error) {
    return (
      <InfoBox title="Error loading projects" variant="error">
        {error.message}
      </InfoBox>
    );
  }

  return (
    <BlockStack gap="4">
      <WorkspaceNotice />
      <div className={PROJECT_GRID}>
        {workspaces && activeWorkspaces(workspaces).length > 0 && (
          <CreateProjectDialog
            workspaces={workspaces}
            trigger={<NewProjectCard />}
          />
        )}
        {pinned.map((project) => (
          <ProjectCard key={project.id} project={project} />
        ))}
        {rest.map((project) => (
          <ProjectCard key={project.id} project={project} />
        ))}
      </div>
      {hasMore && (
        <InlineStack gap="3" blockAlign="center">
          <Button variant="outline" disabled={isLoadingMore} onClick={loadMore}>
            {isLoadingMore ? "Loading..." : "Load more projects"}
          </Button>
          <Text size="sm" tone="subdued">
            {`Showing ${shown} of ${available}.`}
          </Text>
        </InlineStack>
      )}
    </BlockStack>
  );
}
