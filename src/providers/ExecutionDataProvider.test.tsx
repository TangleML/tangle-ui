import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  GetExecutionInfoResponse,
  GetGraphExecutionStateResponse,
  PipelineRunResponse,
} from "@/api/types.gen";
import {
  fetchExecutionDetails,
  fetchExecutionState,
  fetchPipelineRun,
  useFetchPipelineRunMetadata,
} from "@/services/executionService";

import {
  ExecutionDataProvider,
  useExecutionData,
} from "./ExecutionDataProvider";

const BACKEND_URL = "http://test-backend";

vi.mock("@/providers/BackendProvider", () => ({
  useBackend: () => ({
    backendUrl: BACKEND_URL,
    configured: true,
    available: true,
    ready: true,
  }),
}));

vi.mock("@/providers/ComponentSpecProvider", () => ({
  useComponentSpec: () => {
    const [currentSubgraphPath, navigateToPath] = useState<string[]>(["root"]);
    return { currentSubgraphPath, navigateToPath };
  },
}));

vi.mock("@/services/executionService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/executionService")>()),
  fetchPipelineRun: vi.fn(),
  fetchExecutionDetails: vi.fn(),
  fetchExecutionState: vi.fn(),
  useFetchPipelineRunMetadata: vi.fn(),
}));

const RUN_ID = "run-123";
const ROOT_EXECUTION_ID = "root-exec-456";
const SUBGRAPH_TASK_ID = "subgraph-task";
const SUBGRAPH_EXECUTION_ID = "subgraph-exec-789";

const pipelineRun: PipelineRunResponse = {
  id: RUN_ID,
  root_execution_id: ROOT_EXECUTION_ID,
  created_by: "test-user",
  created_at: "2024-01-01T00:00:00Z",
};

const rootDetails: GetExecutionInfoResponse = {
  id: ROOT_EXECUTION_ID,
  pipeline_run_id: RUN_ID,
  task_spec: { componentRef: { spec: { name: "Test Pipeline" } } },
  child_task_execution_ids: { [SUBGRAPH_TASK_ID]: SUBGRAPH_EXECUTION_ID },
};

const subgraphDetails: GetExecutionInfoResponse = {
  id: SUBGRAPH_EXECUTION_ID,
  pipeline_run_id: RUN_ID,
  parent_execution_id: ROOT_EXECUTION_ID,
  task_spec: { componentRef: { spec: { name: "Subgraph" } } },
  child_task_execution_ids: {},
};

const executionState: GetGraphExecutionStateResponse = {
  child_execution_status_stats: {},
};

const detailsById: Record<string, GetExecutionInfoResponse> = {
  [ROOT_EXECUTION_ID]: rootDetails,
  [SUBGRAPH_EXECUTION_ID]: subgraphDetails,
};

let context: ReturnType<typeof useExecutionData> | undefined;

const ContextProbe = ({
  onValue,
}: {
  onValue: (value: ReturnType<typeof useExecutionData>) => void;
}) => {
  onValue(useExecutionData());
  return null;
};

describe("ExecutionDataProvider", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, retryDelay: 0 },
      },
    });
    context = undefined;
    vi.clearAllMocks();
    vi.mocked(fetchPipelineRun).mockResolvedValue(pipelineRun);
    vi.mocked(fetchExecutionDetails).mockImplementation(async (executionId) => {
      const details = detailsById[executionId];
      if (!details) {
        throw new Error(`Execution ${executionId} not found`);
      }
      return details;
    });
    vi.mocked(fetchExecutionState).mockResolvedValue(executionState);
    vi.mocked(useFetchPipelineRunMetadata).mockReturnValue({
      data: pipelineRun,
      isLoading: false,
      error: null,
    } as unknown as ReturnType<typeof useFetchPipelineRunMetadata>);
  });

  afterEach(() => {
    cleanup();
  });

  const renderProvider = (
    pipelineRunId: string,
    subgraphExecutionId?: string,
  ) =>
    render(
      <QueryClientProvider client={queryClient}>
        <ExecutionDataProvider
          pipelineRunId={pipelineRunId}
          subgraphExecutionId={subgraphExecutionId}
        >
          <ContextProbe
            onValue={(value) => {
              context = value;
            }}
          />
        </ExecutionDataProvider>
      </QueryClientProvider>,
    );

  it("at root fetches the run and its root execution, never an execution with the run id", async () => {
    renderProvider(RUN_ID);

    await waitFor(() => {
      expect(context?.state).toBe(executionState);
    });

    expect(fetchPipelineRun).toHaveBeenCalledWith(RUN_ID, BACKEND_URL);
    expect(vi.mocked(fetchExecutionDetails).mock.calls).toEqual([
      [ROOT_EXECUTION_ID, BACKEND_URL],
    ]);
    expect(vi.mocked(fetchExecutionState).mock.calls).toEqual([
      [ROOT_EXECUTION_ID, BACKEND_URL],
    ]);
    expect(context?.rootExecutionId).toBe(ROOT_EXECUTION_ID);
    expect(context?.details).toBe(rootDetails);
    expect(context?.error).toBeNull();
  });

  it("with a subgraph execution id fetches that execution and never looks it up as a run", async () => {
    renderProvider(RUN_ID, SUBGRAPH_EXECUTION_ID);

    await waitFor(() => {
      expect(context?.details).toBe(subgraphDetails);
    });

    expect(fetchExecutionDetails).toHaveBeenCalledWith(
      SUBGRAPH_EXECUTION_ID,
      BACKEND_URL,
    );
    expect(fetchExecutionState).toHaveBeenCalledWith(
      SUBGRAPH_EXECUTION_ID,
      BACKEND_URL,
    );
    expect(vi.mocked(fetchPipelineRun).mock.calls).toEqual([
      [RUN_ID, BACKEND_URL],
    ]);
    expect(context?.currentExecutionId).toBe(SUBGRAPH_EXECUTION_ID);
    expect(context?.rootExecutionId).toBe(ROOT_EXECUTION_ID);
    expect(context?.error).toBeNull();
  });

  it("sets the error and fetches no execution when the route id is not a run id", async () => {
    const notFound = new Error("Pipeline run not found");
    vi.mocked(fetchPipelineRun).mockRejectedValue(notFound);

    renderProvider(ROOT_EXECUTION_ID);

    await waitFor(() => {
      expect(context?.error).toBe(notFound);
    });

    expect(fetchPipelineRun).toHaveBeenCalledWith(
      ROOT_EXECUTION_ID,
      BACKEND_URL,
    );
    expect(fetchExecutionDetails).not.toHaveBeenCalled();
    expect(fetchExecutionState).not.toHaveBeenCalled();
    expect(context?.rootExecutionId).toBeUndefined();
  });

  it("keys the metadata query by the pipeline run id, never an execution id", async () => {
    renderProvider(RUN_ID, SUBGRAPH_EXECUTION_ID);

    await waitFor(() => {
      expect(context?.details).toBe(subgraphDetails);
    });

    const metadataIds = vi
      .mocked(useFetchPipelineRunMetadata)
      .mock.calls.map(([runId]) => runId);
    expect(new Set(metadataIds)).toEqual(new Set([RUN_ID]));
    expect(context?.metadata).toBe(pipelineRun);
  });
});
