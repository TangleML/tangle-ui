import { fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { expect, it, vi } from "vitest";

import { CHAT_TAB_VALUE } from "@/routes/v2/pages/Tangent/store/TangentProjectStore";

import { TangentChatPane } from "./TangentChatPane";

vi.mock("@tangent/embed-react", () => ({
  Chat: () => createElement("tangent-chat", { "data-testid": "chat-prime" }),
}));

it("reads the local prompt sender and ignores unsigned prompts and broadcasts", () => {
  const onAuthor = vi.fn();
  render(
    <TangentChatPane
      sessionId="session-1"
      tabs={[]}
      activeTab={CHAT_TAB_VALUE}
      onTabChange={vi.fn()}
      onCloseTab={vi.fn()}
      onPromptAuthor={onAuthor}
    />,
  );
  const chat = screen.getByTestId("chat-prime");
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
