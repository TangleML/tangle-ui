import type {
  AiModelApi,
  AiModelCapabilities,
  AiModelOption,
  AiReasoningEffort,
} from "@/types/aiProvider";
import { isRecord, isStringRecord } from "@/utils/typeGuards";

interface AiModelOptionsConfig {
  models?: AiModelOption[];
  catalogUrl?: string;
  defaultModel?: string;
  replacements?: Record<string, string>;
}

export const AI_CONFIG = {
  embeddingModel: "text-embedding-3-small",
  defaultReasoningEffort: "high" as const satisfies AiReasoningEffort,
  reasoningTokenAllowance: 8192,
  reasoningModelPattern: /^(openai:)?(gpt-[56]|o\d)/i,
  providers: {
    openai: {
      apiName: "Responses API",
      apiBaseExample: "https://api.openai.com/v1",
    },
    anthropic: {
      apiName: "Anthropic Messages API",
      apiBaseExample: "https://api.anthropic.com/v1",
      nativeApiBasePattern:
        /^https:\/\/api\.anthropic\.com(?::443)?\/v1(?:\/|$)/i,
      modelPattern: /(^|[/:])claude[-_]/i,
      defaultMaxOutputTokens: 16384,
    },
  },
  reasoningLevels: [
    { value: "none", label: "None" },
    { value: "low", label: "Low" },
    { value: "medium", label: "Medium" },
    { value: "high", label: "High" },
    { value: "xhigh", label: "Extra high" },
    { value: "max", label: "Max" },
  ] satisfies { value: AiReasoningEffort; label: string }[],
  models: [
    {
      id: "gpt-6-astra",
      label: "GPT-6 Astra",
      description: "Most capable model for complex reasoning and coding",
      reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
    },
    {
      id: "gpt-6.1-sol",
      label: "GPT-6.1 Sol",
      description: "Balanced model for coding and agentic workflows",
      reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
    },
    {
      id: "gpt-6.1-terra",
      label: "GPT-6.1 Terra",
      description: "Fast model for visual reasoning, computer use, and writing",
      reasoningEfforts: ["none", "low", "medium", "high", "xhigh", "max"],
    },
    {
      id: "gpt-6-luna",
      label: "GPT-6 Luna",
      description: "Fast, efficient model for focused tasks",
      reasoningEfforts: ["none", "low", "medium", "high", "xhigh", "max"],
    },
    {
      id: "claude-fable-5-1",
      label: "Claude Fable 5.1",
      description: "For demanding reasoning and long-running agents",
      reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
    },
    {
      id: "claude-opus-5-5",
      label: "Claude Opus 5.5",
      description: "For complex coding and agentic workflows",
      reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
    },
    {
      id: "claude-sonnet-5-5",
      label: "Claude Sonnet 5.5",
      description: "Balanced speed and intelligence",
      reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
    },
    {
      id: "claude-haiku-5-5",
      label: "Claude Haiku 5.5",
      description: "Fast model for focused tasks",
      reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
    },
  ] satisfies AiModelOption[],
};

export function isAiReasoningEffort(
  value: unknown,
): value is AiReasoningEffort {
  return AI_CONFIG.reasoningLevels.some((level) => level.value === value);
}

const AI_MODEL_APIS: readonly AiModelApi[] = [
  "openai-responses",
  "anthropic-messages",
];

export function isAiModelApi(value: unknown): value is AiModelApi {
  return AI_MODEL_APIS.some((api) => api === value);
}

export function isThinkingLevelMap(
  value: unknown,
): value is Record<string, AiReasoningEffort | null> {
  return (
    isRecord(value) &&
    Object.values(value).every(
      (effort) => effort === null || isAiReasoningEffort(effort),
    )
  );
}

declare global {
  interface Window {
    __TANGLE_AI_MODELS__?: AiModelOptionsConfig;
  }
}

function readModelOption(value: unknown): AiModelOption | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;

  const id = value.id.trim();
  if (!id) return null;

  return {
    id,
    ...(typeof value.tangentModelId === "string"
      ? { tangentModelId: value.tangentModelId }
      : {}),
    ...(isAiModelApi(value.api) ? { api: value.api } : {}),
    ...(isThinkingLevelMap(value.thinkingLevelMap)
      ? { thinkingLevelMap: value.thinkingLevelMap }
      : {}),
    ...(typeof value.label === "string" && value.label.trim()
      ? { label: value.label.trim() }
      : {}),
    ...(typeof value.description === "string" && value.description.trim()
      ? { description: value.description.trim() }
      : {}),
    ...(Array.isArray(value.reasoningEfforts)
      ? { reasoningEfforts: value.reasoningEfforts.filter(isAiReasoningEffort) }
      : {}),
  };
}

function readInjectedModelOptions(): AiModelOptionsConfig | null {
  if (typeof window === "undefined") return null;
  const config = window.__TANGLE_AI_MODELS__;
  if (!isRecord(config)) return null;

  return {
    ...(typeof config.defaultModel === "string"
      ? { defaultModel: config.defaultModel }
      : {}),
    ...(isStringRecord(config.replacements)
      ? { replacements: config.replacements }
      : {}),
    ...(Array.isArray(config.models)
      ? { models: config.models.map(readModelOption).filter((v) => v !== null) }
      : {}),
  };
}

export function getAiModelOptions(): AiModelOption[] {
  const injected = readInjectedModelOptions();
  return injected?.models && injected.models.length > 0
    ? injected.models
    : AI_CONFIG.models;
}

export function getAiModelReplacement(modelId: string): string | undefined {
  return readInjectedModelOptions()?.replacements?.[modelId];
}

export function getDefaultAiModelId(): string {
  const options = getAiModelOptions();
  const preferred = readInjectedModelOptions()?.defaultModel;
  return options.find((m) => m.id === preferred)?.id ?? options[0].id;
}

export function supportsAiEmbeddings(apiBase: string): boolean {
  const base = apiBase.trim();
  return (
    base.length > 0 &&
    !AI_CONFIG.providers.anthropic.nativeApiBasePattern.test(base)
  );
}

export function getAiProviderConfig(modelId: string) {
  const protocol = getAiModelOptions().find((m) => m.id === modelId)?.api;
  return (
    protocol
      ? protocol === "anthropic-messages"
      : AI_CONFIG.providers.anthropic.modelPattern.test(modelId)
  )
    ? AI_CONFIG.providers.anthropic
    : AI_CONFIG.providers.openai;
}

export function getAiRequestProviderConfig(
  modelId: string,
  apiBase: string,
  credentials?: RequestCredentials,
) {
  const provider = getAiProviderConfig(modelId);
  return provider === AI_CONFIG.providers.anthropic &&
    credentials !== "include" &&
    !AI_CONFIG.providers.anthropic.nativeApiBasePattern.test(apiBase)
    ? AI_CONFIG.providers.openai
    : provider;
}

export function getAiModelLabel(modelId: string): string {
  const trimmed = modelId.trim() || getDefaultAiModelId();
  return (
    getAiModelOptions().find((option) => option.id === trimmed)?.label ??
    trimmed
  );
}

export function resolveAiModelId(
  modelId: string,
  models: readonly AiModelOption[] = getAiModelOptions(),
): string {
  const id = modelId.trim();
  if (!id) return id;
  return models.find((option) => option.tangentModelId === id)?.id ?? id;
}

export function getAiModelReasoningLevels(
  modelId: string,
  models: readonly AiModelCapabilities[] = getAiModelOptions(),
  supportedReasoningEfforts?: readonly AiReasoningEffort[],
) {
  const id = modelId.trim();
  if (!id) return [];
  const model = models.find((option) => option.id === id);
  return AI_CONFIG.reasoningLevels.filter(
    (level) =>
      model?.reasoningEfforts?.includes(level.value) &&
      (!supportedReasoningEfforts ||
        supportedReasoningEfforts.includes(level.value)),
  );
}

export function getEffectiveReasoningEffort(
  modelId: string,
  preference: AiReasoningEffort = AI_CONFIG.defaultReasoningEffort,
  models?: readonly AiModelCapabilities[],
  supportedReasoningEfforts?: readonly AiReasoningEffort[],
): AiReasoningEffort | undefined {
  const levels = getAiModelReasoningLevels(
    modelId,
    models,
    supportedReasoningEfforts,
  );
  const preferredIndex = AI_CONFIG.reasoningLevels.findIndex(
    (level) => level.value === preference,
  );
  const distance = (effort: AiReasoningEffort) =>
    Math.abs(
      AI_CONFIG.reasoningLevels.findIndex((level) => level.value === effort) -
        preferredIndex,
    );
  return levels.sort(
    (left, right) => distance(left.value) - distance(right.value),
  )[0]?.value;
}

export function getAiReasoningLabel(effort: AiReasoningEffort): string {
  return (
    AI_CONFIG.reasoningLevels.find((level) => level.value === effort)?.label ??
    effort
  );
}

export function isAiReasoningModel(modelId: string): boolean {
  return AI_CONFIG.reasoningModelPattern.test(modelId);
}

export function getAiMaxOutputTokens(
  modelId: string,
  reasoningEffort: AiReasoningEffort | undefined,
  outputTokenBudget: number,
): number {
  const model = modelId.trim();
  if (reasoningEffort === "none") return outputTokenBudget;
  if (!model || reasoningEffort || isAiReasoningModel(model)) {
    // Thinking tokens count against the output limit.
    return outputTokenBudget + AI_CONFIG.reasoningTokenAllowance;
  }
  return outputTokenBudget;
}
