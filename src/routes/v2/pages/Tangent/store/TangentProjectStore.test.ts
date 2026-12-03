import type { EmbedAgent, EmbedAsset } from "@tangent/embed-react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";

import type { ToolBridgeApi } from "@/agent/toolBridgeApi";
import { ComponentSpec, Input, Output, Task } from "@/models/componentSpec";
import { TANGENT_BUNDLE_ID } from "@/routes/v2/pages/Tangent/constants";
import { sessionMemorySeed } from "@/routes/v2/pages/Tangent/services/sessionMemory";
import { rootConfigSeed } from "@/routes/v2/pages/Tangent/services/sessionRunConfig";
import type {
  OpenTabs,
  WorkareaTarget,
} from "@/routes/v2/pages/Tangent/workarea/types";
import type { SharedUIStore } from "@/routes/v2/shared/store/SharedStoreContext";
import { idIdentity } from "@/services/projects/resourceTarget";

import {
  CHAT_TAB_VALUE,
  TangentProjectStore,
  type TangentSessionIo,
} from "./TangentProjectStore";

const SESSION_A = "session-a";
const SESSION_B = "session-b";

const prime: EmbedAgent = {
  id: "prime",
  name: "Prime",
  kind: "prime",
  status: "active",
  conversationId: "conv-prime",
};

const researcher: EmbedAgent = {
  id: "agent-1",
  name: "Researcher",
  kind: "subagent",
  status: "active",
  conversationId: "conv-1",
};

const builder: EmbedAgent = {
  id: "agent-2",
  name: "Builder",
  kind: "subagent",
  status: "active",
  conversationId: "conv-2",
};

function asset(id: string): EmbedAsset {
  return { id, url: `https://x/${id}`, title: id, kind: "file" } as EmbedAsset;
}

function pipeline(id: string): WorkareaTarget {
  return { type: "pipeline", identity: idIdentity(id) };
}

function run(id: string): WorkareaTarget {
  return { type: "run", identity: idIdentity(id) };
}

const TANGENT = "https://tangent.example/base";
const CHAT_FILE = `${TANGENT}/api/sessions/chat-a/files/artifacts/a.html`;

function artifact(url: string): WorkareaTarget {
  return { type: "artifact", identity: idIdentity(url) };
}

function makeBridge(id: string): ToolBridgeApi {
  return { __id: id } as unknown as ToolBridgeApi;
}

function activeStore(sessionId = SESSION_A): TangentProjectStore {
  const store = new TangentProjectStore("project-1");
  store.setTangentBaseUrl(TANGENT);
  store.setDefaultSessionId(sessionId);
  return store;
}

describe("TangentProjectStore chat tabs", () => {
  it("starts on the Chat tab with Prime selected and no agent tabs", () => {
    const store = activeStore();

    expect(store.chatTabs).toEqual([]);
    expect(store.chatActiveTab).toBe(CHAT_TAB_VALUE);
  });

  it("focuses Chat and does not add a tab when Prime is opened", () => {
    const store = activeStore();

    store.openAgent(researcher);
    store.openAgent(prime);

    expect(store.chatTabs).toEqual([
      { id: researcher.id, title: researcher.name },
    ]);
    expect(store.chatActiveTab).toBe(CHAT_TAB_VALUE);
  });

  it("adds a tab and focuses it when a sub-agent is opened", () => {
    const store = activeStore();

    store.openAgent(researcher);

    expect(store.chatTabs).toEqual([
      { id: researcher.id, title: researcher.name },
    ]);
    expect(store.chatActiveTab).toBe(researcher.id);
  });

  it("focuses an existing tab without duplicating it", () => {
    const store = activeStore();

    store.openAgent(researcher);
    store.openAgent(builder);
    store.openAgent(researcher);

    expect(store.chatTabs).toEqual([
      { id: researcher.id, title: researcher.name },
      { id: builder.id, title: builder.name },
    ]);
    expect(store.chatActiveTab).toBe(researcher.id);
  });

  it("falls back to Chat when the active tab is closed", () => {
    const store = activeStore();

    store.openAgent(researcher);
    store.closeChatTab(researcher.id);

    expect(store.chatTabs).toEqual([]);
    expect(store.chatActiveTab).toBe(CHAT_TAB_VALUE);
  });

  it("leaves the active tab unchanged when an inactive tab is closed", () => {
    const store = activeStore();

    store.openAgent(researcher);
    store.openAgent(builder);
    store.closeChatTab(researcher.id);

    expect(store.chatTabs).toEqual([{ id: builder.id, title: builder.name }]);
    expect(store.chatActiveTab).toBe(builder.id);
  });

  it("records the selected asset id", () => {
    const store = activeStore();

    store.selectAsset(asset("a1"));

    expect(store.selectedAssetId).toBe("a1");
  });

  it("keeps each session's chat independent and restores it on switch", () => {
    const store = activeStore(SESSION_A);

    store.openAgent(researcher);
    expect(store.chatTabs).toEqual([
      { id: researcher.id, title: researcher.name },
    ]);

    store.selectSession(SESSION_B);
    expect(store.chatTabs).toEqual([]);
    expect(store.chatActiveTab).toBe(CHAT_TAB_VALUE);

    store.openAgent(builder);
    expect(store.chatTabs).toEqual([{ id: builder.id, title: builder.name }]);

    store.selectSession(SESSION_A);
    expect(store.chatTabs).toEqual([
      { id: researcher.id, title: researcher.name },
    ]);
    expect(store.chatActiveTab).toBe(researcher.id);
  });

  it("no-ops when there is no active session", () => {
    const store = new TangentProjectStore("project-1");

    store.openAgent(researcher);

    expect(store.chatTabs).toEqual([]);
    expect(store.chatActiveTab).toBe(CHAT_TAB_VALUE);
  });
});

describe("TangentProjectStore workarea tabs", () => {
  it("opens a tab while no session is active", () => {
    const store = new TangentProjectStore("project-1");

    const tab = store.openResolvedView({ title: "P1", target: pipeline("p1") });

    expect(store.workareaTabs).toEqual([tab]);
    expect(store.activeWorkareaTabId).toBe(tab.id);
  });

  it("starts with the tabs it is given, having shown only the one in front", () => {
    const tabs = [
      { id: "t1", title: "P1", target: pipeline("p1") },
      { id: "t2", title: "R1", target: run("r1") },
    ];
    const store = new TangentProjectStore("project-1", {
      tabs,
      activeId: "t2",
    });

    expect(store.workareaTabs).toEqual(tabs);
    expect(store.activeWorkareaTabId).toBe("t2");
    expect(store.hasShownTab("t2")).toBe(true);
    expect(store.hasShownTab("t1")).toBe(false);

    store.selectWorkareaTab("t1");

    expect(store.hasShownTab("t1")).toBe(true);
    expect(store.hasShownTab("t2")).toBe(true);
  });

  it("focuses an existing target instead of opening a duplicate", () => {
    const store = activeStore();

    const first = store.openResolvedView({
      title: "P1",
      target: pipeline("p1"),
    });
    store.openResolvedView({ title: "P2", target: pipeline("p2") });
    const again = store.openResolvedView({
      title: "P1",
      target: pipeline("p1"),
    });

    expect(again.id).toBe(first.id);
    expect(store.workareaTabs).toHaveLength(2);
    expect(store.activeWorkareaTabId).toBe(first.id);
  });

  it("replaces a pipeline target without moving its tab or changing focus", () => {
    const store = activeStore();
    const local = pipeline("local-1");
    const remote: WorkareaTarget = {
      type: "pipeline",
      identity: "remote/remote-1",
    };
    const tab = store.openResolvedView({ title: "Example", target: local });
    const other = store.openResolvedView({
      title: "Other",
      target: pipeline("other"),
    });

    store.replaceWorkareaTarget(local, remote);

    expect(store.workareaTabs).toEqual([{ ...tab, target: remote }, other]);
    expect(store.activeWorkareaTabId).toBe(other.id);
    expect(
      store.openResolvedView({ title: "Example", target: remote }).id,
    ).toBe(tab.id);
  });

  it("selects the last remaining tab when the active tab is closed", () => {
    const store = activeStore();

    const p1 = store.openResolvedView({ title: "P1", target: pipeline("p1") });
    const p2 = store.openResolvedView({ title: "P2", target: pipeline("p2") });

    store.closeWorkareaTab(p2.id);

    expect(store.workareaTabs.map((tab) => tab.id)).toEqual([p1.id]);
    expect(store.activeWorkareaTabId).toBe(p1.id);
  });

  it("leaves the active tab unchanged when an inactive tab is closed", () => {
    const store = activeStore();

    const p1 = store.openResolvedView({ title: "P1", target: pipeline("p1") });
    const p2 = store.openResolvedView({ title: "P2", target: pipeline("p2") });

    store.closeWorkareaTab(p1.id);

    expect(store.workareaTabs.map((tab) => tab.id)).toEqual([p2.id]);
    expect(store.activeWorkareaTabId).toBe(p2.id);
  });

  it("keeps the project's tabs open as its chats change", () => {
    const store = activeStore(SESSION_A);
    const a = store.openResolvedView({ title: "P1", target: pipeline("p1") });

    store.selectSession(SESSION_B);
    expect(store.workareaTabs.map((tab) => tab.id)).toEqual([a.id]);
    expect(store.activeWorkareaTabId).toBe(a.id);

    const b = store.openResolvedView({ title: "P2", target: pipeline("p2") });
    store.selectSession(SESSION_A);

    expect(store.workareaTabs.map((tab) => tab.id)).toEqual([a.id, b.id]);
    expect(store.activeWorkareaTabId).toBe(b.id);
  });

  it("drops a session's chat on dropSession, and keeps the project's tabs", () => {
    const store = activeStore(SESSION_A);
    const tab = store.openResolvedView({ title: "P1", target: pipeline("p1") });
    store.openAgent(researcher);

    store.dropSession(SESSION_A);

    expect(store.workareaTabs).toEqual([tab]);
    expect(store.chatTabs).toEqual([]);
  });
});

describe("TangentProjectStore.getActiveTabBridge", () => {
  it("returns the active pipeline tab's bridge", () => {
    const store = activeStore();
    const p1 = store.openResolvedView({ title: "P1", target: pipeline("p1") });
    const bridge = makeBridge("p1");
    store.registerTabBridge(p1.id, "pipeline", bridge);

    expect(store.getActiveTabBridge()).toBe(bridge);
  });

  it("falls back to the last editor tab when an artifact is focused", () => {
    const store = activeStore();
    const p1 = store.openResolvedView({ title: "P1", target: pipeline("p1") });
    const bridge = makeBridge("p1");
    store.registerTabBridge(p1.id, "pipeline", bridge);
    store.openResolvedView({ title: "A", target: artifact(CHAT_FILE) });

    expect(store.activeWorkareaTabId).not.toBe(p1.id);
    expect(store.getActiveTabBridge()).toBe(bridge);
  });

  it("returns undefined while a run tab is focused", () => {
    const store = activeStore();
    const p1 = store.openResolvedView({ title: "P1", target: pipeline("p1") });
    store.registerTabBridge(p1.id, "pipeline", makeBridge("p1"));
    const r1 = store.openResolvedView({ title: "R1", target: run("r1") });
    store.registerTabBridge(r1.id, "run", makeBridge("r1"));

    expect(store.getActiveTabBridge()).toBeUndefined();
  });

  it("falls back to the newest remaining pipeline when the last editor closes", () => {
    const store = activeStore();
    const p1 = store.openResolvedView({ title: "P1", target: pipeline("p1") });
    const bridgeP1 = makeBridge("p1");
    store.registerTabBridge(p1.id, "pipeline", bridgeP1);
    const p2 = store.openResolvedView({ title: "P2", target: pipeline("p2") });
    store.registerTabBridge(p2.id, "pipeline", makeBridge("p2"));
    store.openResolvedView({ title: "A", target: artifact(CHAT_FILE) });

    store.closeWorkareaTab(p2.id);

    expect(store.getActiveTabBridge()).toBe(bridgeP1);
  });

  it("falls back to the pipeline a project came back with in front, not one never shown", () => {
    const store = new TangentProjectStore("project-1", {
      tabs: [
        { id: "a", title: "A", target: pipeline("a") },
        { id: "b", title: "B", target: pipeline("b") },
        { id: "f", title: "F", target: artifact(CHAT_FILE) },
      ],
      activeId: "a",
    });
    const bridgeA = makeBridge("a");
    store.registerTabBridge("a", "pipeline", bridgeA);

    store.selectWorkareaTab("f");

    expect(store.getActiveTabBridge()).toBe(bridgeA);
  });

  it.each<[string, (saved: OpenTabs) => TangentProjectStore]>([
    [
      "as the page opens",
      (saved) => new TangentProjectStore("project-1", saved),
    ],
    [
      "once it's known whose they are",
      (saved) => {
        const store = activeStore();
        store.restoreOpenTabs(saved);
        return store;
      },
    ],
  ])(
    "skips a pipeline that was never shown when the last editor closes, with tabs restored %s",
    (_when, restore) => {
      const store = restore({
        tabs: [
          { id: "a", title: "A", target: pipeline("a") },
          { id: "c", title: "C", target: pipeline("c") },
          { id: "b", title: "B", target: pipeline("b") },
          { id: "f", title: "F", target: artifact(CHAT_FILE) },
        ],
        activeId: "f",
      });
      store.selectWorkareaTab("c");
      const bridgeC = makeBridge("c");
      store.registerTabBridge("c", "pipeline", bridgeC);
      store.selectWorkareaTab("a");
      store.registerTabBridge("a", "pipeline", makeBridge("a"));
      store.selectWorkareaTab("f");

      store.closeWorkareaTab("a");

      expect(store.getActiveTabBridge()).toBe(bridgeC);
    },
  );
});

interface FakeSharedStore {
  editor: {
    setPendingFocusNode: ReturnType<typeof vi.fn>;
    selectNode: ReturnType<typeof vi.fn>;
    setDraggedSincePointerDown: ReturnType<typeof vi.fn>;
  };
  navigation: {
    rootSpec: ComponentSpec | null;
    navigateToPath: ReturnType<typeof vi.fn>;
  };
}

function makeSharedStore(rootSpec: ComponentSpec | null): SharedUIStore {
  const fake: FakeSharedStore = {
    editor: {
      setPendingFocusNode: vi.fn(),
      selectNode: vi.fn(),
      setDraggedSincePointerDown: vi.fn(),
    },
    navigation: { rootSpec, navigateToPath: vi.fn() },
  };
  return fake as unknown as SharedUIStore;
}

function specWithTask(): ComponentSpec {
  const spec = new ComponentSpec({ $id: "spec_1", name: "MyPipeline" });
  spec.addInput(new Input({ $id: "input_1", name: "rows", type: "Integer" }));
  spec.addOutput(
    new Output({ $id: "output_1", name: "result", type: "String" }),
  );
  spec.addTask(
    new Task({ $id: "task_1", name: "Load CSV", componentRef: { name: "l" } }),
  );
  return spec;
}

describe("TangentProjectStore.revealEntity", () => {
  it("activates the owning pipeline tab and focuses the entity", () => {
    const store = activeStore();
    const p1 = store.openResolvedView({ title: "P1", target: pipeline("p1") });
    const p2 = store.openResolvedView({ title: "P2", target: pipeline("p2") });
    const shared = makeSharedStore(specWithTask());
    store.registerTabStore(p2.id, shared);
    store.selectWorkareaTab(p1.id);

    expect(store.revealEntity("task_1", "Load CSV")).toBe(true);
    expect(store.activeWorkareaTabId).toBe(p2.id);
    expect(shared.navigation.navigateToPath).toHaveBeenCalledWith([
      "MyPipeline",
    ]);
    expect(shared.editor.selectNode).toHaveBeenCalledWith("task_1", "task");
  });

  it("resolves a drifted id by its label", () => {
    const store = activeStore();
    const p1 = store.openResolvedView({ title: "P1", target: pipeline("p1") });
    const shared = makeSharedStore(specWithTask());
    store.registerTabStore(p1.id, shared);

    expect(store.revealEntity("task_stale", "Load CSV")).toBe(true);
    expect(shared.editor.selectNode).toHaveBeenCalledWith("task_1", "task");
  });

  it("returns false when no open pipeline tab resolves the entity", () => {
    const store = activeStore();
    const p1 = store.openResolvedView({ title: "P1", target: pipeline("p1") });
    store.registerTabStore(p1.id, makeSharedStore(specWithTask()));

    expect(store.revealEntity("task_missing", "Nope")).toBe(false);
  });

  it("returns false when the pipeline tab has no registered store yet", () => {
    const store = activeStore();
    store.openResolvedView({ title: "P1", target: pipeline("p1") });

    expect(store.revealEntity("task_1", "Load CSV")).toBe(false);
  });
});

interface StartSessionIoMock extends TangentSessionIo {
  newSession: Mock<TangentSessionIo["newSession"]>;
  attachSession: Mock<TangentSessionIo["attachSession"]>;
  detachSession: Mock<TangentSessionIo["detachSession"]>;
  nameSessionIfUnnamed: Mock<TangentSessionIo["nameSessionIfUnnamed"]>;
  ensureSharedFolderId: Mock<TangentSessionIo["ensureSharedFolderId"]>;
  notify: Mock<TangentSessionIo["notify"]>;
}

function makeSessionIo(
  projectInstructions?: string | null,
  sharedFolderId?: string,
): StartSessionIoMock {
  return {
    ensureSharedFolderId: vi
      .fn<TangentSessionIo["ensureSharedFolderId"]>()
      .mockResolvedValue(sharedFolderId),
    newSession: vi
      .fn<TangentSessionIo["newSession"]>()
      .mockResolvedValue({ sessionId: "new-session" }),
    attachSession: vi
      .fn<TangentSessionIo["attachSession"]>()
      .mockResolvedValue({ id: "resource-1" }),
    nameSessionIfUnnamed: vi
      .fn<TangentSessionIo["nameSessionIfUnnamed"]>()
      .mockResolvedValue(undefined),
    detachSession: vi
      .fn<TangentSessionIo["detachSession"]>()
      .mockResolvedValue(undefined),
    notify: vi.fn<TangentSessionIo["notify"]>(),
    projectInstructions,
  };
}

describe("TangentProjectStore.startSession", () => {
  it("seeds the project instructions as a session-scoped memory resource", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo("Prefer concise plans.");
    store.setSessionIo(io);

    await store.startSession();

    expect(io.newSession).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      {
        name: "New Tangent session",
        resources: [
          {
            kind: "memory",
            scope: "session",
            content: sessionMemorySeed("project-1", "Prefer concise plans."),
          },
          rootConfigSeed("project-1").resource,
        ],
        tags: ["projectId:project-1"],
        env: {
          TANGLE_ROOT_CONFIG: "{{uploadsPath}}/tangle-deploy-root-config.yaml",
          TANGLE_DEPLOY_SOURCE: "tangent-ui",
        },
        memory: { kind: "bundle-kb" },
      },
    );
    expect(io.newSession.mock.calls[0][2].resources?.[0]).toMatchObject({
      content: expect.stringContaining("Prefer concise plans."),
    });
  });

  it("tags the session with the project selector so project hosts serve it", async () => {
    const store = new TangentProjectStore("project-42");
    const io = makeSessionIo(null);
    store.setSessionIo(io);

    await store.startSession();

    expect(io.newSession.mock.calls[0][2].tags).toEqual([
      "projectId:project-42",
    ]);
  });

  it("attributes the runs its agents submit to this app as tangent-ui", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null);
    store.setSessionIo(io);

    await store.startSession();

    expect(io.newSession.mock.calls[0][2].env).toMatchObject({
      TANGLE_DEPLOY_SOURCE: "tangent-ui",
    });
  });

  /** The naming brief is seeded whether or not the project says anything. */
  it("still seeds a session in a project with no instructions", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null);
    store.setSessionIo(io);

    await store.startSession();

    const options = io.newSession.mock.calls[0][2];
    expect(options.resources).toContainEqual({
      kind: "memory",
      scope: "session",
      content: sessionMemorySeed("project-1", null),
    });
    expect(options.resources).toHaveLength(2);
  });

  /** A second memory seed would be a second write of the same document. */
  it("seeds exactly one memory resource", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo("Prefer concise plans.");
    store.setSessionIo(io);

    await store.startSession();

    const memorySeeds = io.newSession.mock.calls[0][2].resources?.filter(
      (resource) => resource.kind === "memory",
    );
    expect(memorySeeds).toHaveLength(1);
  });

  it("keeps an unprompted chat where someone added an asset", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null);
    store.setSessionIo(io);

    await store.startSession();
    store.retainSession("new-session");
    store.selectSession("other-session");
    expect(io.detachSession).not.toHaveBeenCalled();
  });

  it("attaches the session after creating it", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo("Standing context");
    store.setSessionIo(io);

    await store.startSession();

    expect(io.attachSession).toHaveBeenCalledWith("new-session", undefined);
    expect(io.newSession.mock.invocationCallOrder[0]).toBeLessThan(
      io.attachSession.mock.invocationCallOrder[0],
    );
  });

  it("runs the opening turn with the given prompt and session name", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null);
    store.setSessionIo(io);

    await store.startSession({
      prompt: "Fix the failed run",
      name: "Repair run 7",
    });

    const [prompt, , options] = io.newSession.mock.calls[0];
    expect(prompt).toBe("Fix the failed run");
    expect(options.name).toBe("Repair run 7");
  });

  /** The name has to reach Tangle's own list, which reads the resource row. */
  it("attaches the session under the name it was started with", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null);
    store.setSessionIo(io);

    await store.startSession({ prompt: "Fix it", name: "Repair run 7" });

    expect(io.attachSession).toHaveBeenCalledWith(
      "new-session",
      "Repair run 7",
    );
  });

  /** Nothing else will name a session started from inside a project. */
  it("names an unnamed session after its first message", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null);
    store.setSessionIo(io);

    await store.startSession();
    store.recordSessionPrompt("Why does the preprocessing step time out?");

    expect(io.nameSessionIfUnnamed).toHaveBeenCalledWith(
      "new-session",
      "Why does the preprocessing step time out?",
    );
  });

  it("says nothing about a message that is only whitespace", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null);
    store.setSessionIo(io);

    await store.startSession();
    store.recordSessionPrompt("   ");

    expect(io.nameSessionIfUnnamed).not.toHaveBeenCalled();
  });

  it("keeps a prompted session out of auto-discard", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null);
    store.setSessionIo(io);

    await store.startSession({ prompt: "Fix it" });
    await store.discardActiveSessionOnUnmount();

    expect(io.detachSession).not.toHaveBeenCalled();
  });

  it("keeps a shared empty session when leaving and discards an untouched one", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null);
    store.setSessionIo(io);

    await store.startSession();
    store.retainSession("new-session");
    await store.discardActiveSessionOnUnmount();
    expect(io.detachSession).not.toHaveBeenCalled();

    io.newSession.mockResolvedValueOnce({ sessionId: "other-session" });
    await store.startSession();
    await store.discardActiveSessionOnUnmount();
    expect(io.detachSession).toHaveBeenCalledTimes(1);
  });

  it("mounts the project's shared folder and binds memory into it", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null, "folder-1");
    store.setSessionIo(io);

    await store.startSession();

    const options = io.newSession.mock.calls[0][2];
    expect(options.resources).toContainEqual({
      kind: "mount",
      folderId: "folder-1",
      mountName: "project",
    });
    expect(options.memory).toEqual({
      kind: "composite",
      children: [
        { kind: "simple-md", root: "project/NOTES" },
        { kind: "pi-memory", root: "project/pi-memory" },
        { kind: "bundle-kb" },
      ],
    });
    expect(options.resources).toContainEqual({
      kind: "memory",
      scope: "session",
      content: sessionMemorySeed("project-1", null, { hasSharedFolder: true }),
    });
  });

  /** A binding rooted in a folder that is not mounted is rejected server-side. */
  it("starts with only the bundle knowledge base when the project has no folder", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null);
    store.setSessionIo(io);

    await expect(store.startSession()).resolves.toBe(true);

    const options = io.newSession.mock.calls[0][2];
    expect(options.resources?.some((r) => r.kind === "mount")).toBe(false);
    expect(options.memory).toEqual({ kind: "bundle-kb" });
  });

  /** A folder id this Tangent server does not know would fail every start. */
  it("starts without the shared folder when the server refuses it", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null, "folder-unknown");
    io.newSession.mockRejectedValueOnce(new Error("Unknown shared folder"));
    store.setSessionIo(io);

    await expect(store.startSession()).resolves.toBe(true);

    expect(io.newSession).toHaveBeenCalledTimes(2);
    const retry = io.newSession.mock.calls[1][2];
    expect(retry.resources?.some((r) => r.kind === "mount")).toBe(false);
    expect(retry.memory).toEqual({ kind: "bundle-kb" });
    expect(retry.resources).toContainEqual({
      kind: "memory",
      scope: "session",
      content: sessionMemorySeed("project-1", null),
    });
    expect(io.notify).not.toHaveBeenCalled();
    expect(io.attachSession).toHaveBeenCalledWith("new-session", undefined);
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("reports a refused start without a shared folder instead of retrying", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null);
    io.newSession.mockRejectedValueOnce(new Error("Tangent is down"));
    store.setSessionIo(io);

    await expect(store.startSession()).resolves.toBe(false);

    expect(io.newSession).toHaveBeenCalledTimes(1);
    expect(io.notify).toHaveBeenCalledWith("Tangent is down", "error");
  });

  it("reports a missing bundle without retrying the shared folder", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null, "folder-1");
    io.newSession.mockRejectedValue(
      new Error('{"error":"Agent bundle not found"}'),
    );
    store.setSessionIo(io);

    await expect(store.startSession()).resolves.toBe(false);

    const message = `This Tangent server doesn't have the "${TANGENT_BUNDLE_ID}" agent bundle installed. To use a different bundle, set "tangentBundleId" in the workspace's data.`;
    expect(io.newSession).toHaveBeenCalledTimes(1);
    expect(io.notify).toHaveBeenCalledWith(message, "error");
    expect(store.sessionStartError).toBe(message);
  });

  it("starts sessions with the workspace's bundle and names it when it is missing", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null);
    io.newSession.mockRejectedValue(
      new Error('{"error":"Agent bundle not found"}'),
    );
    store.setSessionIo(io);
    store.setBundleId("tangle-oss");

    await store.startSession();

    expect(io.newSession).toHaveBeenCalledWith(
      "",
      "tangle-oss",
      expect.anything(),
    );
    expect(store.sessionStartError).toContain('the "tangle-oss" agent bundle');
  });

  it("reads the message out of a refusal's JSON body", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null);
    io.newSession.mockRejectedValueOnce(new Error('{"error":"Forbidden"}'));
    store.setSessionIo(io);

    await store.startSession();

    expect(io.notify).toHaveBeenCalledWith("Forbidden", "error");
    expect(store.sessionStartError).toBe("Forbidden");
  });

  it("clears the last start failure once a session starts", async () => {
    const store = new TangentProjectStore("project-1");
    const io = makeSessionIo(null);
    io.newSession.mockRejectedValueOnce(new Error("Tangent is down"));
    store.setSessionIo(io);

    await store.startSession();
    expect(store.sessionStartError).toBe("Tangent is down");

    await expect(store.startSession()).resolves.toBe(true);
    expect(store.sessionStartError).toBeUndefined();
  });

  it("reports success only when a session was created", async () => {
    const withoutIo = new TangentProjectStore("project-1");
    await expect(withoutIo.startSession()).resolves.toBe(false);

    const withIo = new TangentProjectStore("project-1");
    withIo.setSessionIo(makeSessionIo(null));
    await expect(withIo.startSession()).resolves.toBe(true);
  });
});

describe("TangentProjectStore.waitForTabEnvironment", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves immediately when the environment is already registered", async () => {
    const store = activeStore();
    store.registerTabEnvironment("tab-1", "env-1");

    await expect(store.waitForTabEnvironment("tab-1")).resolves.toBe("env-1");
  });

  it("resolves when the environment is registered later", async () => {
    const store = activeStore();
    const pending = store.waitForTabEnvironment("tab-1");

    store.registerTabEnvironment("tab-1", "env-1");

    await expect(pending).resolves.toBe("env-1");
  });

  it("resolves undefined after the timeout", async () => {
    const store = activeStore();
    const pending = store.waitForTabEnvironment("tab-1", 1000);

    vi.advanceTimersByTime(1000);

    await expect(pending).resolves.toBeUndefined();
  });
});

describe("TangentProjectStore session runs", () => {
  it("notes a run down on the chat it was opened from", () => {
    const store = activeStore();
    const recordSessionRun = vi
      .fn<NonNullable<TangentSessionIo["recordSessionRun"]>>()
      .mockResolvedValue(undefined);
    store.setSessionIo({ ...makeSessionIo(), recordSessionRun });

    store.openResolvedView(
      { title: "Nightly", target: run("r-1") },
      { recordRunInSessionId: SESSION_A },
    );
    store.openResolvedView(
      { title: "P1", target: pipeline("p1") },
      { recordRunInSessionId: SESSION_A },
    );

    expect(recordSessionRun).toHaveBeenCalledTimes(1);
    expect(recordSessionRun).toHaveBeenCalledWith(SESSION_A, "r-1", "Nightly");
  });

  it("leaves a run opened from outside a chat out of the open chat's runs", () => {
    const store = activeStore();
    const recordSessionRun = vi
      .fn<NonNullable<TangentSessionIo["recordSessionRun"]>>()
      .mockResolvedValue(undefined);
    store.setSessionIo({ ...makeSessionIo(), recordSessionRun });

    const tab = store.openResolvedView({
      title: "Nightly",
      target: run("r-1"),
    });

    expect(store.workareaTabs).toEqual([tab]);
    expect(recordSessionRun).not.toHaveBeenCalled();
  });

  it("still opens the run when the chat can't note it down", async () => {
    const store = activeStore();
    store.setSessionIo({
      ...makeSessionIo(),
      recordSessionRun: vi.fn().mockRejectedValue(new Error("offline")),
    });

    const tab = store.openResolvedView({
      title: "Nightly",
      target: run("r-1"),
    });

    expect(store.workareaTabs).toEqual([tab]);
    await Promise.resolve();
  });
});

describe("TangentProjectStore file tabs", () => {
  it("opens a file from one of this Tangent's chats", () => {
    const store = activeStore();

    const tab = store.openArtifactTab(CHAT_FILE, "Report");
    const again = store.openResolvedView({
      title: "Report",
      target: artifact(CHAT_FILE),
    });

    expect(again.id).toBe(tab.id);
    expect(store.workareaTabs.map(({ target }) => target)).toEqual([
      artifact(CHAT_FILE),
    ]);
  });

  it.each([
    "https://evil.example/page.html",
    "https://evil.example/api/sessions/chat-a/files/a.html",
    "https://tangent.example.evil.example/base/api/sessions/chat-a/files/a.html",
    "https://tangent.example@evil.example/base/api/sessions/chat-a/files/a.html",
    "http://tangent.example/base/api/sessions/chat-a/files/a.html",
    "https://tangent.example/api/sessions/chat-a/files/a.html",
    "https://tangent.example/base/api/sessions/../../../elsewhere",
    "https://tangent.example/base/api/sessionsX/chat-a/files/a.html",
    "https://tangent.example/base/login?next=/api/sessions/",
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "/base/api/sessions/chat-a/files/a.html",
    "artifacts/a.html",
  ])("refuses to open %s, which isn't this Tangent's", async (url) => {
    const store = activeStore();

    expect(() => store.openArtifactTab(url, "Report")).toThrow(
      /Only a file from one of this Tangent's chats/,
    );
    await expect(
      store.openWorkareaTarget(artifact(url), "Report"),
    ).rejects.toThrow(/Only a file from one of this Tangent's chats/);
    expect(store.workareaTabs).toEqual([]);
  });

  it("refuses any file until it knows which Tangent is this project's", () => {
    const store = new TangentProjectStore("project-1");

    expect(() => store.openArtifactTab(CHAT_FILE, "Report")).toThrow(
      /Only a file/,
    );
  });

  it("brings saved tabs back behind what was opened in the meantime", () => {
    const store = activeStore();
    const opened = store.openResolvedView({
      title: "P1",
      target: pipeline("p1"),
    });

    store.restoreOpenTabs({
      tabs: [
        { id: "saved-1", title: "P1 as saved", target: pipeline("p1") },
        { id: "saved-2", title: "R1", target: run("r1") },
      ],
      activeId: "saved-2",
    });

    expect(store.workareaTabs.map(({ title }) => title)).toEqual(["R1", "P1"]);
    expect(store.activeWorkareaTabId).toBe(opened.id);
  });

  it("puts the saved front tab in front when nothing else is open", () => {
    const store = activeStore();

    store.restoreOpenTabs({
      tabs: [
        { id: "saved-1", title: "P1", target: pipeline("p1") },
        { id: "saved-2", title: "R1", target: run("r1") },
      ],
      activeId: "saved-1",
    });

    expect(store.activeWorkareaTabId).toBe("saved-1");
    expect(store.hasShownTab("saved-1")).toBe(true);
    expect(store.hasShownTab("saved-2")).toBe(false);
  });
});
