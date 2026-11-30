import { useEffect, useState } from "react";

import { loadEmbedRuntime } from "@/vendor/studio-embed-react";

export type StudioRuntimeStatus = "disabled" | "loading" | "ready" | "error";

export function useStudioRuntime(
  runtimeUrl: string | null,
): StudioRuntimeStatus {
  const [status, setStatus] = useState<StudioRuntimeStatus>(
    runtimeUrl ? "loading" : "disabled",
  );

  useEffect(() => {
    if (!runtimeUrl) {
      setStatus("disabled");
      return;
    }

    let cancelled = false;
    setStatus("loading");
    loadEmbedRuntime(runtimeUrl).then(
      () => {
        if (!cancelled) setStatus("ready");
      },
      () => {
        if (!cancelled) setStatus("error");
      },
    );

    return () => {
      cancelled = true;
    };
  }, [runtimeUrl]);

  return status;
}
