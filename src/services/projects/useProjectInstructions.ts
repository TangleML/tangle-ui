import { MAX_PAGE_SIZE } from "./queryDefaults";
import {
  describeResource,
  documentBody,
  documentPayload,
  INSTRUCTIONS,
  instructionsResourceInput,
} from "./resourceDescriptor";
import type { ProjectResourceSummary } from "./types";
import {
  useCreateProjectResource,
  useProjectResource,
  useProjectResources,
  useUpdateProjectResource,
} from "./useProjectResources";

/**
 * A project carries one instructions document; two can only arrive from two
 * clients writing at once. Taking the oldest means every reader takes the same
 * one.
 */
function findInstructions(
  resources: readonly ProjectResourceSummary[],
): ProjectResourceSummary | undefined {
  return [...resources]
    .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime())
    .find((resource) => describeResource(resource)?.type === INSTRUCTIONS);
}

interface ProjectInstructions {
  instructions: string;
  isPending: boolean;
  isSaving: boolean;
  save: (content: string) => void;
}

/**
 * Two reads, because the resource list says which row holds the instructions
 * but not what they say — it leaves payloads out. Both are already fetched by
 * anything showing a project, so in practice neither is a new request.
 */
export function useProjectInstructions(projectId: string): ProjectInstructions {
  const { data: page, isPending: isListPending } = useProjectResources(
    projectId,
    { entity: ["document"], pageSize: MAX_PAGE_SIZE },
  );
  const row = findInstructions(page?.items ?? []);

  const { data: resource, isPending: isBodyPending } = useProjectResource(
    projectId,
    row?.id,
  );

  const { mutate: createResource, isPending: isCreating } =
    useCreateProjectResource(projectId, { recordContribution: true });
  const { mutate: updateResource, isPending: isUpdating } =
    useUpdateProjectResource(projectId, { recordContribution: true });

  return {
    instructions: (resource && documentBody(resource)) ?? "",
    isPending: isListPending || (row !== undefined && isBodyPending),
    isSaving: isCreating || isUpdating,
    save: (content: string) => {
      if (row) {
        updateResource({
          resourceId: row.id,
          input: { payload: documentPayload(content) },
        });
        return;
      }
      createResource(instructionsResourceInput(content));
    },
  };
}
