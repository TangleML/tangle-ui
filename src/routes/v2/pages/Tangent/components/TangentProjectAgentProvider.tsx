import { useTangent } from "@tangent/embed-react";
import { useQueryClient } from "@tanstack/react-query";
import * as Comlink from "comlink";
import { type ReactNode, useEffect, useRef, useState } from "react";

import type { RemoteEnvWorkerApi } from "@/agent/createRemoteEnvWorkerApi";
import type { TraceScope } from "@/agent/middleware/agentTrace";
import { buildTaskSpecShape } from "@/components/shared/PipelineRunNameTemplate/types";
import { useAiProviderSettings } from "@/hooks/useAiProviderSettings";
import useToastNotification from "@/hooks/useToastNotification";
import { useBackend } from "@/providers/BackendProvider";
import { ProjectCardHandlersContext } from "@/routes/v2/pages/Tangent/context/ProjectCardHandlersContext";
import { useTangentProject } from "@/routes/v2/pages/Tangent/context/TangentProjectContext";
import { useBuiltFor } from "@/routes/v2/pages/Tangent/hooks/useBuiltFor";
import { useProjectResourceItems } from "@/routes/v2/pages/Tangent/hooks/useProjectResourceItems";
import { useRemoteEnvAuthToken } from "@/routes/v2/pages/Tangent/hooks/useRemoteEnvAuthToken";
import { useTangentBaseUrl } from "@/routes/v2/pages/Tangent/hooks/useTangentBaseUrl";
import { connectRemoteEnvWithRefresh } from "@/routes/v2/pages/Tangent/services/connectRemoteEnvWithRefresh";
import {
  createActiveTabRoutingBridge,
  createAgentTargetRouter,
} from "@/routes/v2/pages/Tangent/services/createActiveTabRoutingBridge";
import { createNamingHandlers } from "@/routes/v2/pages/Tangent/services/createNamingHandlers";
import { createProjectCardHandlers } from "@/routes/v2/pages/Tangent/services/createProjectCardHandlers";
import { createProjectCardRemoteTools } from "@/routes/v2/pages/Tangent/services/createProjectCardRemoteTools";
import {
  createWorkareaRemoteTools,
  type RunInspectDeps,
} from "@/routes/v2/pages/Tangent/services/createWorkareaRemoteTools";
import { devCollaboratorToken } from "@/routes/v2/pages/Tangent/services/devCollaborator";
import { createRemoteEnvAgentWorker } from "@/routes/v2/pages/Tangent/services/remoteEnvAgentWorker";
import {
  createRemoteEnvHost,
  describeBrowserEnv,
} from "@/routes/v2/pages/Tangent/services/remoteEnvHost";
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
import { decodeBase64Utf8 } from "@/utils/string";

interface TangentProjectAgentProviderProps {
  sessionId: string | undefined;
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
 * One environment does two jobs on a single socket: it hosts the workarea tools
 * an agent arranges the workarea with, and an editor sub-agent runtime bound to
 * a bridge that routes to whichever pipeline tab is active. That second job
 * catches editor spawns not bound to a specific tab's environment; a spawn that
 * names a tab is still hosted by that tab's own embedded view.
 */
export function TangentProjectAgentProvider({
  sessionId,
  children,
}: TangentProjectAgentProviderProps) {
  const notify = useToastNotification();
  const { config: aiConfig } = useAiProviderSettings();
  const { backendUrl } = useBackend();
  const queryClient = useQueryClient();
  const store = useTangentProject();
  const storage = usePipelineStorage();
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
  const aiConfigRef = useRef(aiConfig);
  const traceScopeRef = useRef<TraceScope | undefined>(
    sessionId ? { projectId: store.projectId, sessionId } : undefined,
  );
  const workerRef = useRef<Comlink.Remote<RemoteEnvWorkerApi> | null>(null);
  const readSessionResourceRef = useRef<
    ((uri: string) => Promise<string>) | null
  >(null);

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

  // Push AI config into the worker whenever the user changes it, so a turn
  // uses the latest provider settings without rebuilding the connection.
  useEffect(() => {
    aiConfigRef.current = aiConfig;
    void workerRef.current?.setAiConfig(aiConfig);
  }, [aiConfig]);

  // Nothing to file an event under until a session exists, so the worker's
  // scope is left unset rather than stamped with a placeholder.
  useEffect(() => {
    if (!sessionId) return;
    traceScopeRef.current = { projectId: store.projectId, sessionId };
    void workerRef.current?.setTraceScope(traceScopeRef.current);
  }, [store.projectId, sessionId]);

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
        getAuthToken: () =>
          devCollaboratorToken(baseUrlRef.current) ?? authTokenRef.current,
        getTangent: () => tangentRef.current,
        getPipelineLookups: () => pipelineLookupsRef.current,
        getRunDetails: runInspect.getRunDetails,
        onResourcesChanged: () => refreshProjectResources(),
      });
      const tools = {
        ...createProjectCardRemoteTools(() => projectCard),
        ...createWorkareaRemoteTools(() => ({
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
              attach: (input) => createProjectResource(store.projectId, input),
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
        })),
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

  useEffect(() => {
    // A simulated chat participant cannot host tools backed by the browser account.
    if (!sessionId || !baseUrl || devCollaboratorToken(baseUrl)) return;
    const activeSessionId = sessionId;

    const onError = (message: string) => notifyRef.current(message, "error");

    const worker = createRemoteEnvAgentWorker();
    const remote = Comlink.wrap<RemoteEnvWorkerApi>(worker);
    workerRef.current = remote;

    void remote.init(Comlink.proxy(routingBridge), { mode: "editor" });
    void remote.setAiConfig(aiConfigRef.current);
    if (traceScopeRef.current) {
      void remote.setTraceScope(traceScopeRef.current);
    }

    const host = createRemoteEnvHost({
      url: baseUrl,
      worker: remote,
      onError,
      tools,
      sessionId: activeSessionId,
      agentTargets,
      metadata: describeBrowserEnv({ mode: "editor" }),
    });

    readSessionResourceRef.current = async (uri) => {
      const { content } = await host.readResource(uri);
      return decodeBase64Utf8(content);
    };

    const stop = connectRemoteEnvWithRefresh({
      host,
      baseUrl,
      sessionId: activeSessionId,
      // A stable id so this project-level workarea host keeps its place across
      // token refreshes, mirroring the per-tab `${sessionId}:${tabId}` ids.
      initialEnvironmentId: `${activeSessionId}:workarea`,
      getAuthToken: () => authTokenRef.current,
      onError,
    });

    return () => {
      stop();
      host.disconnect();
      worker.terminate();
      workerRef.current = null;
      readSessionResourceRef.current = null;
    };
  }, [sessionId, tools, routingBridge, agentTargets, baseUrl]);

  return (
    <ProjectCardHandlersContext.Provider value={projectCard}>
      {children}
    </ProjectCardHandlersContext.Provider>
  );
}
