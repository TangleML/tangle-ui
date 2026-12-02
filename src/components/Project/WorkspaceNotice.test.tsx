import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useBackend } from "@/providers/BackendProvider";
import {
  ProjectsApiUnavailableError,
  WorkspacesApiError,
} from "@/services/projects/errors";
import type { Workspace } from "@/services/projects/types";
import { useWorkspaces } from "@/services/projects/useWorkspaces";

import { WorkspaceNotice } from "./WorkspaceNotice";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));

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

  it("keeps the reason for any other failure to load the workspaces", () => {
    mockWorkspaces(
      undefined,
      new WorkspacesApiError("Failed to list workspaces", 500),
    );

    render(<WorkspaceNotice />);

    expect(
      screen.getByText(
        "Could not load workspaces, so a project cannot be created: Failed to list workspaces",
      ),
    ).toBeVisible();
    expect(
      screen.queryByText("Projects aren't available on this backend"),
    ).toBeNull();
  });

  /** The open-source backend predates the Projects API and answers 404. */
  it("explains a backend without the Projects API instead of failing", () => {
    mockWorkspaces(
      undefined,
      new ProjectsApiUnavailableError("Failed to list workspaces"),
    );

    render(<WorkspaceNotice />);

    expect(
      screen.getByText("Projects aren't available on this backend"),
    ).toBeVisible();
    expect(
      screen.getByText(/need a Tangle backend that includes the Projects API/),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Open Beta Features" }),
    ).toHaveAttribute("href", "/settings/beta-features");
    expect(screen.queryByText(/Could not load workspaces/)).toBeNull();
  });
});
