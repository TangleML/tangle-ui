import { isRecord } from "@/utils/typeGuards";

const AGENTIC_WORKFLOWS_KEY = "agenticWorkflows";
const STUDIO_RUNTIME_PATH = "/embed/v1/studio-elements.js";

export interface StudioEmbedConfig {
  studioBaseUrl: string;
  runtimeUrl: string;
  apiBase: string;
}

function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

export function resolveStudioEmbedConfig(
  metadata: Record<string, unknown> | null | undefined,
): StudioEmbedConfig | null {
  if (!isRecord(metadata)) return null;

  const agenticWorkflows = metadata[AGENTIC_WORKFLOWS_KEY];
  if (!isRecord(agenticWorkflows)) return null;

  const { studioBaseUrl } = agenticWorkflows;
  if (typeof studioBaseUrl !== "string") return null;

  const base = normalizeBaseUrl(studioBaseUrl);
  if (base.length === 0) return null;

  return {
    studioBaseUrl: base,
    runtimeUrl: `${base}${STUDIO_RUNTIME_PATH}`,
    apiBase: base,
  };
}
