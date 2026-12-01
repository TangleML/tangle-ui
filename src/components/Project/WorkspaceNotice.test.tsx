import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useBackend } from "@/providers/BackendProvider";
import type { Workspace } from "@/services/projects/types";
import { useWorkspaces } from "@/services/projects/useWorkspaces";

import { WorkspaceNotice } from "./WorkspaceNotice";

vi.mock("@/services/projects/useWorkspaces", () => ({
  useWorkspaces: vi.fn(),
}));

vi.mock("@/providers/BackendProvider", () => ({
  useBackend: vi.fn(),
}));

const workspace = (overrides: Partial<Workspace> = {}): Workspace => ({
  id: "ws-1",
  name: "Research",
  description: null,
  isActive: true,
  metadata: null,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  ...overrides,
});

function mockWorkspaces(
  data: Workspace[] | undefined,
  error: Error | null = null,
) {
  vi.mocked(useWorkspaces).mockReturnValue({
    data,
    error,
  } as unknown as ReturnType<typeof useWorkspaces>);
}

describe("WorkspaceNotice", () => {
  beforeEach(() => {
    vi.mocked(useBackend).mockReturnValue({
      backendUrl: "http://localhost:8000",
    } as ReturnType<typeof useBackend>);
  });

  afterEach(() => vi.resetAllMocks());

  it("says nothing while the workspaces are on their way", () => {
    mockWorkspaces(undefined);

    const { container } = render(<WorkspaceNotice />);

    expect(container).toBeEmptyDOMElement();
  });

  it("says nothing when there is a workspace to create in", () => {
    mockWorkspaces([workspace()]);

    const { container } = render(<WorkspaceNotice />);

    expect(container).toBeEmptyDOMElement();
  });

  it("explains how to create a workspace when none takes new projects", () => {
    mockWorkspaces([workspace({ isActive: false })]);

    render(<WorkspaceNotice />);

    expect(screen.getByText("Projects cannot be created yet")).toBeVisible();
    expect(
      screen.getByText(/create one with Create Workspace in its API docs/),
    ).toBeVisible();
    expect(
      screen.getByText(/Otherwise, ask your Tangle admin\./),
    ).toBeVisible();
    const docsLink = screen.getByRole("link", {
      name: /Open backend API docs/,
    });
    expect(docsLink).toHaveAttribute("href", "http://localhost:8000/docs");
    expect(docsLink).toHaveAttribute("target", "_blank");
    expect(docsLink).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("says why the workspaces could not be loaded", () => {
    mockWorkspaces(undefined, new Error("Gateway timeout"));

    render(<WorkspaceNotice />);

    expect(
      screen.getByText(
        "Could not load workspaces, so a project cannot be created: Gateway timeout",
      ),
    ).toBeVisible();
  });
});
