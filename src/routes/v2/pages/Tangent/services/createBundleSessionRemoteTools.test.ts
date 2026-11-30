import { describe, expect, it, vi } from "vitest";

import {
  type BundleSessionToolDeps,
  createBundleSessionRemoteTools,
} from "./createBundleSessionRemoteTools";

function makeDeps(
  overrides: Partial<BundleSessionToolDeps> = {},
): BundleSessionToolDeps {
  return {
    openBundleSession: vi
      .fn()
      .mockResolvedValue({ sessionId: "session-1", title: "Find DSAT" }),
    ...overrides,
  };
}

describe("createBundleSessionRemoteTools", () => {
  it("open_bundle_session spawns the bundle with its task and returns the session", async () => {
    const openBundleSession = vi
      .fn()
      .mockResolvedValue({ sessionId: "session-1", title: "Find DSAT" });
    const tools = createBundleSessionRemoteTools(() =>
      makeDeps({ openBundleSession }),
    );

    const result = await tools.open_bundle_session.execute({
      bundleId: "tangle-dsat",
      task: "Find the DSAT pipeline",
      title: "Find DSAT",
    });

    expect(openBundleSession).toHaveBeenCalledWith({
      bundleId: "tangle-dsat",
      task: "Find the DSAT pipeline",
      title: "Find DSAT",
    });
    expect(result).toEqual({
      ok: true,
      sessionId: "session-1",
      title: "Find DSAT",
    });
  });

  it("open_bundle_session requires a bundleId and task", async () => {
    const tools = createBundleSessionRemoteTools(() => makeDeps());

    await expect(
      tools.open_bundle_session.execute({ task: "do it" }),
    ).rejects.toThrow(/bundleId/);
    await expect(
      tools.open_bundle_session.execute({ bundleId: "b" }),
    ).rejects.toThrow(/task/);
  });
});
