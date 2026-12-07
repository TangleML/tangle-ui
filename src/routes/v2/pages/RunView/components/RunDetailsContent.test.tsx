import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Annotations } from "@/models/componentSpec/annotations";
import { useRunTeam } from "@/services/teams/useRunTeam";

import { RunDetailsContent } from "./RunDetailsContent";

const mockSpec = {
  name: "Giphy",
  description: undefined,
  annotations: Annotations.from([]),
};

const mockMetadata = {
  id: "run-1",
  root_execution_id: "execution-1",
  created_by: "user-1",
  created_at: "2026-09-23T16:31:50.000Z",
};

const fetchRunAnnotations = vi.fn();
const updateRunAnnotation = vi.fn();
const notify = vi.fn();
let tangentEnabled = false;
let runStats: Record<string, number> | undefined;
let runCreatedBy = mockMetadata.created_by;

const ML_TEAM = { id: "ml-team@example.com", label: "ML Research" };

vi.mock("@/routes/v2/shared/providers/SpecContext", () => ({
  useSpec: () => mockSpec,
}));

vi.mock("@/providers/ExecutionDataProvider", () => ({
  useExecutionData: () => ({
    rootDetails: { task_spec: { arguments: {} } },
    rootState: { child_execution_status_stats: {} },
    metadata: {
      ...mockMetadata,
      created_by: runCreatedBy,
      execution_status_stats: runStats,
    },
    isLoading: false,
    error: undefined,
  }),
}));

vi.mock("@/providers/BackendProvider", () => ({
  useBackend: () => ({ backendUrl: "http://backend", configured: true }),
}));

vi.mock("@/providers/AnalyticsProvider", () => ({
  useAnalytics: () => ({ track: vi.fn() }),
}));

vi.mock("@/hooks/useUserDetails", () => ({
  useUserDetails: () => ({ data: { id: "user-1" } }),
}));

vi.mock("@/hooks/useToastNotification", () => ({ default: () => notify }));

vi.mock("@/services/pipelineRunService", () => ({
  fetchRunAnnotations: (...args: unknown[]) => fetchRunAnnotations(...args),
  updateRunAnnotation: (...args: unknown[]) => updateRunAnnotation(...args),
}));

vi.mock("@/services/teams/useRunTeam", () => ({
  useRunTeam: vi.fn(),
}));

vi.mock("@/components/shared/Execution/PipelineIO", () => ({
  default: () => <div data-testid="pipeline-io" />,
}));

vi.mock("@/components/shared/Settings/useFlags", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/components/shared/Settings/useFlags")
  >()),
  useTangentEnabled: () => tangentEnabled,
}));

vi.mock("@/routes/v2/pages/RunView/hooks/useDebugInTangent", () => ({
  useDebugInTangent: () => ({}),
}));

vi.mock("@/routes/v2/pages/RunView/hooks/useOpenInTangent", () => ({
  useOpenInTangent: () => ({}),
}));

vi.mock("./RunTangentButton", () => ({
  RunTangentButton: ({ label }: { label: string }) => <button>{label}</button>,
}));

vi.mock("./RunDetailsHeader", () => ({
  RunDetailsHeader: ({ pipelineName }: { pipelineName: string }) => (
    <div>{pipelineName}</div>
  ),
}));

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});

const renderPanel = (ui: ReactElement) =>
  render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);

const openDetailsSection = async () => {
  fireEvent.click(screen.getByText("Details"));
  expect(await screen.findByText("Run Notes")).toBeInTheDocument();
};

beforeEach(() => {
  queryClient.clear();
  vi.clearAllMocks();
  vi.mocked(useRunTeam).mockReturnValue({ status: "none" });
});

afterEach(() => {
  cleanup();
  runCreatedBy = mockMetadata.created_by;
});

describe("<RunDetailsContent/>", () => {
  it.each<[string, string | undefined, string]>([
    [
      "tangent",
      "matt@example.test",
      "Submitted by matt@example.test via Tangent",
    ],
    ["tangent", undefined, "Submitted by a Tangent agent"],
  ])(
    "shows the Run Info byline for a %s run requested by %s",
    async (source, requester, expected) => {
      fetchRunAnnotations.mockResolvedValue({
        source,
        requested_by: requester,
      });
      renderPanel(<RunDetailsContent offersTangentHandoff />);
      expect(await screen.findByText(expected)).toBeVisible();
      expect(screen.getByRole("img", { name: expected })).toBeInTheDocument();
    },
  );

  it("shows run annotations", async () => {
    fetchRunAnnotations.mockResolvedValue({
      experiment: "baseline",
      "cost-center": "research",
    });

    renderPanel(<RunDetailsContent offersTangentHandoff />);
    await openDetailsSection();

    expect(await screen.findByText("Run Annotations")).toBeInTheDocument();
    expect(screen.getByText("experiment")).toBeInTheDocument();
    expect(screen.getByText("baseline")).toBeInTheDocument();
    expect(screen.getByText("cost-center")).toBeInTheDocument();
    expect(screen.getByText("research")).toBeInTheDocument();
  });

  it("hides run annotations that are internal or surfaced elsewhere in the panel", async () => {
    fetchRunAnnotations.mockResolvedValue({
      notes: "Run notes",
      tags: "Demo,Secrets",
      source: "web-app",
      "system/pipeline_run.name": "Giphy",
      "system/pipeline_run.created_by": "user-1",
      "tangleml.com/project/id/project-1": "true",
    });

    renderPanel(<RunDetailsContent offersTangentHandoff />);
    await openDetailsSection();

    expect(screen.queryByText("Run Annotations")).not.toBeInTheDocument();
  });

  describe("run notes", () => {
    beforeEach(() => {
      fetchRunAnnotations.mockResolvedValue({ notes: "First try" });
      updateRunAnnotation.mockResolvedValue(undefined);
    });

    it("lets you edit the notes of a run you created", async () => {
      renderPanel(<RunDetailsContent offersTangentHandoff />);
      await openDetailsSection();

      expect(await screen.findByDisplayValue("First try")).toBeInTheDocument();
    });

    it("saves a team's run notes as the team", async () => {
      runCreatedBy = ML_TEAM.id;
      vi.mocked(useRunTeam).mockReturnValue({
        status: "active",
        team: { ...ML_TEAM, canWrite: true },
      });
      renderPanel(<RunDetailsContent offersTangentHandoff />);
      await openDetailsSection();

      const notes = await screen.findByDisplayValue("First try");
      fireEvent.change(notes, { target: { value: "Second try" } });
      fireEvent.blur(notes);

      await waitFor(() =>
        expect(updateRunAnnotation).toHaveBeenCalledWith(
          "run-1",
          "http://backend",
          { key: "notes", value: "Second try" },
          ML_TEAM.id,
        ),
      );
    });

    it("says why the notes couldn't be saved", async () => {
      updateRunAnnotation.mockRejectedValue(
        new Error("Failed to update run annotation: run is locked"),
      );
      renderPanel(<RunDetailsContent offersTangentHandoff />);
      await openDetailsSection();

      const notes = await screen.findByDisplayValue("First try");
      fireEvent.change(notes, { target: { value: "Second try" } });
      fireEvent.blur(notes);

      await waitFor(() =>
        expect(notify).toHaveBeenCalledWith(
          "Failed to update run annotation: run is locked",
          "error",
        ),
      );
    });

    it("shows a team's run notes read-only outside the team", async () => {
      runCreatedBy = ML_TEAM.id;
      vi.mocked(useRunTeam).mockReturnValue({
        status: "not-member",
        team: ML_TEAM,
      });
      renderPanel(<RunDetailsContent offersTangentHandoff />);
      await openDetailsSection();

      expect(await screen.findByText("First try")).toBeInTheDocument();
      expect(screen.queryByRole("textbox")).toBeNull();
    });
  });

  describe("with Tangent", () => {
    beforeEach(() => {
      tangentEnabled = true;
      runStats = { FAILED: 1 };
    });

    afterEach(() => {
      tangentEnabled = false;
      runStats = undefined;
    });

    it("offers to take a failed run to Tangent", () => {
      renderPanel(<RunDetailsContent offersTangentHandoff />);

      expect(
        screen.getByRole("button", { name: "Debug in Tangent" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Open in Tangent" }),
      ).toBeInTheDocument();
    });

    it("offers nothing to take there from inside Tangent", () => {
      renderPanel(<RunDetailsContent offersTangentHandoff={false} />);

      expect(
        screen.queryByRole("button", { name: "Debug in Tangent" }),
      ).toBeNull();
      expect(
        screen.queryByRole("button", { name: "Open in Tangent" }),
      ).toBeNull();
    });
  });
});
