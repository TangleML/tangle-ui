import { afterEach, describe, expect, it, vi } from "vitest";

import {
  devCollaboratorToken,
  joinAsDevCollaborator,
  openDevCollaboratorTab,
} from "./devCollaborator";

const shell = "http://localhost:5173";
const profile = { name: "Jordan Lee", email: "jordan@example.com" };

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  history.replaceState(null, "", "/");
});

describe("test collaborators", () => {
  it("uses the local instance's credential only for that instance and tab", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ token: "guest" }));
    vi.stubGlobal("fetch", fetch);
    await joinAsDevCollaborator(shell, profile);
    expect(fetch).toHaveBeenCalledWith(shell + "/api/dev/collaborators", {
      method: "POST",
      credentials: "omit",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(profile),
    });
    vi.resetModules();
    const restored = await import("./devCollaborator");
    expect(restored.devCollaboratorToken(shell)).toBe("guest");
    expect(
      restored.devCollaboratorToken("http://localhost:5174"),
    ).toBeUndefined();
    sessionStorage.clear();
    expect(restored.devCollaboratorToken(shell)).toBeUndefined();
  });

  it("only requests a guest in a development build with a local server", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(
      joinAsDevCollaborator("https://remote.example", profile),
    ).rejects.toThrow("local Tangent");
    vi.stubEnv("DEV", false);
    await expect(joinAsDevCollaborator(shell, profile)).rejects.toThrow(
      "local Tangent",
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps the current identity when creating a new guest fails", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ token: "original" }))
      .mockResolvedValueOnce(new Response(null, { status: 400 }));
    vi.stubGlobal("fetch", fetch);
    await joinAsDevCollaborator(shell, profile);
    await expect(
      joinAsDevCollaborator(shell, { ...profile, email: "" }),
    ).rejects.toThrow("valid email");
    expect(devCollaboratorToken(shell)).toBe("original");
  });

  it("opens the chosen chat in a new tab without copying the opener's storage", () => {
    history.replaceState(
      null,
      "",
      "/tangent/project?session=old&message=old-message&agent=old-agent&open=files#panel",
    );
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    openDevCollaboratorTab("selected");
    expect(open).toHaveBeenCalledWith(
      location.origin +
        "/tangent/project?session=selected&open=files&devUser=true#panel",
      "_blank",
      "noopener",
    );
  });
});
