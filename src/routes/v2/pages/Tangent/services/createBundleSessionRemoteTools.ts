import type { RemoteToolMap } from "@tangent/remote-subagent";

import { isRecord } from "@/utils/typeGuards";

interface BundleSessionResult {
  sessionId: string | undefined;
  title: string | undefined;
}

/** Live handle into the chat the bundle-session tool spawns into. */
export interface BundleSessionToolDeps {
  openBundleSession: (input: {
    bundleId: string;
    task: string;
    title: string | undefined;
  }) => Promise<BundleSessionResult>;
}

function requireString(args: unknown, key: string): string {
  const value = isRecord(args) ? args[key] : undefined;
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`\`${key}\` is required and must be a non-empty string.`);
  }
  return value.trim();
}

function optionalString(args: unknown, key: string): string | undefined {
  const value = isRecord(args) ? args[key] : undefined;
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`\`${key}\` must be a non-empty string when provided.`);
  }
  return value.trim();
}

/**
 * The host side of the dispatcher's `delegate` hand-off: `delegate` only
 * prepares `{ bundleId, task, title? }`, and spawning the specialist session is
 * the host's job. This boots a new chat session running `bundleId` with `task`
 * as its opening instruction, alongside the dispatcher's own chat rather than
 * in the workarea.
 */
export function createBundleSessionRemoteTools(
  getDeps: () => BundleSessionToolDeps,
): RemoteToolMap {
  return {
    open_bundle_session: {
      description:
        "Spawn a new chat session running a specialist agent bundle with an " +
        "opening task, as prepared by the dispatcher's `delegate` hand-off. " +
        "The session opens beside this chat (not in the workarea) and runs " +
        "`task` immediately. Returns `{ ok, sessionId, title }`.",
      inputSchema: {
        type: "object",
        properties: {
          bundleId: {
            type: "string",
            description:
              "Id of the agent bundle to run, from the `delegate` hand-off.",
          },
          task: {
            type: "string",
            description: "The opening instruction for the specialist session.",
          },
          title: {
            type: "string",
            description:
              "Optional title for the new session; defaults to a generated one.",
          },
        },
        required: ["bundleId", "task"],
      },
      execute: async (args) => {
        const bundleId = requireString(args, "bundleId");
        const task = requireString(args, "task");
        const title = optionalString(args, "title");
        const { sessionId, title: resolvedTitle } =
          await getDeps().openBundleSession({ bundleId, task, title });
        return { ok: true, sessionId, title: resolvedTitle };
      },
    },
  };
}
