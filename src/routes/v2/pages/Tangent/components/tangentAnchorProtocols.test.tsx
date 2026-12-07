import type { AnchorProtocolProps } from "@tangent/embed-react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { APP_ROUTES } from "@/routes/appRoutes";

import { tangentAnchorProtocols } from "./tangentAnchorProtocols";

const openWorkareaTarget = vi.fn();
const notify = vi.fn();

vi.mock("@/routes/v2/pages/Tangent/context/TangentProjectContext", () => ({
  useTangentProject: () => ({
    openWorkareaTarget,
    activeSessionId: "session-1",
    projectId: "project-1",
  }),
}));

vi.mock("@/hooks/useToastNotification", () => ({
  default: () => notify,
}));

vi.mock("@/routes/runRoutes", () => ({
  getDefaultRunPath: (runId: string) => `/runs/${runId}`,
}));

const RunAnchor = tangentAnchorProtocols.run;

function anchorProps(
  overrides: Partial<AnchorProtocolProps> = {},
): AnchorProtocolProps {
  return {
    href: "run://id/run_1",
    protocol: "run",
    path: "id/run_1",
    label: "Training run",
    ...overrides,
  };
}

describe("message sources", () => {
  const Message = tangentAnchorProtocols.message;

  it("opens the original message without losing an unsaved project draft", async ({
    onTestFinished,
  }) => {
    const scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    onTestFinished(() => scroll.mockRestore());
    const root = createRootRoute();
    const project = createRoute({
      getParentRoute: () => root,
      path: APP_ROUTES.TANGENT_PROJECT,
      component: () => (
        <>
          <textarea aria-label="Project draft" />
          <Message
            {...anchorProps({
              path: "old-session/original%20message",
              label: "Earlier decision",
            })}
          />
        </>
      ),
    });
    const router = createRouter({
      routeTree: root.addChildren([project]),
      history: createMemoryHistory({
        initialEntries: ["/tangent/project-1?session=current"],
      }),
    });
    await router.load();
    render(<RouterProvider router={router} />);
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Unsaved edit" },
    });

    const link = screen.getByRole("link", { name: "Earlier decision" });
    const url = new URL(link.getAttribute("href")!, window.location.href);
    expect(url.pathname).toBe("/tangent/project-1");
    expect(url.searchParams.get("session")).toBe("old-session");
    expect(url.searchParams.get("message")).toBe("original message");

    fireEvent.click(link);
    await waitFor(() =>
      expect(router.state.location.search).toMatchObject({
        session: "old-session",
        message: "original message",
      }),
    );
    expect(screen.getByRole("textbox")).toHaveValue("Unsaved edit");
  });

  it("leaves an incomplete source as text", () => {
    render(
      <Message
        {...anchorProps({ path: "old-session", label: "Earlier decision" })}
      />,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("Earlier decision")).toBeInTheDocument();
  });
});

describe("tangentAnchorProtocols run anchor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("open", vi.fn());
  });

  it("opens the run in the workarea on a plain click, adding it to this chat's runs", () => {
    render(<RunAnchor {...anchorProps()} />);
    fireEvent.click(screen.getByRole("button"));

    expect(openWorkareaTarget).toHaveBeenCalledWith(
      { type: "run", identity: "id/run_1" },
      "Training run",
      { recordRunInSessionId: "session-1" },
    );
    expect(window.open).not.toHaveBeenCalled();
  });

  it("opens the run in the workarea on a shift-click", () => {
    render(<RunAnchor {...anchorProps()} />);
    fireEvent.click(screen.getByRole("button"), { shiftKey: true });

    expect(openWorkareaTarget).toHaveBeenCalled();
    expect(window.open).not.toHaveBeenCalled();
  });

  it.each([
    ["ctrl", { ctrlKey: true }],
    ["meta", { metaKey: true }],
  ])("opens the run page in a new tab on a %s-click", (_modifier, event) => {
    render(<RunAnchor {...anchorProps()} />);
    fireEvent.click(screen.getByRole("button"), event);

    expect(window.open).toHaveBeenCalledWith("/runs/run_1", "_blank");
    expect(openWorkareaTarget).not.toHaveBeenCalled();
  });

  it("accepts a bare run id", () => {
    render(<RunAnchor {...anchorProps({ path: "run_2" })} />);
    fireEvent.click(screen.getByRole("button"), { metaKey: true });

    expect(window.open).toHaveBeenCalledWith("/runs/run_2", "_blank");
  });

  it.each(["id/../../users/me", "id/r-1?x=1", "..", "r 1", "r-1%2Fcancel"])(
    "disables the chip for %s, which could not be a run's id",
    (path) => {
      render(<RunAnchor {...anchorProps({ href: `run://${path}`, path })} />);

      expect(screen.getByRole("button")).toBeDisabled();
    },
  );

  it("disables the chip when the path is not a run", () => {
    render(<RunAnchor {...anchorProps({ path: "name/nope" })} />);

    expect(screen.getByRole("button")).toBeDisabled();
  });
});

describe("tangentAnchorProtocols pipeline and document anchors", () => {
  beforeEach(() => vi.clearAllMocks());

  it("opens a referenced pipeline in the workarea", () => {
    const PipelineAnchor = tangentAnchorProtocols.pipeline;
    render(
      <PipelineAnchor
        {...anchorProps({
          href: "pipeline://id/p-1",
          protocol: "pipeline",
          path: "id/p-1",
          label: "Churn model",
        })}
      />,
    );
    fireEvent.click(screen.getByRole("button"));

    expect(openWorkareaTarget).toHaveBeenCalledWith(
      { type: "pipeline", identity: "id/p-1" },
      "Churn model",
      { recordRunInSessionId: "session-1" },
    );
  });

  it("opens a referenced document in the workarea", () => {
    const DocumentAnchor = tangentAnchorProtocols.document;
    render(
      <DocumentAnchor
        {...anchorProps({
          href: "document://id/d-1",
          protocol: "document",
          path: "id/d-1",
          label: "Brief",
        })}
      />,
    );
    fireEvent.click(screen.getByRole("button"));

    expect(openWorkareaTarget).toHaveBeenCalledWith(
      { type: "document", identity: "id/d-1" },
      "Brief",
      { recordRunInSessionId: "session-1" },
    );
  });

  function openedPipeline(href: string) {
    const PipelineAnchor = tangentAnchorProtocols.pipeline;
    render(
      <PipelineAnchor
        {...anchorProps({
          href,
          protocol: "pipeline",
          path: href.slice("pipeline://".length),
          label: "Mine",
        })}
      />,
    );
    fireEvent.click(screen.getByRole("button"));
    return openWorkareaTarget.mock.calls[0]?.[0];
  }

  it.each([
    ["Train model (copy)", "pipeline://name/Train%20model%20(copy)"],
    ["Café ☃", "pipeline://name/Caf%C3%A9%20%E2%98%83"],
    ["Top 5%", "pipeline://name/Top%205%25"],
    ["50%off sale", "pipeline://name/50%off%20sale"],
  ])(
    "opens the pipeline named %s from the address the chat's markdown makes of it",
    (name, href) => {
      expect(openedPipeline(href)).toEqual({
        type: "pipeline",
        identity: `name/${name}`,
      });
    },
  );

  it.each(["Train model (copy)", "Café ☃", "Top 5%", "50%off sale"])(
    "opens the pipeline named %s from its address as typed",
    (name) => {
      expect(openedPipeline(`pipeline://name/${name}`)).toEqual({
        type: "pipeline",
        identity: `name/${name}`,
      });
    },
  );

  it("can't open a link that isn't a workarea target", () => {
    const PipelineAnchor = tangentAnchorProtocols.pipeline;
    render(
      <PipelineAnchor
        {...anchorProps({
          href: "pipeline://nowhere",
          protocol: "pipeline",
          path: "nowhere",
          label: "Lost",
        })}
      />,
    );

    expect(screen.getByRole("button")).toBeDisabled();
  });
});
