import { Query, useQuery } from "@tanstack/react-query";

import { HOURS } from "@/components/shared/ComponentEditor/constants";
import { useBackend } from "@/providers/BackendProvider";
import {
  fetchExecutionDetails,
  fetchExecutionState,
  fetchPipelineRun,
} from "@/services/executionService";
import {
  flattenExecutionStatusStats,
  isExecutionComplete,
} from "@/utils/executionStatus";
import { RemoteAuthError } from "@/utils/fetchWithErrorHandling";

const NUM_RETRIES = 3;

const retryUnlessAuth = (failureCount: number, error: Error) =>
  !(error instanceof RemoteAuthError) && failureCount < NUM_RETRIES;

export const useExecutionQueryData = (executionId: string) => {
  const { backendUrl } = useBackend();

  const rootExecutionId = executionId;

  const { data: executionDetails, error: executionDetailsError } = useQuery({
    enabled: !!rootExecutionId,
    queryKey: ["execution-details", rootExecutionId],
    queryFn: async () => {
      if (!rootExecutionId) {
        throw new Error("No root execution id found");
      }

      return fetchExecutionDetails(rootExecutionId, backendUrl);
    },
    staleTime: 1 * HOURS,
    retry: retryUnlessAuth,
  });

  const {
    data: executionData,
    error: executionDataError,
    isLoading,
  } = useQuery({
    enabled: !!rootExecutionId && !!executionDetails,
    queryKey: ["pipeline-run", rootExecutionId],
    queryFn: async () => {
      if (!rootExecutionId) {
        throw new Error("No root execution id found");
      }

      const state = await fetchExecutionState(rootExecutionId, backendUrl);

      return {
        details: executionDetails,
        state,
      };
    },
    refetchInterval: (data) => {
      if (data instanceof Query) {
        const { state } = data.state.data || {};
        if (!state) {
          return false;
        }
        const stats = flattenExecutionStatusStats(
          state.child_execution_status_stats,
        );
        return isExecutionComplete(stats) ? false : 5000;
      }
      return false;
    },
    staleTime: 5000,
    retry: retryUnlessAuth,
  });

  return {
    executionData,
    rootExecutionId,
    isLoading,
    error: executionDetailsError ?? executionDataError,
  };
};

/* Accepts a pipeline run id only and returns execution details and state of its root execution */
export const usePipelineRunData = (runId: string) => {
  const { backendUrl } = useBackend();

  const { data: resolvedRootExecutionId, error: resolveError } = useQuery({
    queryKey: ["pipeline-run-execution-id", runId],
    queryFn: async () => {
      const { root_execution_id } = await fetchPipelineRun(runId, backendUrl);

      if (!root_execution_id) {
        throw new Error(`Pipeline run ${runId} has no root execution`);
      }

      return root_execution_id;
    },
    enabled: !!runId && runId.length > 0,
    staleTime: Infinity,
    retry: retryUnlessAuth,
  });

  const {
    executionData,
    isLoading,
    error: executionError,
  } = useExecutionQueryData(resolvedRootExecutionId ?? "");

  return {
    executionData,
    rootExecutionId: resolvedRootExecutionId,
    isLoading,
    error: resolveError ?? executionError,
  };
};
