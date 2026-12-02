import { afterEach, describe, expect, it, vi } from "vitest";

async function loadBundleId() {
  vi.resetModules();
  const { TANGENT_BUNDLE_ID } = await import("./constants");
  return TANGENT_BUNDLE_ID;
}

describe("TANGENT_BUNDLE_ID", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses the open-source tangle-oss bundle when the build sets none", async () => {
    vi.stubEnv("VITE_TANGENT_BUNDLE_ID", "");

    expect(await loadBundleId()).toBe("tangle-oss");
  });

  it("uses the bundle the build names", async () => {
    vi.stubEnv("VITE_TANGENT_BUNDLE_ID", " research ");

    expect(await loadBundleId()).toBe("research");
  });
});
