import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pointerTo } from "@/services/localPipelines/localPipelinesService";
import {
  ProjectsApiError,
  ProjectsApiUnavailableError,
} from "@/services/projects/errors";
import type { ProjectPipelineRef } from "@/services/projects/pipelineResource";
import { useAddResourceToProject } from "@/services/projects/useProjectResources";
import { useReachableProjects } from "@/services/projects/useReachableProjects";

import { AddToProjectDialog } from "./AddToProjectDialog";

const mutate = vi.fn();
const notify = vi.fn();
const track = vi.fn();
const onAdded = vi.fn();
const onOpenChange = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));

vi.mock("@/services/projects/useProjectResources", () => ({
  useAddResourceToProject: vi.fn(),
}));

vi.mock("@/services/projects/useReachableProjects", () => ({
  useReachableProjects: vi.fn(),
}));

vi.mock("@/services/localPipelines/localPipelinesService", () => ({
  pointerTo: vi.fn(),
}));

vi.mock("@/hooks/useToastNotification", () => ({ default: () => notify }));

vi.mock("@/providers/AnalyticsProvider", () => ({
  useAnalytics: () => ({ track }),
}));

function mockProjects(
  items = [{ id: "project-1", name: "Churn work" }],
  error: Error | null = null,
) {
  vi.mocked(useReachableProjects).mockReturnValue({
    projects: items,
    isPending: false,
    error,
  } as unknown as ReturnType<typeof useReachableProjects>);
}

const dialog = (
  memberProjectIds: string[] = [],
  pipeline: ProjectPipelineRef = { source: "local", name: "Churn model" },
) =>
  render(
    <AddToProjectDialog
      pipeline={pipeline}
      memberProjectIds={memberProjectIds}
      onOpenChange={onOpenChange}
      onAdded={onAdded}
    />,
  );

describe("AddToProjectDialog", () => {
  beforeEach(() => {
    mockProjects();
    vi.mocked(useAddResourceToProject).mockReturnValue({
      mutate,
      isPending: false,
    } as unknown as ReturnType<typeof useAddResourceToProject>);
    vi.mocked(pointerTo).mockResolvedValue({
      localName: "Churn model",
      localId: "file-1",
    });
  });
  afterEach(() => vi.resetAllMocks());

  it("files the pipeline under the project that was picked", async () => {
    dialog();

    await userEvent.click(screen.getByRole("button", { name: /Churn work/ }));

    await waitFor(() => expect(mutate).toHaveBeenCalled());
    expect(mutate.mock.calls[0][0]).toMatchObject({
      projectId: "project-1",
      input: { entity: "document", metadata: { type: "local_pipeline" } },
    });
  });

  it("files a backend pipeline by its id rather than as a browser pointer", async () => {
    dialog([], {
      source: "remote",
      pipelineId: "pipeline-7",
      name: "Churn model",
    });

    await userEvent.click(screen.getByRole("button", { name: /Churn work/ }));

    await waitFor(() => expect(mutate).toHaveBeenCalled());
    expect(mutate.mock.calls[0][0]).toEqual({
      projectId: "project-1",
      input: {
        entity: "pipeline",
        entityId: "pipeline-7",
        name: "Churn model",
      },
    });
    expect(pointerTo).not.toHaveBeenCalled();
  });

  /** Attribution follows membership, so the project just joined is where runs go. */
  it("sends the runs of this tab to the project it joined", async () => {
    dialog();

    await userEvent.click(screen.getByRole("button", { name: /Churn work/ }));
    await waitFor(() => expect(mutate).toHaveBeenCalled());
    mutate.mock.calls[0][1].onSuccess();

    expect(onAdded).toHaveBeenCalledWith("project-1");
  });

  it("does not offer a project the pipeline is already in", () => {
    dialog(["project-1"]);

    expect(screen.getByRole("button", { name: /Churn work/ })).toBeDisabled();
    expect(screen.getByText("Added")).toBeInTheDocument();
  });

  it("narrows the list to what was searched for", async () => {
    mockProjects([
      { id: "project-1", name: "Churn work" },
      { id: "project-2", name: "Q3 models" },
    ]);
    dialog();

    await userEvent.type(
      screen.getByRole("textbox", { name: "Search projects" }),
      "q3",
    );

    expect(screen.getByRole("button", { name: /Q3 models/ })).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /Churn work/ }),
    ).not.toBeInTheDocument();
  });

  it("says so when there is no project to add it to", () => {
    mockProjects([]);

    dialog();

    expect(screen.getByText("No projects yet")).toBeInTheDocument();
  });

  it("explains a backend without the Projects API instead of failing", () => {
    mockProjects(
      [],
      new ProjectsApiUnavailableError("Failed to list projects"),
    );

    dialog();

    expect(
      screen.getByText("Projects aren't available on this backend"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Error loading projects")).toBeNull();
    expect(screen.queryByText("No projects yet")).toBeNull();
  });

  it("reports any other failure to list the projects", () => {
    mockProjects([], new ProjectsApiError("Failed to list projects", 500));

    dialog();

    expect(screen.getByText("Error loading projects")).toBeInTheDocument();
    expect(screen.getByText("Failed to list projects")).toBeInTheDocument();
    expect(screen.queryByText("No projects yet")).toBeNull();
  });
});
