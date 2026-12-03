import {
  type ClassAttributes,
  type CSSProperties,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
} from "react";

export const STUDIO_EMBED_PROTOCOL_VERSION = 1;

export type StudioAuthTokenProvider = () =>
  string | undefined | Promise<string | undefined>;

export interface StudioApiConfig {
  apiBase?: string;
  getToken?: StudioAuthTokenProvider;
}

export type StudioColorScheme = "light" | "dark" | "system";

export interface StudioEmbedTheme {
  colorScheme?: StudioColorScheme;
  tokens?: Record<string, string>;
}

export interface CodeViewRequest {
  code: string;
  language?: string;
  filename?: string;
}

export type CodeViewHandler = (request: CodeViewRequest) => void;

export type ReactorWorkspaceMode = "view" | "edit";

export interface OpenRunDetail {
  runId: string;
}

export interface OpenReactorDetail {
  reactorId: string;
}

export interface RunSubmittedDetail {
  runId: string;
}

export type NewReactorDetail = Record<string, never>;

export interface StudioEmbedRuntimeInfo {
  protocolVersion: number;
}

declare global {
  interface Window {
    __TANGLE_STUDIO_EMBED__?: StudioEmbedRuntimeInfo;
  }
}

export interface StudioHostProps {
  className?: string;
  style?: CSSProperties;
  id?: string;
}

interface StudioProviderElement extends HTMLElement {
  config: StudioApiConfig;
  theme: StudioEmbedTheme;
  onViewCode: CodeViewHandler | undefined;
}

function useElementEvent<D>(
  ref: RefObject<HTMLElement | null>,
  type: string,
  handler: ((detail: D) => void) | undefined,
): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || !handler) return;
    const listener = (event: Event) =>
      handler((event as CustomEvent<D>).detail);
    el.addEventListener(type, listener);
    return () => el.removeEventListener(type, listener);
  }, [ref, type, handler]);
}

export interface StudioProviderProps extends StudioHostProps {
  apiBase?: string;
  getToken?: StudioAuthTokenProvider;
  colorScheme?: StudioColorScheme;
  tokens?: Record<string, string>;
  onViewCode?: CodeViewHandler;
  children?: ReactNode;
}

export const StudioProvider = ({
  apiBase,
  getToken,
  colorScheme,
  tokens,
  onViewCode,
  children,
  className,
  style,
  id,
}: StudioProviderProps): ReactElement => {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current as StudioProviderElement | null;
    if (!el) return;
    el.config = { apiBase, getToken };
    el.theme = { colorScheme, tokens };
    el.onViewCode = onViewCode;
  }, [apiBase, getToken, colorScheme, tokens, onViewCode]);
  return (
    <tangle-studio-provider
      ref={ref}
      className={className}
      style={style}
      id={id}
    >
      {children}
    </tangle-studio-provider>
  );
};

export interface StudioEditorProps extends StudioHostProps {
  pipelineId: string;
  onRunSubmitted?: (detail: RunSubmittedDetail) => void;
}

export const StudioEditor = ({
  pipelineId,
  onRunSubmitted,
  className,
  style,
  id,
}: StudioEditorProps): ReactElement => {
  const ref = useRef<HTMLElement>(null);
  useElementEvent<RunSubmittedDetail>(ref, "run-submitted", onRunSubmitted);
  return (
    <tangle-studio-editor
      ref={ref}
      pipeline-id={pipelineId}
      className={className}
      style={style}
      id={id}
    />
  );
};

export interface StudioRunViewProps extends StudioHostProps {
  runId: string;
}

export const StudioRunView = ({
  runId,
  className,
  style,
  id,
}: StudioRunViewProps): ReactElement => (
  <tangle-studio-run-view
    run-id={runId}
    className={className}
    style={style}
    id={id}
  />
);

export interface StudioRunListProps extends StudioHostProps {
  onOpenRun?: (detail: OpenRunDetail) => void;
}

export const StudioRunList = ({
  onOpenRun,
  className,
  style,
  id,
}: StudioRunListProps): ReactElement => {
  const ref = useRef<HTMLElement>(null);
  useElementEvent<OpenRunDetail>(ref, "open-run", onOpenRun);
  return (
    <tangle-studio-run-list
      ref={ref}
      className={className}
      style={style}
      id={id}
    />
  );
};

export interface StudioReactorListProps extends StudioHostProps {
  onOpenReactor?: (detail: OpenReactorDetail) => void;
  onNewReactor?: (detail: NewReactorDetail) => void;
}

export const StudioReactorList = ({
  onOpenReactor,
  onNewReactor,
  className,
  style,
  id,
}: StudioReactorListProps): ReactElement => {
  const ref = useRef<HTMLElement>(null);
  useElementEvent<OpenReactorDetail>(ref, "open-reactor", onOpenReactor);
  useElementEvent<NewReactorDetail>(ref, "new-reactor", onNewReactor);
  return (
    <tangle-studio-reactor-list
      ref={ref}
      className={className}
      style={style}
      id={id}
    />
  );
};

export interface StudioReactorEditorProps extends StudioHostProps {
  reactorId: string;
  mode?: ReactorWorkspaceMode;
}

export const StudioReactorEditor = ({
  reactorId,
  mode,
  className,
  style,
  id,
}: StudioReactorEditorProps): ReactElement => (
  <tangle-studio-reactor-editor
    reactor-id={reactorId}
    mode={mode ?? "view"}
    className={className}
    style={style}
    id={id}
  />
);

const runtimeLoads = new Map<string, Promise<StudioEmbedRuntimeInfo>>();

export function loadEmbedRuntime(url: string): Promise<StudioEmbedRuntimeInfo> {
  const existing = runtimeLoads.get(url);
  if (existing) return existing;

  const load = import(/* @vite-ignore */ /* webpackIgnore: true */ url).then(
    () => {
      const info = window.__TANGLE_STUDIO_EMBED__;
      if (!info) {
        throw new Error(
          `Tangle Studio embed runtime at "${url}" did not register window.__TANGLE_STUDIO_EMBED__.`,
        );
      }
      if (info.protocolVersion !== STUDIO_EMBED_PROTOCOL_VERSION) {
        throw new Error(
          `Tangle Studio embed protocol mismatch: wrapper expects ${STUDIO_EMBED_PROTOCOL_VERSION}, runtime reports ${info.protocolVersion}. Upgrade @tangle/studio-embed-react or the served runtime so both match.`,
        );
      }
      return info;
    },
  );

  runtimeLoads.set(url, load);
  return load;
}

type StudioElementAttributes = ClassAttributes<HTMLElement> &
  HTMLAttributes<HTMLElement> &
  Record<string, unknown>;

declare module "react" {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "tangle-studio-provider": StudioElementAttributes;
      "tangle-studio-editor": StudioElementAttributes;
      "tangle-studio-run-view": StudioElementAttributes;
      "tangle-studio-run-list": StudioElementAttributes;
      "tangle-studio-reactor-list": StudioElementAttributes;
      "tangle-studio-reactor-editor": StudioElementAttributes;
    }
  }
}
