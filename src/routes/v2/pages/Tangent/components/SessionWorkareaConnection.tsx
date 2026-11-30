import type { RemoteToolMap } from "@tangent/remote-subagent";
import * as Comlink from "comlink";
import { useEffect, useRef } from "react";

import type { RemoteEnvWorkerApi } from "@/agent/createRemoteEnvWorkerApi";
import type { TraceScope } from "@/agent/middleware/agentTrace";
import type { ToolBridgeApi } from "@/agent/toolBridgeApi";
import { connectRemoteEnvWithRefresh } from "@/routes/v2/pages/Tangent/services/connectRemoteEnvWithRefresh";
import type { AgentTargetRouter } from "@/routes/v2/pages/Tangent/services/createActiveTabRoutingBridge";
import { createRemoteEnvAgentWorker } from "@/routes/v2/pages/Tangent/services/remoteEnvAgentWorker";
import {
  createRemoteEnvHost,
  describeBrowserEnv,
} from "@/routes/v2/pages/Tangent/services/remoteEnvHost";
import type { AiProviderConfig } from "@/types/aiProvider";
import { decodeBase64Utf8 } from "@/utils/string";

interface SessionWorkareaConnectionProps {
  sessionId: string;
  baseUrl: string;
  projectId: string;
  tools: RemoteToolMap;
  routingBridge: ToolBridgeApi;
  agentTargets: AgentTargetRouter;
  aiConfig: AiProviderConfig;
  getAuthToken: () => string | undefined;
  onError: (message: string) => void;
  registerReadResource?: (
    read: ((uri: string) => Promise<string>) | null,
  ) => void;
}

/**
 * Connects one session to the browser workarea host so its agent can see and
 * drive the canvas. The dispatcher and each bundle session it delegates to runs
 * on its own socket, so every session a person can chat with gets its own host;
 * without one its Prime reports no browser connected and has no workarea tools.
 */
export function SessionWorkareaConnection({
  sessionId,
  baseUrl,
  projectId,
  tools,
  routingBridge,
  agentTargets,
  aiConfig,
  getAuthToken,
  onError,
  registerReadResource,
}: SessionWorkareaConnectionProps) {
  const aiConfigRef = useRef(aiConfig);
  const workerRef = useRef<Comlink.Remote<RemoteEnvWorkerApi> | null>(null);

  useEffect(() => {
    aiConfigRef.current = aiConfig;
    void workerRef.current?.setAiConfig(aiConfig);
  }, [aiConfig]);

  useEffect(() => {
    const traceScope: TraceScope = { projectId, sessionId };
    void workerRef.current?.setTraceScope(traceScope);
  }, [projectId, sessionId]);

  useEffect(() => {
    const worker = createRemoteEnvAgentWorker();
    const remote = Comlink.wrap<RemoteEnvWorkerApi>(worker);
    workerRef.current = remote;

    void remote.init(Comlink.proxy(routingBridge), { mode: "editor" });
    void remote.setAiConfig(aiConfigRef.current);
    void remote.setTraceScope({ projectId, sessionId });

    const host = createRemoteEnvHost({
      url: baseUrl,
      worker: remote,
      onError,
      tools,
      sessionId,
      agentTargets,
      metadata: describeBrowserEnv({ mode: "editor" }),
    });

    registerReadResource?.(async (uri) => {
      const { content } = await host.readResource(uri);
      return decodeBase64Utf8(content);
    });

    const stop = connectRemoteEnvWithRefresh({
      host,
      baseUrl,
      sessionId,
      // A stable id so this session's workarea host keeps its place across
      // token refreshes, mirroring the per-tab `${sessionId}:${tabId}` ids.
      initialEnvironmentId: `${sessionId}:workarea`,
      getAuthToken,
      onError,
    });

    return () => {
      stop();
      host.disconnect();
      worker.terminate();
      workerRef.current = null;
      registerReadResource?.(null);
    };
  }, [
    sessionId,
    baseUrl,
    projectId,
    tools,
    routingBridge,
    agentTargets,
    getAuthToken,
    onError,
    registerReadResource,
  ]);

  return null;
}
