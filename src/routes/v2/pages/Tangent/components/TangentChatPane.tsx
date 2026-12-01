import {
  Chat,
  type EmbedAgent,
  type EmbedCommand,
  type EmbedReference,
} from "@tangent/embed-react";
import type { ReactNode } from "react";

import { Icon } from "@/components/ui/icon";
import { Tabs, TabsContent, TabsTrigger, TabStrip } from "@/components/ui/tabs";
import { CloseableTabTrigger } from "@/routes/v2/pages/Tangent/components/CloseableTabTrigger";
import {
  type AgentTab,
  CHAT_TAB_VALUE,
} from "@/routes/v2/pages/Tangent/store/TangentProjectStore";

const FORCE_MOUNTED_TAB_PANEL =
  "min-h-0 overflow-hidden data-[state=active]:flex data-[state=active]:flex-col data-[state=inactive]:hidden";

interface TangentChatPaneProps {
  sessionId: string;
  tabs: AgentTab[];
  activeTab: string;
  onTabChange: (value: string) => void;
  onCloseTab: (id: string) => void;
  onOpenAgent?: (agent: EmbedAgent) => void;
  onRemoveAgent?: (id: string) => void;
  references?: EmbedReference[];
  commands?: EmbedCommand[];
  onOpenArtifact?: (url: string, title: string) => void;
  onSendPrompt?: (content: string) => void;
  onPromptAuthor?: (authorId: string) => void;
  onError?: (message: string) => void;
  onResourcesChange?: () => void;
  headerAction?: ReactNode;
}

/**
 * The tabbed Tangent chat surface: a "Prime" tab plus one tab per opened
 * sub-agent. Shared by the editor's docked Tangent window and the Tangent
 * Shell project workspace so their chat behavior stays in sync.
 */
export function TangentChatPane({
  sessionId,
  tabs,
  activeTab,
  onTabChange,
  onCloseTab,
  onOpenAgent,
  onRemoveAgent,
  references,
  commands,
  onOpenArtifact,
  onSendPrompt,
  onPromptAuthor,
  onError,
  onResourcesChange,
  headerAction,
}: TangentChatPaneProps) {
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      ref={(element) => {
        if (!element || !onPromptAuthor) return;
        // The pinned React wrapper forwards only the text of a submitted prompt.
        const onSend = (event: Event) => {
          if (
            !(event.target instanceof HTMLElement) ||
            event.target.localName !== "tangent-chat"
          )
            return;
          const authorId = (event as CustomEvent<{ authorId?: string }>).detail
            ?.authorId;
          if (typeof authorId === "string" && authorId)
            onPromptAuthor(authorId);
        };
        element.addEventListener("send-prompt", onSend);
        return () => element.removeEventListener("send-prompt", onSend);
      }}
    >
      <Tabs
        value={activeTab}
        onValueChange={onTabChange}
        className="flex h-full min-h-0 flex-col gap-0"
      >
        <TabStrip trailing={headerAction}>
          <TabsTrigger value={CHAT_TAB_VALUE}>
            <Icon name="MessageSquare" size="xs" />
            Prime
          </TabsTrigger>
          {tabs.map((tab) => (
            <CloseableTabTrigger
              key={tab.id}
              value={tab.id}
              title={tab.title}
              onClose={() => onCloseTab(tab.id)}
            />
          ))}
        </TabStrip>
        <TabsContent
          value={CHAT_TAB_VALUE}
          forceMount
          className={FORCE_MOUNTED_TAB_PANEL}
        >
          <Chat
            sessionId={sessionId}
            autoFocus
            className="h-full min-h-0"
            style={{ height: "100%" }}
            onOpenAgent={onOpenAgent}
            onRemoveAgent={onRemoveAgent}
            references={references}
            commands={commands}
            onOpenArtifact={onOpenArtifact}
            onSendPrompt={onSendPrompt}
            onError={onError}
            // Every chat of a session reports the same changes, so only
            // this one, which is always mounted, is listened to.
            onResourcesChange={onResourcesChange}
          />
        </TabsContent>
        {tabs.map((tab) => (
          <TabsContent
            key={tab.id}
            value={tab.id}
            forceMount
            className={FORCE_MOUNTED_TAB_PANEL}
          >
            <Chat
              sessionId={sessionId}
              agentId={tab.id}
              className="h-full min-h-0"
              style={{ height: "100%" }}
              onOpenAgent={onOpenAgent}
              onRemoveAgent={onRemoveAgent}
              references={references}
              onOpenArtifact={onOpenArtifact}
              onSendPrompt={onSendPrompt}
              onError={onError}
            />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
