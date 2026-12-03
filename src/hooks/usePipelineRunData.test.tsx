import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  GetExecutionInfoResponse,
  GetGraphExecutionStateResponse,
  PipelineRunResponse,
} from "@/api/types.gen";
import {
  fetchExecutionDetails,
  fetchExecutionState,
  fetchPipelineRun,
} from "@/services/executionService";
import { HttpError, RemoteAuthError } from "@/utils/fetchWithErrorHandling";

import {
  useExecutionQueryData,
  usePipelineRunData,
} from "./usePipelineRunData";

const BACKEND_URL = "http://test-backend";

vi.mock("@/providers/BackendProvider", () => ({
  useBackend: () => ({
    backendUrl: BACKEND_URL,
    configured: true,
    available: true,
    ready: true,
  }),
}));

vi.mock("@/services/executionService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/executionService")>()),
  fetchPipelineRun: vi.fn(),
  fetchExecutionDetails: vi.fn(),
  fetchExecutionState: vi.fn(),
}));

const RUN_ID = "run-123";
const ROOT_EXECUTION_ID = "root-exec-456";

const pipelineRun: PipelineRunResponse = {
  id: RUN_ID,
  root_execution_id: ROOT_EXECUTION_ID,
  created_by: "test-user",
  created_at: "2024-01-01T00:00:00Z",
};

const executionDetails: GetExecutionInfoResponse = {
  id: ROOT_EXECUTION_ID,
  pipeline_run_id: RUN_ID,
  task_spec: { componentRef: { spec: { name: "Test Pipeline" } } },
  child_task_execution_ids: {},
};

const executionState: GetGraphExecutionStateResponse = {
  child_execution_status_stats: {},
};

describe("usePipelineRunData", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, retryDelay: 0 },
      },
    });
    vi.clearAllMocks();
    vi.mocked(fetchExecutionDetails).mockResolvedValue(executionDetails);
    vi.mocked(fetchExecutionState).mockResolvedValue(executionState);
  });

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  it("resolves a run id to its root execution and fetches that execution", async () => {
    vi.mocked(fetchPipelineRun).mockResolvedValue(pipelineRun);

    const { result } = renderHook(() => usePipelineRunData(RUN_ID), {
      wrapper,
    });

    await waitFor(() => {
      expect(result.current.executionData).toBeDefined();
    });

    expect(fetchPipelineRun).toHaveBeenCalledWith(RUN_ID, BACKEND_URL);
    expect(fetchExecutionDetails).toHaveBeenCalledWith(
      ROOT_EXECUTION_ID,
      BACKEND_URL,
    );
    expect(fetchExecutionState).toHaveBeenCalledWith(
      ROOT_EXECUTION_ID,
      BACKEND_URL,
    );
    expect(result.current.executionData).toEqual({
      details: executionDetails,
      state: executionState,
    });
    expect(result.current.rootExecutionId).toBe(ROOT_EXECUTION_ID);
    expect(result.current.error).toBeNull();
  });

  it("returns an error and does not fetch the execution when the id is not a run id", async () => {
    const notFound = new Error("Pipeline run not found");
    vi.mocked(fetchPipelineRun).mockRejectedValue(notFound);

    const { result } = renderHook(() => usePipelineRunData(ROOT_EXECUTION_ID), {
      wrapper,
    });

    await waitFor(() => {
      expect(result.current.error).toBe(notFound);
    });

    expect(fetchPipelineRun).toHaveBeenCalledWith(
      ROOT_EXECUTION_ID,
      BACKEND_URL,
    );
    expect(fetchExecutionDetails).not.toHaveBeenCalled();
    expect(fetchExecutionState).not.toHaveBeenCalled();
    expect(result.current.executionData).toBeUndefined();
  });

  it("leaves rootExecutionId undefined when the run lookup fails", async () => {
    const notFound = new Error("Pipeline run not found");
    vi.mocked(fetchPipelineRun).mockRejectedValue(notFound);

    const { result } = renderHook(() => usePipelineRunData(ROOT_EXECUTION_ID), {
      wrapper,
    });

    await waitFor(() => {
      expect(result.current.error).toBe(notFound);
    });

    expect(result.current.rootExecutionId).toBeUndefined();
  });

  it("does not retry the run lookup on a remote auth error", async () => {
    const retryingQueryClient = new QueryClient({
      defaultOptions: {
        queries: { retryDelay: 0 },
      },
    });
    const authError = new RemoteAuthError(
      `${BACKEND_URL}/api/pipeline_runs/${RUN_ID}`,
    );
    vi.mocked(fetchPipelineRun).mockRejectedValue(authError);

    const { result } = renderHook(() => usePipelineRunData(RUN_ID), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={retryingQueryClient}>
          {children}
        </QueryClientProvider>
      ),
    });

    await waitFor(() => {
      expect(result.current.error).toBe(authError);
    });

    expect(fetchPipelineRun).toHaveBeenCalledTimes(1);
    expect(fetchExecutionDetails).not.toHaveBeenCalled();
  });

  it("does not retry the run lookup when the run is not found", async () => {
    const retryingQueryClient = new QueryClient({
      defaultOptions: {
        queries: { retryDelay: 0 },
      },
    });
    const notFound = new HttpError(
      `HTTP 404 Not Found: Run not found (URL: ${BACKEND_URL}/api/pipeline_runs/${RUN_ID})`,
      404,
    );
    vi.mocked(fetchPipelineRun).mockRejectedValue(notFound);

    const { result } = renderHook(() => usePipelineRunData(RUN_ID), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={retryingQueryClient}>
          {children}
        </QueryClientProvider>
      ),
    });

    await waitFor(() => {
      expect(result.current.error).toBe(notFound);
    });

    expect(fetchPipelineRun).toHaveBeenCalledTimes(1);
    expect(fetchExecutionDetails).not.toHaveBeenCalled();
  });

  it("returns an error and does not fetch any execution when the run has no root execution", async () => {
    vi.mocked(fetchPipelineRun).mockResolvedValue({
      ...pipelineRun,
      root_execution_id: "",
    });

    const { result } = renderHook(() => usePipelineRunData(RUN_ID), {
      wrapper,
    });

    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });

    expect(result.current.error?.message).toContain("has no root execution");
    expect(fetchExecutionDetails).not.toHaveBeenCalled();
    expect(fetchExecutionState).not.toHaveBeenCalled();
    expect(result.current.executionData).toBeUndefined();
  });
});

describe("useExecutionQueryData", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, retryDelay: 0 },
      },
    });
    vi.clearAllMocks();
    vi.mocked(fetchExecutionDetails).mockResolvedValue(executionDetails);
    vi.mocked(fetchExecutionState).mockResolvedValue(executionState);
  });

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  it("fetches the execution by its id without looking up a pipeline run", async () => {
    const { result } = renderHook(
      () => useExecutionQueryData(ROOT_EXECUTION_ID),
      {
        wrapper,
      },
    );

    await waitFor(() => {
      expect(result.current.executionData).toBeDefined();
    });

    expect(fetchExecutionDetails).toHaveBeenCalledWith(
      ROOT_EXECUTION_ID,
      BACKEND_URL,
    );
    expect(fetchExecutionState).toHaveBeenCalledWith(
      ROOT_EXECUTION_ID,
      BACKEND_URL,
    );
    expect(fetchPipelineRun).not.toHaveBeenCalled();
    expect(result.current.rootExecutionId).toBe(ROOT_EXECUTION_ID);
    expect(result.current.error).toBeNull();
  });
});
