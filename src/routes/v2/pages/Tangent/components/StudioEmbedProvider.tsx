import type { ReactNode } from "react";

import {
  createRequiredContext,
  useRequiredContext,
} from "@/hooks/useRequiredContext";
import { useTheme } from "@/providers/ThemeProvider";
import { useAgenticWorkflows } from "@/routes/v2/pages/Tangent/hooks/useAgenticWorkflows";
import { useStudioRuntime } from "@/routes/v2/pages/Tangent/hooks/useStudioRuntime";
import { useTangentEmbedToken } from "@/routes/v2/pages/Tangent/hooks/useTangentEmbedToken";
import { StudioProvider } from "@/vendor/studio-embed-react";

interface StudioEmbedContextValue {
  enabled: boolean;
  ready: boolean;
}

const StudioEmbedContext =
  createRequiredContext<StudioEmbedContextValue>("StudioEmbedContext");

export function useStudioEmbed() {
  return useRequiredContext(StudioEmbedContext);
}

/**
 * Loads the Tangle Studio embed runtime and, once registered, wraps the
 * workarea in a `StudioProvider` so every `studio-*` kind resolves its API
 * config. The provider element is `display: contents` so it never shows up in
 * the workspace's flex layout. When the workspace hasn't opted in or the
 * runtime isn't ready, children still render and the context reports it, so a
 * restored Studio tab shows a notice rather than an orphaned custom element.
 */
export function StudioEmbedProvider({
  projectId,
  children,
}: {
  projectId: string;
  children: ReactNode;
}) {
  const { resolvedTheme } = useTheme();
  const { enabled, runtimeUrl, apiBase, studioBaseUrl } =
    useAgenticWorkflows(projectId);
  const runtimeStatus = useStudioRuntime(enabled ? runtimeUrl : null);
  const getToken = useTangentEmbedToken(studioBaseUrl);

  const ready = enabled && runtimeStatus === "ready" && apiBase !== null;

  if (!ready) {
    return (
      <StudioEmbedContext value={{ enabled, ready: false }}>
        {children}
      </StudioEmbedContext>
    );
  }

  return (
    <StudioEmbedContext value={{ enabled, ready: true }}>
      <StudioProvider
        apiBase={apiBase}
        getToken={getToken}
        colorScheme={resolvedTheme}
        className="contents"
      >
        {children}
      </StudioProvider>
    </StudioEmbedContext>
  );
}
