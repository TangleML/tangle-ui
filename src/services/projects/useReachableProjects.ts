import { MAX_PAGE_SIZE } from "./queryDefaults";
import type { ProjectSummary } from "./types";
import { usePinnedProjects } from "./usePinnedProjects";
import { useProjectAuthor } from "./useProjectAuthor";
import { useProjects } from "./useProjects";

interface ReachableProjects {
  projects: ProjectSummary[];
  isPending: boolean;
  error: Error | null;
}

/** Pinned projects, followed by projects the caller has worked on. */
export function useReachableProjects({
  enabled = true,
}: { enabled?: boolean } = {}): ReachableProjects {
  const {
    createdBy,
    isPending: isAuthorPending,
    error: authorError,
  } = useProjectAuthor();

  const {
    data,
    isPending: isListPending,
    error: listError,
  } = useProjects(
    { myProjectsFor: createdBy, pageSize: MAX_PAGE_SIZE },
    { enabled: enabled && !isAuthorPending && authorError === null },
  );

  const { projects: pinned, isPending: isPinnedPending } = usePinnedProjects();

  const mine = data?.items ?? [];
  const pinnedIds = new Set(pinned.map((project) => project.id));

  return {
    // Pinned lead, as they do on the dashboard, and a pinned project of the
    // caller's own is dropped from the tail rather than listed twice.
    projects: [
      ...pinned,
      ...mine.filter((project) => !pinnedIds.has(project.id)),
    ],
    isPending:
      enabled &&
      authorError === null &&
      (isAuthorPending || isListPending || isPinnedPending),
    error: authorError ?? listError,
  };
}
