import { BlockStack } from "@/components/ui/layout";
import { Text } from "@/components/ui/typography";
import { useStudioEmbed } from "@/routes/v2/pages/Tangent/components/StudioEmbedProvider";
import { useTangentProject } from "@/routes/v2/pages/Tangent/context/TangentProjectContext";
import { idIdentity, parseIdentity } from "@/services/projects/resourceTarget";
import {
  StudioEditor,
  StudioReactorEditor,
  StudioReactorList,
  StudioRunList,
  StudioRunView,
} from "@/vendor/studio-embed-react";

import { registerWorkareaKind } from "./registry";
import type { WorkareaTab } from "./types";

const STUDIO_SURFACE_CLASS = "block min-h-0 h-full w-full";
const NEW_REACTOR = "new";

function StudioNotice() {
  return (
    <BlockStack
      gap="1"
      align="center"
      className="min-h-0 flex-1 justify-center p-6 text-center"
    >
      <Text size="sm" tone="subdued">
        Agentic workflows aren&apos;t available for this workspace.
      </Text>
    </BlockStack>
  );
}

function AgenticWorkflowView({ tab }: { tab: WorkareaTab }) {
  const { ready } = useStudioEmbed();
  const store = useTangentProject();
  if (!ready) return <StudioNotice />;
  return (
    <StudioEditor
      pipelineId={parseIdentity(tab.target.identity).value}
      className={STUDIO_SURFACE_CLASS}
      onRunSubmitted={({ runId }) =>
        void store.openWorkareaTarget({
          type: "studio-run",
          identity: idIdentity(runId),
        })
      }
    />
  );
}

function StudioRunViewTab({ tab }: { tab: WorkareaTab }) {
  const { ready } = useStudioEmbed();
  if (!ready) return <StudioNotice />;
  return (
    <StudioRunView
      runId={parseIdentity(tab.target.identity).value}
      className={STUDIO_SURFACE_CLASS}
    />
  );
}

function StudioRunListView() {
  const { ready } = useStudioEmbed();
  const store = useTangentProject();
  if (!ready) return <StudioNotice />;
  return (
    <StudioRunList
      className={STUDIO_SURFACE_CLASS}
      onOpenRun={({ runId }) =>
        void store.openWorkareaTarget({
          type: "studio-run",
          identity: idIdentity(runId),
        })
      }
    />
  );
}

function StudioReactorView({ tab }: { tab: WorkareaTab }) {
  const { ready } = useStudioEmbed();
  if (!ready) return <StudioNotice />;
  const reactorId = parseIdentity(tab.target.identity).value;
  return (
    <StudioReactorEditor
      reactorId={reactorId}
      mode={reactorId === NEW_REACTOR ? "edit" : "view"}
      className={STUDIO_SURFACE_CLASS}
    />
  );
}

function StudioReactorListView() {
  const { ready } = useStudioEmbed();
  const store = useTangentProject();
  if (!ready) return <StudioNotice />;
  return (
    <StudioReactorList
      className={STUDIO_SURFACE_CLASS}
      onOpenReactor={({ reactorId }) =>
        void store.openWorkareaTarget({
          type: "studio-reactor",
          identity: idIdentity(reactorId),
        })
      }
      onNewReactor={() =>
        void store.openWorkareaTarget({
          type: "studio-reactor",
          identity: idIdentity(NEW_REACTOR),
        })
      }
    />
  );
}

registerWorkareaKind({
  type: "agentic-workflow",
  icon: "Workflow",
  keepMounted: true,
  resolveTitle: (target) => `Workflow ${parseIdentity(target.identity).value}`,
  render: (tab) => <AgenticWorkflowView tab={tab} />,
});

registerWorkareaKind({
  type: "studio-run",
  icon: "Play",
  keepMounted: true,
  resolveTitle: (target) => `Run ${parseIdentity(target.identity).value}`,
  render: (tab) => <StudioRunViewTab tab={tab} />,
});

registerWorkareaKind({
  type: "studio-run-list",
  icon: "ListChecks",
  keepMounted: true,
  resolveTitle: () => "Agentic runs",
  render: () => <StudioRunListView />,
});

registerWorkareaKind({
  type: "studio-reactor",
  icon: "Zap",
  keepMounted: true,
  resolveTitle: (target) => {
    const reactorId = parseIdentity(target.identity).value;
    return reactorId === NEW_REACTOR ? "New reactor" : `Reactor ${reactorId}`;
  },
  render: (tab) => <StudioReactorView tab={tab} />,
});

registerWorkareaKind({
  type: "studio-reactor-list",
  icon: "Boxes",
  keepMounted: true,
  resolveTitle: () => "Reactors",
  render: () => <StudioReactorListView />,
});
