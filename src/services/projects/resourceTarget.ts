export type WorkareaViewKindName =
  | "artifact"
  | "document"
  | "pipeline"
  | "run"
  | "agentic-workflow"
  | "studio-run"
  | "studio-run-list"
  | "studio-reactor"
  | "studio-reactor-list";

type IdentityKey = "id" | "name" | "remote" | "draft";

export type WorkareaIdentity = `${IdentityKey}/${string}`;

/**
 * Two-way convertible with its `type://identity` string form. The union is
 * spelled out per kind so that `run://name/…` and its like are rejected at
 * compile time, not only by `parseWorkareaTarget`.
 *
 * It lives beside the projects service rather than with the Tangent workarea
 * that dispatches on it, because resource rows record these strings and the
 * project page has to read them too.
 */
export type WorkareaTarget =
  | ArtifactTarget
  | DocumentTarget
  | PipelineTarget
  | RunTarget
  | AgenticWorkflowTarget
  | StudioRunTarget
  | StudioRunListTarget
  | StudioReactorTarget
  | StudioReactorListTarget;

export interface ArtifactTarget {
  type: "artifact";
  identity: `id/${string}`;
}

/** A document is the resource row, so nothing inside it exists to address. */
export interface DocumentTarget {
  type: "document";
  identity: `id/${string}`;
}

export interface PipelineTarget {
  type: "pipeline";
  identity: WorkareaIdentity;
}

export interface RunTarget {
  type: "run";
  identity: `id/${string}`;
}

/**
 * Tangle Studio agentic-workflow surfaces, deliberately a family apart from the
 * native `pipeline` / `run` kinds above: an agentic workflow and its run are
 * Studio's own, not Tangle executions, so they never share helpers or
 * identities.
 */
interface AgenticWorkflowTarget {
  type: "agentic-workflow";
  identity: `id/${string}`;
}

interface StudioRunTarget {
  type: "studio-run";
  identity: `id/${string}`;
}

interface StudioRunListTarget {
  type: "studio-run-list";
  identity: `id/${string}`;
}

interface StudioReactorTarget {
  type: "studio-reactor";
  identity: `id/${string}`;
}

interface StudioReactorListTarget {
  type: "studio-reactor-list";
  identity: `id/${string}`;
}

export type WorkareaTargetString =
  `${WorkareaViewKindName}://${WorkareaIdentity}`;

const WORKAREA_VIEW_KIND_NAMES: readonly WorkareaViewKindName[] = [
  "artifact",
  "document",
  "pipeline",
  "run",
  "agentic-workflow",
  "studio-run",
  "studio-run-list",
  "studio-reactor",
  "studio-reactor-list",
];

const IDENTITY_KEYS_BY_TYPE: Record<
  WorkareaViewKindName,
  readonly IdentityKey[]
> = {
  artifact: ["id"],
  document: ["id"],
  pipeline: ["id", "name", "remote", "draft"],
  run: ["id"],
  "agentic-workflow": ["id"],
  "studio-run": ["id"],
  "studio-run-list": ["id"],
  "studio-reactor": ["id"],
  "studio-reactor-list": ["id"],
};

const TARGET_SEPARATOR = "://";

const RUN_OR_EXECUTION_ID = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * Run and execution ids reach this app from agents and from links in chats,
 * and go on into request paths and saved records, so anything that isn't
 * shaped like an id the backend issues is turned away first.
 */
export function isRunOrExecutionId(value: string): boolean {
  return RUN_OR_EXECUTION_ID.test(value);
}

export interface ParsedIdentity {
  key: IdentityKey;
  value: string;
}

export function idIdentity(value: string): `id/${string}` {
  return `id/${value}`;
}

export function nameIdentity(value: string): `name/${string}` {
  return `name/${value}`;
}

export function runTarget(runId: string): RunTarget {
  return { type: "run", identity: idIdentity(runId) };
}

export function remotePipelineIdentity(value: string): `remote/${string}` {
  return `remote/${value}`;
}

export function draftPipelineIdentity(value: string): `draft/${string}` {
  return `draft/${value}`;
}

export function formatWorkareaTarget(
  target: WorkareaTarget,
): WorkareaTargetString {
  return `${target.type}${TARGET_SEPARATOR}${target.identity}`;
}

function isWorkareaViewKindName(value: string): value is WorkareaViewKindName {
  return WORKAREA_VIEW_KIND_NAMES.some((name) => name === value);
}

function isIdentityKey(value: string): value is IdentityKey {
  return (
    value === "id" ||
    value === "name" ||
    value === "remote" ||
    value === "draft"
  );
}

function isWorkareaIdentity(value: string): value is WorkareaIdentity {
  return /^(id|name|remote|draft)\/./.test(value);
}

function splitIdentity(identity: string): ParsedIdentity {
  const slashIndex = identity.indexOf("/");
  const key = identity.slice(0, slashIndex);
  if (slashIndex === -1 || !isIdentityKey(key)) {
    throw new Error(`Malformed workarea target identity: ${identity}`);
  }
  return { key, value: identity.slice(slashIndex + 1) };
}

export function parseIdentity(identity: WorkareaIdentity): ParsedIdentity {
  return splitIdentity(identity);
}

function buildTarget(
  type: WorkareaViewKindName,
  key: IdentityKey,
  value: string,
): WorkareaTarget {
  if (type === "pipeline" && key === "name") {
    return { type, identity: nameIdentity(value) };
  }
  if (type === "pipeline" && key === "remote")
    return { type, identity: remotePipelineIdentity(value) };
  if (type === "pipeline" && key === "draft")
    return { type, identity: draftPipelineIdentity(value) };
  return { type, identity: idIdentity(value) };
}

export function parseWorkareaTarget(raw: string): WorkareaTarget {
  const separatorIndex = raw.indexOf(TARGET_SEPARATOR);
  if (separatorIndex === -1) {
    throw new Error(`Malformed workarea target: ${raw}`);
  }
  const type = raw.slice(0, separatorIndex);
  const identity = raw.slice(separatorIndex + TARGET_SEPARATOR.length);
  if (!isWorkareaViewKindName(type)) {
    throw new Error(`Unsupported workarea target type: ${type}`);
  }
  const { key, value } = splitIdentity(identity);
  if (!IDENTITY_KEYS_BY_TYPE[type].includes(key)) {
    throw new Error(`Unsupported ${type} target identity: ${identity}`);
  }
  if (type === "run" && !isRunOrExecutionId(value)) {
    throw new Error(`Malformed run id: ${value}`);
  }
  return buildTarget(type, key, value);
}

/**
 * Checks the identity key against the kind, not just the shape, so that this
 * passing guarantees `parseWorkareaTarget` will succeed. A shape-only guard let
 * `run://name/x` through and then threw on parse.
 */
export function isWorkareaTargetString(
  raw: string,
): raw is WorkareaTargetString {
  const separatorIndex = raw.indexOf(TARGET_SEPARATOR);
  if (separatorIndex === -1) return false;

  const type = raw.slice(0, separatorIndex);
  const identity = raw.slice(separatorIndex + TARGET_SEPARATOR.length);
  if (!isWorkareaViewKindName(type) || !isWorkareaIdentity(identity)) {
    return false;
  }

  const slashIndex = identity.indexOf("/");
  const key = identity.slice(0, slashIndex);
  if (!isIdentityKey(key) || !IDENTITY_KEYS_BY_TYPE[type].includes(key)) {
    return false;
  }
  return type !== "run" || isRunOrExecutionId(identity.slice(slashIndex + 1));
}

export function sameTarget(a: WorkareaTarget, b: WorkareaTarget): boolean {
  return a.type === b.type && a.identity === b.identity;
}
