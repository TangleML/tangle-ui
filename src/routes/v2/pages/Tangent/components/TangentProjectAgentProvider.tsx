import { useTangent } from "@tangent/embed-react";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { buildTaskSpecShape } from "@/components/shared/PipelineRunNameTemplate/types";
import { useAiProviderSettings } from "@/hooks/useAiProviderSettings";
import useToastNotification from "@/hooks/useToastNotification";
import { useBackend } from "@/providers/BackendProvider";
import { SessionWorkareaConnection } from "@/routes/v2/pages/Tangent/components/SessionWorkareaConnection";
import { useStudioEmbed } from "@/routes/v2/pages/Tangent/components/StudioEmbedProvider";
import { ProjectCardHandlersContext } from "@/routes/v2/pages/Tangent/context/ProjectCardHandlersContext";
import { useTangentProject } from "@/routes/v2/pages/Tangent/context/TangentProjectContext";
import { useBuiltFor } from "@/routes/v2/pages/Tangent/hooks/useBuiltFor";
import { useProjectResourceItems } from "@/routes/v2/pages/Tangent/hooks/useProjectResourceItems";
import { useRemoteEnvAuthToken } from "@/routes/v2/pages/Tangent/hooks/useRemoteEnvAuthToken";
import { useTangentBaseUrl } from "@/routes/v2/pages/Tangent/hooks/useTangentBaseUrl";
import {
  createActiveTabRoutingBridge,
  createAgentTargetRouter,
} from "@/routes/v2/pages/Tangent/services/createActiveTabRoutingBridge";
import { createBundleSessionRemoteTools } from "@/routes/v2/pages/Tangent/services/createBundleSessionRemoteTools";
import { createNamingHandlers } from "@/routes/v2/pages/Tangent/services/createNamingHandlers";
import { createProjectCardHandlers } from "@/routes/v2/pages/Tangent/services/createProjectCardHandlers";
import { createProjectCardRemoteTools } from "@/routes/v2/pages/Tangent/services/createProjectCardRemoteTools";
import {
  createWorkareaRemoteTools,
  type RunInspectDeps,
} from "@/routes/v2/pages/Tangent/services/createWorkareaRemoteTools";
import { createDebugBridgeHandlers } from "@/routes/v2/shared/components/AiChat/toolBridge/debugBridge";
import { createRunBridgeHandlers } from "@/routes/v2/shared/components/AiChat/toolBridge/runBridge";
import type { BridgeDeps } from "@/routes/v2/shared/components/AiChat/toolBridge/utils";
import { copyRunToPipeline } from "@/services/pipelineRunService";
import { usePipelineStorage } from "@/services/pipelineStorage/PipelineStorageProvider";
import type { PipelineStorageService } from "@/services/pipelineStorage/PipelineStorageService";
import type { RemotePipelineRef } from "@/services/pipelineStorage/types";
import {
  createAndAttachPipeline,
  importAndAttachPipeline,
} from "@/services/projects/createAndAttachPipeline";
import { nameFromPrompt } from "@/services/projects/nameFromPrompt";
import {
  pipelineFileTarget,
  remotePipelineResourceInput,
} from "@/services/projects/pipelineResource";
import { UNNAMED_PIPELINE } from "@/services/projects/placeholderNames";
import { createProjectResource } from "@/services/projects/projectResourcesService";
import { localPipelineResourceInput } from "@/services/projects/resourceDescriptor";
import {
  remotePipelineIdentity,
  type WorkareaTarget,
} from "@/services/projects/resourceTarget";
import {
  ProjectResourcesQueryKeys,
  ProjectsQueryKeys,
} from "@/services/projects/types";
import { extractCanonicalName } from "@/utils/canonicalPipelineName";
import { isValidComponentSpec } from "@/utils/componentSpec";
import { getInitialName } from "@/utils/getComponentName";
import { extractCloneableTaskArguments } from "@/utils/nodes/taskArguments";
interface TangentProjectAgentProviderProps {
  sessionId: string | undefined;
  bundleSessionIds: string[];
  children: ReactNode;
}

/**
 * @todo: deduplicate with ClonePipelineButton
 */
async function clonePipelineFromRun(
  storage: PipelineStorageService,
  runInspect: RunInspectDeps,
  runId: string,
): Promise<{ pipelineName: string; remote?: RemotePipelineRef }> {
  const run = await runInspect.getRunDetails(runId);
  const rootExecutionId = run.root_execution_id;
  if (!rootExecutionId) {
    throw new Error(`Run ${runId} has no root execution to clone.`);
  }
  const details = await runInspect.getExecutionDetails(rootExecutionId);
  const componentSpec = details.task_spec.componentRef.spec;

  if (!isValidComponentSpec(componentSpec)) {
    throw new Error(`Run ${runId} has no pipeline spec to clone.`);
  }
  const taskArguments = extractCloneableTaskArguments(
    details.task_spec.arguments,
  );
  // The API types the spec as ComponentSpecOutput (nullable name); the domain
  // ComponentSpec differs only in that nullability and is handled at runtime by
  // downstream consumers, matching useRunViewLoadState.
  const canonicalName = extractCanonicalName(
    buildTaskSpecShape(details?.task_spec, componentSpec),
  );

  const name = getInitialName(componentSpec, canonicalName);
  const result = await copyRunToPipeline(
    storage,
    componentSpec,
    runId,
    name,
    taskArguments,
  );

  if (!result.name) {
    throw new Error(`Failed to clone the pipeline for run ${runId}.`);
  }
  return { pipelineName: result.name, remote: result.remote };
}

/**
 * Builds the project's workarea tools once, then gives every session a person
 * can chat with its own browser environment: the active session and each bundle
 * session the dispatcher has delegated to as a tab. Each environment does two
 * jobs on its socket — it hosts those workarea tools and an editor sub-agent
 * runtime bound to a bridge that routes to whichever pipeline tab is active.
 * That second job catches editor spawns not bound to a specific tab's
 * environment; a spawn that names a tab is still hosted by that tab's own view.
 */
export function TangentProjectAgentProvider({
  sessionId,
  bundleSessionIds,
  children,
}: TangentProjectAgentProviderProps) {
  const notify = useToastNotification();
  const { config: aiConfig } = useAiProviderSettings();
  const { backendUrl } = useBackend();
  const queryClient = useQueryClient();
  const store = useTangentProject();
  const storage = usePipelineStorage();
  const { enabled: studioWorkflowsEnabled } = useStudioEmbed();
  const { baseUrl } = useTangentBaseUrl(store.projectId);
  const tangent = useTangent();
  const { localPipelines, remotePipelineNames } = useProjectResourceItems(
    store.projectId,
  );

  const authToken = useRemoteEnvAuthToken();
  const authTokenRef = useRef(authToken);
  const backendUrlRef = useRef(backendUrl);
  const baseUrlRef = useRef(baseUrl);
  const tangentRef = useRef(tangent);
  const notifyRef = useRef(notify);
  const pipelineLookupsRef = useRef({ localPipelines, remotePipelineNames });
  const readSessionResourceRef = useRef<
    ((uri: string) => Promise<string>) | null
  >(null);

  // Stable across renders so passing them to a per-session connection doesn't
  // tear its socket down and rebuild it on every render.
  const [onError] = useState(
    () => (message: string) => notifyRef.current(message, "error"),
  );
  const [getAuthToken] = useState(() => () => authTokenRef.current);
  const [registerReadResource] = useState(
    () => (read: ((uri: string) => Promise<string>) | null) => {
      readSessionResourceRef.current = read;
    },
  );

  // A project-level backend bridge for the run inspect tools: read-only run and
  // execution fetches that don't need any one tab's canvas spec, so Prime can
  // inspect runs without spawning a sub-agent. Backend/auth are read lazily via
  // refs so a single instance survives config changes.
  const [runInspect] = useState<RunInspectDeps>(() => {
    const deps: BridgeDeps = {
      getSpec: () => null,
      getActiveSubgraphPath: () => [],
      getActiveSubgraphTaskId: () => undefined,
      getBackendUrl: () => backendUrlRef.current,
      getAuthToken: () => authTokenRef.current,
      queryClient,
    };
    const run = createRunBridgeHandlers(deps);
    const debug = createDebugBridgeHandlers(deps);
    return {
      getRunDetails: run.getRunDetails,
      debugPipelineRun: run.debugPipelineRun,
      getExecutionDetails: debug.getExecutionDetails,
      getExecutionState: debug.getExecutionState,
      getContainerState: debug.getContainerState,
      getContainerLog: debug.getContainerLog,
    };
  });

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);
  useEffect(() => {
    backendUrlRef.current = backendUrl;
  }, [backendUrl]);
  useEffect(() => {
    baseUrlRef.current = baseUrl;
  }, [baseUrl]);
  useEffect(() => {
    tangentRef.current = tangent;
  }, [tangent]);
  useEffect(() => {
    notifyRef.current = notify;
  }, [notify]);
  useEffect(() => {
    pipelineLookupsRef.current = { localPipelines, remotePipelineNames };
  }, [localPipelines, remotePipelineNames]);

  const refreshProjectResources = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ProjectResourcesQueryKeys.All(store.projectId),
      }),
      queryClient.invalidateQueries({
        queryKey: ProjectsQueryKeys.Id(store.projectId),
      }),
    ]);
  };

  // Everything here acts on one project, so it's built again for the next.
  const { projectCard, tools, routingBridge, agentTargets } = useBuiltFor(
    store,
    () => {
      const naming = createNamingHandlers({
        projectId: store.projectId,
        getActiveSessionId: () => store.activeSessionId,
        getPipelineBridge: () => store.getActiveTabBridge(),
        onRenamed: () => refreshProjectResources(),
      });
      const projectCard = createProjectCardHandlers({
        projectId: store.projectId,
        queryClient,
        getActiveSessionId: () => store.activeSessionId,
        getBaseUrl: () => baseUrlRef.current ?? undefined,
        getAuthToken: () => authTokenRef.current,
        getTangent: () => tangentRef.current,
        getPipelineLookups: () => pipelineLookupsRef.current,
        getRunDetails: runInspect.getRunDetails,
        onResourcesChanged: () => refreshProjectResources(),
      });
      const tools = {
        ...createProjectCardRemoteTools(() => projectCard),
        ...createBundleSessionRemoteTools(() => ({
          openBundleSession: async ({ bundleId, task, title }) => {
            const name = title ?? nameFromPrompt(task) ?? "Agentic session";
            const sessionId = await store.startChildSession({
              prompt: task,
              name,
              bundleId,
            });
            if (!sessionId) {
              throw new Error(
                `Could not start a session for bundle "${bundleId}".`,
              );
            }
            return { sessionId, title: name };
          },
        })),
        ...createWorkareaRemoteTools(
          () => ({
            openTarget: (target, title) =>
              store.openWorkareaTarget(target, title, {
                recordRunInSessionId: store.activeSessionId,
              }),
            getTabs: () => store.workareaTabs,
            getActiveTabId: () => store.activeWorkareaTabId ?? undefined,
            closeTab: (id) => store.closeWorkareaTab(id),
            getEnvironmentId: (id) => store.getTabEnvironmentId(id),
            waitForEnvironment: (id) => store.waitForTabEnvironment(id),
            runInspect,
            createPipeline: async (name) => {
              const file = await createAndAttachPipeline({
                storage,
                name: name ?? UNNAMED_PIPELINE,
                attach: async (input) => {
                  const resource = await createProjectResource(
                    store.projectId,
                    input,
                  );
                  await refreshProjectResources();
                  return resource;
                },
              });
              return {
                pipelineName: file.storageKey,
                fileId: file.id,
                target: pipelineFileTarget(file),
              };
            },
            importPipeline: async (yaml, name) => {
              const file = await importAndAttachPipeline({
                storage,
                yaml,
                name,
                attach: (input) =>
                  createProjectResource(store.projectId, input),
              });
              await refreshProjectResources();
              return { pipelineName: file.storageKey, fileId: file.id };
            },
            readSessionResource: async (uri) => {
              const read = readSessionResourceRef.current;
              if (!read) {
                throw new Error(
                  "The session environment is not connected, so its resources cannot be read yet.",
                );
              }
              return read(uri);
            },
            clonePipeline: async (runId) => {
              const { pipelineName, remote } = await clonePipelineFromRun(
                storage,
                runInspect,
                runId,
              );
              if (remote) {
                await createProjectResource(
                  store.projectId,
                  remotePipelineResourceInput(remote.pipelineId, pipelineName),
                );
                await refreshProjectResources();
                const target: WorkareaTarget = {
                  type: "pipeline",
                  identity: remotePipelineIdentity(remote.pipelineId),
                };
                return { pipelineName, target };
              }
              const registered =
                await storage.resolvePipelineByName(pipelineName);
              await createProjectResource(
                store.projectId,
                localPipelineResourceInput({
                  localName: pipelineName,
                  ...(registered ? { localId: registered.id } : undefined),
                }),
              );
              await refreshProjectResources();
              return { pipelineName };
            },
            refreshResources: refreshProjectResources,
            renameProject: naming.renameProject,
            nameSession: naming.nameSession,
            namePipeline: naming.namePipeline,
          }),
          { studioWorkflowsEnabled },
        ),
      };
      return {
        projectCard,
        tools,
        routingBridge: createActiveTabRoutingBridge(() =>
          store.getActiveTabBridge(),
        ),
        agentTargets: createAgentTargetRouter(() => store.getActiveTabBridge()),
      };
    },
  );

  const connectedSessionIds = bundleSessionIds.filter((id) => id !== sessionId);

  return (
    <ProjectCardHandlersContext.Provider value={projectCard}>
      {baseUrl && sessionId && (
        <SessionWorkareaConnection
          sessionId={sessionId}
          baseUrl={baseUrl}
          projectId={store.projectId}
          tools={tools}
          routingBridge={routingBridge}
          agentTargets={agentTargets}
          aiConfig={aiConfig}
          getAuthToken={getAuthToken}
          onError={onError}
          registerReadResource={registerReadResource}
        />
      )}
      {baseUrl &&
        connectedSessionIds.map((connectedSessionId) => (
          <SessionWorkareaConnection
            key={connectedSessionId}
            sessionId={connectedSessionId}
            baseUrl={baseUrl}
            projectId={store.projectId}
            tools={tools}
            routingBridge={routingBridge}
            agentTargets={agentTargets}
            aiConfig={aiConfig}
            getAuthToken={getAuthToken}
            onError={onError}
          />
        ))}
      {children}
    </ProjectCardHandlersContext.Provider>
  );
}
