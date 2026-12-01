import { TANGENT_SESSION_SEARCH_PARAM } from "@/routes/tangentSearch";
import { isRecord } from "@/utils/typeGuards";

import { tangentUrl } from "./tangentApi";

function isLoopbackUrl(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return (
      ["http:", "https:"].includes(protocol) &&
      ["localhost", "127.0.0.1", "[::1]"].includes(hostname)
    );
  } catch {
    return false;
  }
}

export function canUseDevCollaborator(baseUrl: string | null): boolean {
  return (
    import.meta.env.DEV &&
    !!baseUrl &&
    isLoopbackUrl(window.location.href) &&
    isLoopbackUrl(baseUrl)
  );
}

function storageKey(baseUrl: string) {
  return `tangle.testCollaborator:${baseUrl}`;
}

export function devCollaboratorToken(baseUrl: string | null) {
  if (!baseUrl || !canUseDevCollaborator(baseUrl)) return undefined;
  try {
    return sessionStorage.getItem(storageKey(baseUrl)) ?? undefined;
  } catch {
    return undefined;
  }
}

export async function joinAsDevCollaborator(
  baseUrl: string,
  profile: { name: string; email: string },
) {
  if (!canUseDevCollaborator(baseUrl)) {
    throw new Error(
      "Choose a local Tangent instance to use a test collaborator.",
    );
  }
  const response = await fetch(tangentUrl(baseUrl, "/api/dev/collaborators"), {
    method: "POST",
    credentials: "omit",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  if (!response.ok) {
    throw new Error(
      response.status === 400
        ? "Enter a name and a valid email address."
        : "This local Tangent server could not create the test collaborator.",
    );
  }
  const data: unknown = await response.json();
  if (!isRecord(data) || typeof data.token !== "string" || !data.token) {
    throw new Error("Tangent did not return a test collaborator.");
  }
  sessionStorage.setItem(storageKey(baseUrl), data.token);
}

export function openDevCollaboratorTab(sessionId: string) {
  const url = new URL(window.location.href);
  if (url.searchParams.get(TANGENT_SESSION_SEARCH_PARAM) !== sessionId) {
    url.searchParams.delete("message");
    url.searchParams.delete("agent");
  }
  url.searchParams.set(TANGENT_SESSION_SEARCH_PARAM, sessionId);
  url.searchParams.set("devUser", "true");
  window.open(url.href, "_blank", "noopener");
}
