import { useQuery } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";

import type {
  GetExecutionInfoResponse,
  GetGraphExecutionStateResponse,
  PipelineRunResponse,
} from "@/api/types.gen";
import { RunNotesEditor } from "@/components/PipelineRun/RunNotesEditor";
import { ProjectDetailsSection } from "@/components/Project/ProjectDetailsSection";
import { AnnotationList } from "@/components/shared/ContextPanel/Blocks/AnnotationList";
import { ContentBlock } from "@/components/shared/ContextPanel/Blocks/ContentBlock";
import { KeyValueList } from "@/components/shared/ContextPanel/Blocks/KeyValueList";
import { TextBlock } from "@/components/shared/ContextPanel/Blocks/TextBlock";
import PipelineIO from "@/components/shared/Execution/PipelineIO";
import { InfoBox } from "@/components/shared/InfoBox";
import { LoadingScreen } from "@/components/shared/LoadingScreen";
import {
  getRunSourceMessage,
  hasRunSource,
  RunSourceIcon,
} from "@/components/shared/RunSource";
import {
  useProjectsEnabled,
  useTangentEnabled,
} from "@/components/shared/Settings/useFlags";
import { TagList } from "@/components/shared/Tags/TagList";
import { BlockStack, InlineStack } from "@/components/ui/layout";
import { Separator } from "@/components/ui/separator";
import { Paragraph, Text } from "@/components/ui/typography";
import { useUserDetails } from "@/hooks/useUserDetails";
import type { ComponentSpec } from "@/models/componentSpec";
import { useBackend } from "@/providers/BackendProvider";
import { useExecutionData } from "@/providers/ExecutionDataProvider";
import { useDebugInTangent } from "@/routes/v2/pages/RunView/hooks/useDebugInTangent";
import { useOpenInTangent } from "@/routes/v2/pages/RunView/hooks/useOpenInTangent";
import { PipelineDetailsCollapsibleSection } from "@/routes/v2/shared/components/PipelineDetailsCollapsibleSection";
import { useSpec } from "@/routes/v2/shared/providers/SpecContext";
import { runAnnotationsQueryOptions } from "@/services/runAnnotations";
import { runManagement } from "@/services/teams/runManagement";
import { useRunTeam } from "@/services/teams/useRunTeam";
import {
  getAnnotationValue,
  isSystemRunAnnotation,
  PIPELINE_NOTES_ANNOTATION,
  PIPELINE_TAGS_ANNOTATION,
  RUN_REQUESTED_BY_ANNOTATION,
  RUN_SOURCE_ANNOTATION,
  SYSTEM_ANNOTATIONS,
} from "@/utils/annotations";
import {
  flattenExecutionStatusStats,
  getExecutionStatusLabel,
  getOverallExecutionStatusFromStats,
} from "@/utils/executionStatus";
import { projectIdsFromAnnotations } from "@/utils/projectRunAnnotation";

import { RunDetailsHeader } from "./RunDetailsHeader";
import { RunTangentButton } from "./RunTangentButton";

const FAILURE_STATUSES = ["FAILED", "SYSTEM_ERROR", "INVALID"];

interface RunDetailsContentProps {
  offersTangentHandoff: boolean;
}

export const RunDetailsContent = observer(function RunDetailsContent({
  offersTangentHandoff,
}: RunDetailsContentProps) {
  const { configured } = useBackend();
  const spec = useSpec();
  const { data: currentUserDetails } = useUserDetails();
  const {
    rootDetails: details,
    rootState: state,
    metadata,
    isLoading,
    error,
  } = useExecutionData();

  if (error || !details || !state || !spec) {
    return (
      <BlockStack fill>
        <InfoBox title="Error" variant="error">
          Pipeline Run could not be loaded.
        </InfoBox>
      </BlockStack>
    );
  }

  if (isLoading) {
    return <LoadingScreen message="Loading run details..." />;
  }

  if (!configured) {
    return (
      <BlockStack fill>
        <InfoBox title="Backend not configured" variant="warning">
          Configure a backend to view execution artifacts.
        </InfoBox>
      </BlockStack>
    );
  }

  return (
    <RunDetailsContentLoaded
      spec={spec}
      details={details}
      state={state}
      metadata={metadata}
      currentUserId={currentUserDetails?.id}
      offersTangentHandoff={offersTangentHandoff}
    />
  );
});

interface RunDetailsContentLoadedProps {
  spec: ComponentSpec;
  details: GetExecutionInfoResponse;
  state: GetGraphExecutionStateResponse;
  metadata: PipelineRunResponse | undefined;
  currentUserId: string | undefined;
  offersTangentHandoff: boolean;
}

function RunDetailsContentLoaded({
  spec,
  details,
  state,
  metadata,
  currentUserId,
  offersTangentHandoff,
}: RunDetailsContentLoadedProps) {
  const executionStatusStats =
    metadata?.execution_status_stats ??
    flattenExecutionStatusStats(state.child_execution_status_stats);

  const overallStatus =
    getOverallExecutionStatusFromStats(executionStatusStats);
  const statusLabel = getExecutionStatusLabel(overallStatus);

  const tangentShellEnabled = useTangentEnabled();
  const isFailedRun = FAILURE_STATUSES.includes(overallStatus ?? "");
  const pipelineName = spec.name ?? "Unnamed Pipeline";

  const specAnnotations = spec.annotations;
  const pipelineNotes = specAnnotations.get(PIPELINE_NOTES_ANNOTATION);
  const tags = specAnnotations.get(PIPELINE_TAGS_ANNOTATION);

  const displayedAnnotations = specAnnotations
    .filter((a) => !SYSTEM_ANNOTATIONS.includes(a.key))
    .map((a) => ({ label: a.key, value: String(a.value) }));

  const projectIds = useRunProjectIds(metadata?.id);

  return (
    <BlockStack className="h-full min-h-0 w-full">
      <RunDetailsHeader
        pipelineName={pipelineName}
        executionStatusStats={executionStatusStats}
        statusLabel={statusLabel}
      />

      {offersTangentHandoff && tangentShellEnabled && metadata?.id && (
        <BlockStack gap="2" className="shrink-0 px-4 pb-2">
          {isFailedRun && (
            <DebugInTangentButton
              runId={metadata.id}
              pipelineName={pipelineName}
            />
          )}
          <OpenInTangentButton
            runId={metadata.id}
            pipelineName={pipelineName}
          />
        </BlockStack>
      )}

      <Separator />

      <BlockStack className="min-h-0 flex-1 overflow-y-auto">
        <PipelineDetailsCollapsibleSection
          title="Run Info"
          icon="Info"
          openDefault
        >
          {metadata ? (
            <RunInfoSection metadata={metadata} />
          ) : (
            <Paragraph tone="subdued" size="xs">
              No run information available.
            </Paragraph>
          )}
        </PipelineDetailsCollapsibleSection>

        <ProjectDetailsSection projectIds={projectIds} />

        <PipelineDetailsCollapsibleSection
          title="Details"
          icon="FileText"
          openDefault={false}
        >
          <BlockStack gap="4">
            <DetailsSection
              description={spec.description}
              tags={tags}
              annotations={displayedAnnotations}
            />
            <NotesSection
              pipelineNotes={pipelineNotes}
              metadata={metadata}
              currentUserId={currentUserId}
            />
            <RunAnnotationsSection runId={metadata?.id} />
          </BlockStack>
        </PipelineDetailsCollapsibleSection>

        <PipelineDetailsCollapsibleSection
          title="Arguments"
          icon="ArrowDownToLine"
          openDefault={false}
        >
          <PipelineIO
            section="inputs"
            taskArguments={details.task_spec.arguments}
          />
        </PipelineDetailsCollapsibleSection>

        <PipelineDetailsCollapsibleSection
          title="Outputs"
          icon="ArrowUpFromLine"
          openDefault={false}
        >
          <PipelineIO
            section="outputs"
            taskArguments={details.task_spec.arguments}
          />
        </PipelineDetailsCollapsibleSection>
      </BlockStack>
    </BlockStack>
  );
}

/** Attribution is written when the run is created and cannot be revised. */
function useRunProjectIds(runId: string | undefined) {
  const { backendUrl } = useBackend();
  const projectsEnabled = useProjectsEnabled();

  const { data: runAnnotations } = useQuery({
    ...runAnnotationsQueryOptions(runId, backendUrl),
  });

  return projectsEnabled ? projectIdsFromAnnotations(runAnnotations) : [];
}

interface TangentButtonProps {
  runId: string;
  pipelineName: string;
}

function DebugInTangentButton({ runId, pipelineName }: TangentButtonProps) {
  const handoff = useDebugInTangent();

  return (
    <RunTangentButton
      run={{ runId, pipelineName }}
      handoff={handoff}
      label="Debug in Tangent"
      icon="Bug"
      trackingId="v2.run_view.debug_in_tangent"
    />
  );
}

function OpenInTangentButton({ runId, pipelineName }: TangentButtonProps) {
  const handoff = useOpenInTangent();

  return (
    <RunTangentButton
      run={{ runId, pipelineName }}
      handoff={handoff}
      label="Open in Tangent"
      icon="MessagesSquare"
      trackingId="v2.run_view.open_in_tangent"
    />
  );
}

function useRunAnnotations(runId: string | undefined) {
  const { backendUrl } = useBackend();

  return useQuery({
    ...runAnnotationsQueryOptions(runId, backendUrl),
  });
}

function RunInfoSection({ metadata }: { metadata: PipelineRunResponse }) {
  const { data: runAnnotations } = useRunAnnotations(metadata.id);

  const runSource = getAnnotationValue(runAnnotations, RUN_SOURCE_ANNOTATION);
  const requestedBy = getAnnotationValue(
    runAnnotations,
    RUN_REQUESTED_BY_ANNOTATION,
  );
  const hasKnownSource = hasRunSource(runSource);

  return (
    <BlockStack gap="2">
      <KeyValueList
        items={[
          { label: "Run Id", value: metadata.id },
          { label: "Execution Id", value: metadata.root_execution_id },
          { label: "Created by", value: metadata.created_by ?? undefined },
          {
            label: "Created at",
            value: metadata.created_at
              ? new Date(metadata.created_at).toLocaleString()
              : undefined,
          },
        ]}
      />

      {hasKnownSource && (
        <InlineStack gap="1" blockAlign="center" wrap="nowrap">
          <RunSourceIcon
            source={runSource}
            requestedBy={requestedBy}
            size="xs"
          />
          <Text size="xs" tone="subdued">
            {getRunSourceMessage(runSource, requestedBy)}
          </Text>
        </InlineStack>
      )}
    </BlockStack>
  );
}

interface DetailsSectionProps {
  description: string | undefined;
  tags: string[];
  annotations: { label: string; value: string }[];
}

function DetailsSection({
  description,
  tags,
  annotations,
}: DetailsSectionProps) {
  return (
    <BlockStack gap="4">
      {description && <TextBlock title="Description" text={description} />}

      <ContentBlock title="Tags">
        <TagList tags={tags} />
      </ContentBlock>

      {annotations.length > 0 && (
        <KeyValueList title="Pipeline Annotations" items={annotations} />
      )}
    </BlockStack>
  );
}

interface NotesSectionProps {
  pipelineNotes: string | undefined;
  metadata: PipelineRunResponse | undefined;
  currentUserId: string | undefined;
}

function NotesSection({
  pipelineNotes,
  metadata,
  currentUserId,
}: NotesSectionProps) {
  const runTeam = useRunTeam(metadata?.id);
  const management = runManagement(
    metadata?.created_by,
    currentUserId,
    runTeam,
  );

  return (
    <BlockStack gap="2">
      <BlockStack>
        <Paragraph size="xs">Pipeline Notes</Paragraph>
        <Paragraph size="xs" tone="subdued">
          {pipelineNotes || "No notes available for this pipeline."}
        </Paragraph>
      </BlockStack>
      {!!metadata?.id && (
        <BlockStack>
          <Paragraph size="xs">Run Notes</Paragraph>
          <RunNotesEditor
            runId={metadata.id}
            readOnly={!management.canManage}
            teamId={management.teamId}
          />
        </BlockStack>
      )}
    </BlockStack>
  );
}

function RunAnnotationsSection({ runId }: { runId: string | undefined }) {
  const { data: runAnnotations } = useRunAnnotations(runId);

  const annotations = Object.entries(runAnnotations ?? {})
    .filter(([key]) => !isSystemRunAnnotation(key))
    .map(([key, value]) => ({ key, value }));

  if (annotations.length === 0) {
    return null;
  }

  return (
    <ContentBlock title="Run Annotations">
      <AnnotationList annotations={annotations} />
    </ContentBlock>
  );
}
