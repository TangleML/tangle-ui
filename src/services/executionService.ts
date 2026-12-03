import { useQuery } from "@tanstack/react-query";

import { getGraphExecutionStateApiExecutionsIdStateGet } from "@/api/sdk.gen";
import type {
  GetArtifactInfoResponse,
  GetArtifactsApiExecutionsIdArtifactsGetResponse,
  GetArtifactSignedUrlResponse,
  GetContainerExecutionLogResponse,
  GetContainerExecutionStateResponse,
  GetExecutionInfoResponse,
  PipelineRunResponse,
} from "@/api/types.gen";
import { useBackend } from "@/providers/BackendProvider";
import {
  DEFAULT_RATE_LIMIT_RPS,
  TWENTY_FOUR_HOURS_IN_MS,
} from "@/utils/constants";
import {
  CONTAINER_STATUSES_PRE_LAUNCH,
  flattenExecutionStatusStats,
  getOverallExecutionStatusFromStats,
  isStatusActivelyLogging,
} from "@/utils/executionStatus";
import {
  fetchWithErrorHandling,
  RemoteAuthError,
  retryUnlessAuthOrNotFound,
} from "@/utils/fetchWithErrorHandling";
import { rateLimit } from "@/utils/rateLimit";

const CONTAINER_STATE_POLL_INTERVAL_MS = 5000;

export const retryUnlessAuth = (failureCount: number, error: Error) =>
  !(error instanceof RemoteAuthError) && failureCount < 3;

export const fetchExecutionState = async (
  executionId: string,
  backendUrl: string,
) => {
  const url = `${backendUrl}/api/executions/${encodeURIComponent(executionId)}/state`;
  return fetchWithErrorHandling(url);
};

export const fetchExecutionDetails = async (
  executionId: string,
  backendUrl: string,
): Promise<GetExecutionInfoResponse> => {
  const url = `${backendUrl}/api/executions/${encodeURIComponent(executionId)}/details`;
  return fetchWithErrorHandling(url);
};

export const useFetchExecutionDetails = (
  executionId: string | undefined,
  status: string | undefined,
  enabled: boolean,
) => {
  const { backendUrl } = useBackend();

  return useQuery<GetExecutionInfoResponse>({
    queryKey: ["execution-details", executionId, status],
    queryFn: () => fetchExecutionDetails(executionId!, backendUrl),
    enabled: !!executionId && enabled,
    refetchOnWindowFocus: false,
    retry: retryUnlessAuth,
  });
};

export const fetchPipelineRun = async (
  runId: string,
  backendUrl: string,
): Promise<PipelineRunResponse> => {
  const url = `${backendUrl}/api/pipeline_runs/${encodeURIComponent(runId)}`;
  return fetchWithErrorHandling(url);
};

export const useFetchPipelineRunMetadata = (runId: string | undefined) => {
  const { backendUrl } = useBackend();

  return useQuery<PipelineRunResponse>({
    queryKey: ["pipeline-run-metadata", runId],
    queryFn: () => fetchPipelineRun(runId!, backendUrl),
    enabled: !!runId,
    refetchOnWindowFocus: false,
    staleTime: TWENTY_FOUR_HOURS_IN_MS,
    retry: retryUnlessAuthOrNotFound,
  });
};

export const fetchContainerExecutionState = async (
  executionId: string,
  backendUrl: string,
): Promise<GetContainerExecutionStateResponse> => {
  const url = `${backendUrl}/api/executions/${encodeURIComponent(executionId)}/container_state`;
  return fetchWithErrorHandling(url);
};

export const fetchContainerLog = async (
  executionId: string,
  backendUrl: string,
): Promise<GetContainerExecutionLogResponse> => {
  const url = `${backendUrl}/api/executions/${encodeURIComponent(executionId)}/container_log`;
  return fetchWithErrorHandling(url);
};

export const useFetchContainerExecutionState = (
  executionId: string | undefined,
  backendUrl: string,
  status?: string,
) => {
  const shouldFetch =
    !!executionId && (!status || !CONTAINER_STATUSES_PRE_LAUNCH.has(status));

  return useQuery<GetContainerExecutionStateResponse>({
    queryKey: ["container-execution-state", executionId],
    queryFn: () => fetchContainerExecutionState(executionId!, backendUrl),
    enabled: shouldFetch,
    refetchInterval: ({ state }) =>
      isStatusActivelyLogging(state.data?.status)
        ? CONTAINER_STATE_POLL_INTERVAL_MS
        : false,
    refetchOnWindowFocus: false,
    retry: retryUnlessAuth,
  });
};

/**
 * Lightweight function to fetch execution status without fetching full execution details.
 * Returns the highest priority server status from the execution's child tasks.
 */
export const fetchExecutionStatusLight = rateLimit(
  async (executionId: string): Promise<string> => {
    try {
      const result = await getGraphExecutionStateApiExecutionsIdStateGet({
        path: {
          id: executionId,
        },
      });

      if (result.response.status !== 200 || !result.data) {
        return "unknown";
      }

      const stats = flattenExecutionStatusStats(
        result.data.child_execution_status_stats,
      );
      return getOverallExecutionStatusFromStats(stats) ?? "unknown";
    } catch (error) {
      console.error(
        `Error fetching task statuses for run ${executionId}:`,
        error,
      );
      throw error;
    }
  },
  {
    rate: DEFAULT_RATE_LIMIT_RPS - 1,
    bucketSize: 1,
  },
);

export class ArtifactFetchError extends Error {
  constructor(
    public readonly status: number,
    public readonly statusText: string,
    message: string,
  ) {
    super(message);
    this.name = "ArtifactFetchError";
    Object.setPrototypeOf(this, ArtifactFetchError.prototype);
  }
}

export const getArtifactSignedUrl = async (
  artifactId: string,
  backendUrl: string,
): Promise<GetArtifactSignedUrlResponse> => {
  const response = await fetch(
    `${backendUrl}/api/artifacts/${encodeURIComponent(artifactId)}/signed_artifact_url`,
  );
  if (!response.ok) {
    throw new ArtifactFetchError(
      response.status,
      response.statusText,
      "Failed to get signed URL.",
    );
  }
  return response.json();
};

export const getArtifactInfo = async (
  artifactId: string,
  backendUrl: string,
): Promise<GetArtifactInfoResponse> => {
  const response = await fetch(
    `${backendUrl}/api/artifacts/${encodeURIComponent(artifactId)}`,
  );
  if (!response.ok) {
    throw new ArtifactFetchError(
      response.status,
      response.statusText,
      "Failed to load artifact info.",
    );
  }
  return response.json();
};

export const getExecutionArtifacts = async (
  executionId: string,
  backendUrl: string,
) => {
  if (!executionId) return null;
  const response = await fetch(
    `${backendUrl}/api/executions/${encodeURIComponent(executionId)}/artifacts`,
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch artifacts: ${response.statusText}`);
  }
  return response.json() as Promise<GetArtifactsApiExecutionsIdArtifactsGetResponse>;
};
