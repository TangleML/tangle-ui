import { fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { CHAT_TAB_VALUE } from "@/routes/v2/pages/Tangent/store/TangentProjectStore";

import { TangentChatPane } from "./TangentChatPane";

vi.mock("@tangent/embed-react", () => ({
  Chat: ({
    agentId,
    autoFocus,
    onResourcesChange,
  }: {
    agentId?: string;
    autoFocus?: boolean;
    onResourcesChange?: () => void;
  }) =>
    createElement("tangent-chat", {
      "data-testid": agentId ? `chat-${agentId}` : "chat-prime",
      "data-autofocus": String(Boolean(autoFocus)),
      onClick: () => onResourcesChange?.(),
    }),
}));

const noop = () => undefined;

function renderPane(
  activeTab = CHAT_TAB_VALUE,
  onResourcesChange: () => void = noop,
  onPromptAuthor?: (authorId: string) => void,
) {
  return render(
    <TangentChatPane
      sessionId="sess-1"
      tabs={[{ id: "agent-1", title: "Architect" }]}
      activeTab={activeTab}
      onTabChange={noop}
      onCloseTab={noop}
      onResourcesChange={onResourcesChange}
      onPromptAuthor={onPromptAuthor}
    />,
  );
}

describe("TangentChatPane", () => {
  /** A session opens for someone to type in, so the composer takes the caret. */
  it("hands the caret to the session composer", () => {
    renderPane();

    expect(screen.getByTestId("chat-prime")).toHaveAttribute(
      "data-autofocus",
      "true",
    );
  });

  /**
   * Opening a sub-agent's tab is navigation, not an invitation to type, and the
   * caret may well be somewhere the person put it on purpose.
   */
  it("leaves the caret alone when a sub-agent tab mounts", () => {
    renderPane("agent-1");

    expect(screen.getByTestId("chat-agent-1")).toHaveAttribute(
      "data-autofocus",
      "false",
    );
  });

  it("reads the identified sender from the local chat and ignores unsigned prompts and broadcasts", () => {
    const onAuthor = vi.fn();
    renderPane("agent-1", noop, onAuthor);
    const chat = screen.getByTestId("chat-agent-1");
    fireEvent(
      chat,
      new CustomEvent("resources-change", {
        bubbles: true,
        detail: { authorId: "observer" },
      }),
    );
    fireEvent(
      chat,
      new CustomEvent("send-prompt", {
        bubbles: true,
        detail: { content: "old shell" },
      }),
    );
    fireEvent(
      chat,
      new CustomEvent("send-prompt", {
        bubbles: true,
        detail: { content: "hello", authorId: "writer" },
      }),
    );
    expect(onAuthor).toHaveBeenCalledExactlyOnceWith("writer");
  });

  it("hears of a change once, from Prime's chat, when every chat of the session reports it", () => {
    const onResourcesChange = vi.fn();
    renderPane("agent-1", onResourcesChange);

    fireEvent.click(screen.getByTestId("chat-prime"));
    fireEvent.click(screen.getByTestId("chat-agent-1"));

    expect(onResourcesChange).toHaveBeenCalledTimes(1);
  });
});
