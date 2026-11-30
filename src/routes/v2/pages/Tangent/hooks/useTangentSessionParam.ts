import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import {
  readTangentSessionParam,
  TANGENT_SESSION_SEARCH_PARAM,
} from "@/routes/tangentSearch";
import { devCollaboratorToken } from "@/routes/v2/pages/Tangent/services/devCollaborator";
import type { TangentProjectStore } from "@/routes/v2/pages/Tangent/store/TangentProjectStore";

/**
 * A link selects a session by url. The ask is then taken back out: left there,
 * returning to a session the user has since left would fight them for the
 * selection. A link asking for a new session is `usePrepareProjectArrival`'s.
 */
export function useTangentSessionParam(store: TangentProjectStore) {
  const search = useSearch({ strict: false });
  const navigate = useNavigate();
  const handled = useRef<TangentProjectStore | null>(null);

  const asked = readTangentSessionParam(search);
  const sessionId = asked?.kind === "existing" ? asked.sessionId : undefined;

  const activeSessionId = store.activeSessionId;
  const guest = !!devCollaboratorToken(store.tangentBaseUrl);
  const asksForNew = asked?.kind === "new";
  useEffect(() => {
    // A test tab keeps its selected chat in the link so refreshing rejoins it.
    // The project store already selected the arrival session at construction.
    if (guest) {
      if (!asksForNew && activeSessionId && sessionId !== activeSessionId) {
        void navigate({
          to: ".",
          search: (previous: Record<string, unknown>) => ({
            ...previous,
            [TANGENT_SESSION_SEARCH_PARAM]: activeSessionId,
          }),
          replace: true,
        } as never);
      }
      return;
    }
    if (!sessionId || handled.current === store) return;
    handled.current = store;

    store.selectSession(sessionId);

    void navigate({
      to: ".",
      search: (previous: Record<string, unknown>) => {
        const next = { ...previous };
        delete next[TANGENT_SESSION_SEARCH_PARAM];
        return next;
      },
      replace: true,
    } as never);
  }, [sessionId, navigate, store, guest, asksForNew, activeSessionId]);
}
