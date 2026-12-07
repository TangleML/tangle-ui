import { describe, expect, it, vi } from "vitest";

import type { WorkareaTab } from "@/routes/v2/pages/Tangent/workarea/types";
import { idIdentity, nameIdentity } from "@/services/projects/resourceTarget";
import { getOverallExecutionStatusFromStats } from "@/utils/executionStatus";

import {
  createWorkareaRemoteTools,
  type RunInspectDeps,
  type WorkareaToolDeps,
} from "./createWorkareaRemoteTools";

function artifactTab(id: string, url: string): WorkareaTab {
  return {
    id,
    title: `Artifact ${id}`,
    target: { type: "artifact", identity: idIdentity(url) },
  };
}

function pipelineTab(id: string, fileId?: string): WorkareaTab {
  return {
    id,
    title: "Pipeline",
    target: {
      type: "pipeline",
      identity: fileId ? idIdentity(fileId) : nameIdentity("Draft"),
    },
  };
}

function runTab(id: string, runId: string): WorkareaTab {
  return {
    id,
    title: `Run ${runId}`,
    target: { type: "run", identity: idIdentity(runId) },
  };
}

function makeRunInspect(
  overrides: Partial<RunInspectDeps> = {},
): RunInspectDeps {
  return {
    getRunDetails: vi.fn(),
    debugPipelineRun: vi.fn(),
    getExecutionDetails: vi.fn(),
    getExecutionState: vi.fn(),
    getContainerState: vi.fn(),
    getContainerLog: vi.fn(),
    ...overrides,
  };
}

function makeDeps(overrides: Partial<WorkareaToolDeps> = {}): WorkareaToolDeps {
  return {
    openTarget: vi.fn(),
    getTabs: () => [],
    getActiveTabId: () => undefined,
    closeTab: vi.fn(),
    getEnvironmentId: () => undefined,
    waitForEnvironment: vi.fn().mockResolvedValue(undefined),
    runInspect: makeRunInspect(),
    createPipeline: vi.fn(),
    importPipeline: vi.fn(),
    readSessionResource: vi.fn(),
    clonePipeline: vi.fn(),
    refreshResources: vi.fn().mockResolvedValue(undefined),
    renameProject: vi.fn().mockResolvedValue({ renamed: true }),
    nameSession: vi.fn().mockResolvedValue(undefined),
    namePipeline: vi.fn().mockResolvedValue({ renamed: true }),
    ...overrides,
  };
}

function defer<T>() {
  let resolver: ((value: T) => void) | undefined;
  const promise = new Promise<T>((resolve) => {
    resolver = resolve;
  });
  return {
    promise,
    resolve(value: T) {
      if (!resolver) throw new Error("Deferred resolver was not initialized");
      resolver(value);
    },
  };
}

describe("createWorkareaRemoteTools", () => {
  it("open_workarea_target opens a pipeline, waits for its environment, and returns the ready summary", async () => {
    const tab = pipelineTab("tab-pipe", "file-1");
    const openTarget = vi.fn().mockResolvedValue(tab);
    const waitForEnvironment = vi.fn().mockResolvedValue("env-tab-pipe");
    const tools = createWorkareaRemoteTools(() =>
      makeDeps({
        openTarget,
        waitForEnvironment,
        getTabs: () => [tab],
        getActiveTabId: () => tab.id,
      }),
    );

    const result = await tools.open_workarea_target.execute({
      target: "pipeline://id/file-1",
      title: "My pipeline",
    });

    expect(openTarget).toHaveBeenCalledWith(
      { type: "pipeline", identity: "id/file-1" },
      "My pipeline",
    );
    expect(waitForEnvironment).toHaveBeenCalledWith("tab-pipe");
    expect(result).toEqual({
      id: "tab-pipe",
      kind: "pipeline",
      title: "Pipeline",
      target: "pipeline://id/file-1",
      active: true,
      environmentId: "env-tab-pipe",
      ready: true,
    });
  });

  it("open_workarea_target does not wait on an environment for a non-spawnable artifact tab", async () => {
    const tab = artifactTab("tab-art", "https://example.com/report");
    const openTarget = vi.fn().mockResolvedValue(tab);
    const waitForEnvironment = vi.fn().mockResolvedValue(undefined);
    const tools = createWorkareaRemoteTools(() =>
      makeDeps({
        openTarget,
        waitForEnvironment,
        getTabs: () => [tab],
        getActiveTabId: () => tab.id,
      }),
    );

    const result = await tools.open_workarea_target.execute({
      target: "artifact://id/https://example.com/report",
    });

    expect(waitForEnvironment).not.toHaveBeenCalled();
    expect(result).toEqual({
      id: "tab-art",
      kind: "artifact",
      title: "Artifact tab-art",
      target: "artifact://id/https://example.com/report",
      active: true,
    });
  });

  it("open_workarea_target reports a spawnable tab as not ready when the environment never connects", async () => {
    const tab = pipelineTab("tab-pipe", "file-1");
    const openTarget = vi.fn().mockResolvedValue(tab);
    const waitForEnvironment = vi.fn().mockResolvedValue(undefined);
    const tools = createWorkareaRemoteTools(() =>
      makeDeps({
        openTarget,
        waitForEnvironment,
        getTabs: () => [tab],
        getActiveTabId: () => tab.id,
      }),
    );

    const result = await tools.open_workarea_target.execute({
      target: "pipeline://id/file-1",
    });

    expect(result).toMatchObject({ ready: false });
    expect(result).not.toHaveProperty("environmentId", expect.anything());
  });

  it("re-reads active tab state after waiting for an environment", async () => {
    const tab = pipelineTab("tab-pipe", "file-1");
    const otherTab = artifactTab("tab-art", "https://example.com");
    const environment = defer<string | undefined>();
    let activeTabId = tab.id;
    const tools = createWorkareaRemoteTools(() =>
      makeDeps({
        openTarget: vi.fn().mockResolvedValue(tab),
        waitForEnvironment: vi.fn(() => environment.promise),
        getTabs: () => [tab, otherTab],
        getActiveTabId: () => activeTabId,
      }),
    );

    const resultPromise = tools.open_workarea_target.execute({
      target: "pipeline://id/file-1",
    });
    activeTabId = otherTab.id;
    environment.resolve("env-1");

    await expect(resultPromise).resolves.toMatchObject({ active: false });
  });

  it("rejects when the opened tab closes while waiting for an environment", async () => {
    const tab = pipelineTab("tab-pipe", "file-1");
    const environment = defer<string | undefined>();
    let tabs: WorkareaTab[] = [tab];
    const tools = createWorkareaRemoteTools(() =>
      makeDeps({
        openTarget: vi.fn().mockResolvedValue(tab),
        waitForEnvironment: vi.fn(() => environment.promise),
        getTabs: () => tabs,
        getActiveTabId: () => tab.id,
      }),
    );

    const resultPromise = tools.open_workarea_target.execute({
      target: "pipeline://id/file-1",
    });
    tabs = [];
    environment.resolve(undefined);

    await expect(resultPromise).rejects.toThrow(/was closed/);
  });

  it("open_workarea_target requires a string target", async () => {
    const tools = createWorkareaRemoteTools(() => makeDeps());
    await expect(tools.open_workarea_target.execute({})).rejects.toThrow(
      /target/,
    );
  });

  it("list_workarea_tabs adds environmentId/ready to spawnable tabs and leaves artifacts bare", () => {
    const deps = makeDeps({
      getTabs: () => [
        artifactTab("tab-art", "https://example.com/report"),
        pipelineTab("tab-pipe"),
        runTab("tab-run", "run-1"),
      ],
      getActiveTabId: () => "tab-pipe",
      getEnvironmentId: (tabId) =>
        tabId === "tab-pipe" ? "env-pipe" : undefined,
    });
    const tools = createWorkareaRemoteTools(() => deps);

    const result = tools.list_workarea_tabs.execute({});

    expect(result).toEqual([
      {
        id: "tab-art",
        kind: "artifact",
        title: "Artifact tab-art",
        target: "artifact://id/https://example.com/report",
        active: false,
      },
      {
        id: "tab-pipe",
        kind: "pipeline",
        title: "Pipeline",
        target: "pipeline://name/Draft",
        active: true,
        environmentId: "env-pipe",
        ready: true,
      },
      {
        id: "tab-run",
        kind: "run",
        title: "Run run-1",
        target: "run://id/run-1",
        active: false,
        ready: false,
      },
    ]);
  });

  it("get_active_workarea_tab returns the active spawnable tab with env fields, or null when none is open", () => {
    const withActive = createWorkareaRemoteTools(() =>
      makeDeps({
        getTabs: () => [pipelineTab("tab-pipe", "file-9")],
        getActiveTabId: () => "tab-pipe",
        getEnvironmentId: () => "env-9",
      }),
    );
    expect(withActive.get_active_workarea_tab.execute({})).toEqual({
      id: "tab-pipe",
      kind: "pipeline",
      title: "Pipeline",
      target: "pipeline://id/file-9",
      active: true,
      environmentId: "env-9",
      ready: true,
    });

    const empty = createWorkareaRemoteTools(() => makeDeps());
    expect(empty.get_active_workarea_tab.execute({})).toBeNull();
  });

  it("close_workarea_tab closes by id and requires a string tabId", () => {
    const closeTab = vi.fn();
    const tools = createWorkareaRemoteTools(() => makeDeps({ closeTab }));

    expect(tools.close_workarea_tab.execute({ tabId: "tab-1" })).toEqual({
      ok: true,
    });
    expect(closeTab).toHaveBeenCalledWith("tab-1");

    expect(() => tools.close_workarea_tab.execute({})).toThrow(/tabId/);
  });

  it("refresh_project_resources refreshes the resource list and returns ok", async () => {
    const refreshResources = vi.fn().mockResolvedValue(undefined);
    const tools = createWorkareaRemoteTools(() =>
      makeDeps({ refreshResources }),
    );

    const result = await tools.refresh_project_resources.execute({});

    expect(refreshResources).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ok: true });
  });

  /**
   * Nothing downstream of a tab can bring a pipeline into being, so an agent
   * asked to build one with nothing open has only this to start from.
   */
  it("create_pipeline creates one, opens it, and reports the tab it can spawn into", async () => {
    const createPipeline = vi
      .fn()
      .mockResolvedValue({ pipelineName: "Mordor DAG", fileId: "file-9" });
    const tab = { ...pipelineTab("tab-new", "file-9"), title: "Mordor DAG" };
    const openTarget = vi.fn().mockResolvedValue(tab);
    const tools = createWorkareaRemoteTools(() =>
      makeDeps({
        createPipeline,
        openTarget,
        getTabs: () => [tab],
        getActiveTabId: () => "tab-new",
        waitForEnvironment: vi.fn().mockResolvedValue("env-1"),
      }),
    );

    const result = await tools.create_pipeline.execute({ name: "Mordor DAG" });

    expect(createPipeline).toHaveBeenCalledWith("Mordor DAG");
    expect(openTarget).toHaveBeenCalledWith(
      { type: "pipeline", identity: "id/file-9" },
      "Mordor DAG",
    );
    expect(result).toEqual({
      id: "tab-new",
      kind: "pipeline",
      name: "Mordor DAG",
      title: "Mordor DAG",
      target: "pipeline://id/file-9",
      active: true,
      environmentId: "env-1",
      ready: true,
    });
  });

  it("create_pipeline leaves the name to the caller's default when none is given", async () => {
    const createPipeline = vi
      .fn()
      .mockResolvedValue({ pipelineName: "Untitled pipeline", fileId: "f-1" });
    const tab = pipelineTab("tab-new", "f-1");
    const tools = createWorkareaRemoteTools(() =>
      makeDeps({
        createPipeline,
        openTarget: vi.fn().mockResolvedValue(tab),
        getTabs: () => [tab],
      }),
    );

    await tools.create_pipeline.execute({});

    expect(createPipeline).toHaveBeenCalledWith(undefined);
  });

  it("create_pipeline opens the draft target supplied by remote creation", async () => {
    const target = { type: "pipeline", identity: "draft/draft-1" } as const;
    const tab = { ...pipelineTab("tab-new"), target };
    const openTarget = vi.fn().mockResolvedValue(tab);
    const tools = createWorkareaRemoteTools(() =>
      makeDeps({
        createPipeline: vi.fn().mockResolvedValue({
          pipelineName: "Draft",
          fileId: "draft-1",
          target,
        }),
        openTarget,
        getTabs: () => [tab],
      }),
    );
    expect(await tools.create_pipeline.execute({})).toMatchObject({
      target: "pipeline://draft/draft-1",
    });
    expect(openTarget).toHaveBeenCalledWith(target, "Draft");
  });

  it("create_pipeline refuses a name that is not worth a pipeline", async () => {
    const createPipeline = vi.fn();
    const tools = createWorkareaRemoteTools(() => makeDeps({ createPipeline }));

    await expect(tools.create_pipeline.execute({ name: "  " })).rejects.toThrow(
      /non-empty string/,
    );
    expect(createPipeline).not.toHaveBeenCalled();
  });

  it("create_pipeline sends agents with existing YAML to import_pipeline", () => {
    const tools = createWorkareaRemoteTools(() => makeDeps());

    expect(tools.create_pipeline.description).toContain("import_pipeline");
  });

  it("import_pipeline imports the YAML, opens it, and reports the tab it can spawn into", async () => {
    const importPipeline = vi.fn().mockResolvedValue({
      pipelineName: "Imported DAG",
      target: { type: "pipeline", identity: "remote/file-7" },
    });
    const tab = {
      ...pipelineTab("tab-imp"),
      target: { type: "pipeline", identity: "remote/file-7" } as const,
      title: "Imported DAG",
    };
    const openTarget = vi.fn().mockResolvedValue(tab);
    const tools = createWorkareaRemoteTools(() =>
      makeDeps({
        importPipeline,
        openTarget,
        getTabs: () => [tab],
        getActiveTabId: () => "tab-imp",
        waitForEnvironment: vi.fn().mockResolvedValue("env-7"),
      }),
    );

    const result = await tools.import_pipeline.execute({
      yaml: "name: Imported DAG\nimplementation:\n  graph:\n    tasks: {}\n",
      name: "Imported DAG",
    });

    expect(importPipeline).toHaveBeenCalledWith(
      "name: Imported DAG\nimplementation:\n  graph:\n    tasks: {}\n",
      "Imported DAG",
    );
    expect(openTarget).toHaveBeenCalledWith(
      { type: "pipeline", identity: "remote/file-7" },
      "Imported DAG",
    );
    expect(result).toEqual({
      id: "tab-imp",
      kind: "pipeline",
      name: "Imported DAG",
      title: "Imported DAG",
      target: "pipeline://remote/file-7",
      active: true,
      environmentId: "env-7",
      ready: true,
    });
  });

  it("import_pipeline reads a session resource handle and imports its YAML", async () => {
    const yaml =
      "name: From Resource\nimplementation:\n  graph:\n    tasks: {}\n";
    const readSessionResource = vi.fn().mockResolvedValue(yaml);
    const importPipeline = vi.fn().mockResolvedValue({
      pipelineName: "From Resource",
      target: { type: "pipeline", identity: idIdentity("file-r") },
    });
    const tab = { ...pipelineTab("tab-r", "file-r"), title: "From Resource" };
    const tools = createWorkareaRemoteTools(() =>
      makeDeps({
        readSessionResource,
        importPipeline,
        openTarget: vi.fn().mockResolvedValue(tab),
        getTabs: () => [tab],
        getActiveTabId: () => "tab-r",
        waitForEnvironment: vi.fn().mockResolvedValue("env-r"),
      }),
    );

    const result = await tools.import_pipeline.execute({
      resourceUri: "uploads/pipeline.yaml",
    });

    expect(readSessionResource).toHaveBeenCalledWith("uploads/pipeline.yaml");
    expect(importPipeline).toHaveBeenCalledWith(yaml, undefined);
    expect(result).toMatchObject({
      id: "tab-r",
      name: "From Resource",
      ready: true,
    });
  });

  it("import_pipeline refuses when neither a resource handle nor YAML is given", async () => {
    const importPipeline = vi.fn();
    const readSessionResource = vi.fn();
    const tools = createWorkareaRemoteTools(() =>
      makeDeps({ importPipeline, readSessionResource }),
    );

    await expect(tools.import_pipeline.execute({})).rejects.toThrow(
      /`yaml`.*read it and pass its contents.*`resourceUri`/,
    );
    await expect(
      tools.import_pipeline.execute({ yaml: "   " }),
    ).rejects.toThrow(/non-empty string/);
    await expect(
      tools.import_pipeline.execute({
        resourceUri: "uploads/a.yaml",
        yaml: "name: x",
      }),
    ).rejects.toThrow(/not both/);
    expect(importPipeline).not.toHaveBeenCalled();
    expect(readSessionResource).not.toHaveBeenCalled();
  });

  it.each(["Resource uri is outside the session.", "Resource not found."])(
    "import_pipeline explains that a handle the session rejects with %j is not a session resource",
    async (serverMessage) => {
      const importPipeline = vi.fn();
      const serverFailure = new Error(serverMessage);
      const tools = createWorkareaRemoteTools(() =>
        makeDeps({
          importPipeline,
          readSessionResource: vi.fn().mockRejectedValue(serverFailure),
        }),
      );

      const result = tools.import_pipeline.execute({
        resourceUri: "project/pipelines/hello_world.yaml",
      });

      await expect(result).rejects.toThrow(
        "`project/pipelines/hello_world.yaml` is not a resource in this session",
      );
      await expect(result).rejects.toThrow(serverMessage);
      await expect(result).rejects.toThrow(
        /not a path on your own disk.*If you have the file's contents, pass them as `yaml` instead\./,
      );
      await expect(result).rejects.toMatchObject({ cause: serverFailure });
      expect(importPipeline).not.toHaveBeenCalled();
    },
  );

  it("import_pipeline passes other resource read failures through unchanged", async () => {
    const failure = new Error(
      "The session environment is not connected, so its resources cannot be read yet.",
    );
    const tools = createWorkareaRemoteTools(() =>
      makeDeps({ readSessionResource: vi.fn().mockRejectedValue(failure) }),
    );

    await expect(
      tools.import_pipeline.execute({ resourceUri: "uploads/pipeline.yaml" }),
    ).rejects.toBe(failure);
  });

  it("clone_pipeline clones the resolved run tab and returns the new pipeline target", async () => {
    const clonePipeline = vi
      .fn()
      .mockResolvedValue({ pipelineName: "My Pipeline (Copy)" });
    const tools = createWorkareaRemoteTools(() =>
      makeDeps({
        getTabs: () => [runTab("tab-run", "run-42")],
        getActiveTabId: () => "tab-run",
        clonePipeline,
      }),
    );

    const result = await tools.clone_pipeline.execute({});

    expect(clonePipeline).toHaveBeenCalledWith("run-42");
    expect(result).toEqual({
      name: "My Pipeline (Copy)",
      target: "pipeline://name/My Pipeline (Copy)",
    });
  });

  it("clone_pipeline prefers an explicit runId over the open tabs", async () => {
    const clonePipeline = vi.fn().mockResolvedValue({ pipelineName: "P" });
    const tools = createWorkareaRemoteTools(() =>
      makeDeps({
        getTabs: () => [runTab("tab-run", "run-open")],
        getActiveTabId: () => "tab-run",
        clonePipeline,
      }),
    );

    await tools.clone_pipeline.execute({ runId: "run-explicit" });

    expect(clonePipeline).toHaveBeenCalledWith("run-explicit");
  });

  it("clone_pipeline returns the saved remote target", async () => {
    const tools = createWorkareaRemoteTools(() =>
      makeDeps({
        clonePipeline: vi.fn().mockResolvedValue({
          pipelineName: "Clone",
          target: { type: "pipeline", identity: "remote/remote-1" },
        }),
      }),
    );
    expect(await tools.clone_pipeline.execute({ runId: "run-1" })).toEqual({
      name: "Clone",
      target: "pipeline://remote/remote-1",
    });
  });

  describe("naming tools", () => {
    it("rename_project renames the project and says it did", async () => {
      const renameProject = vi.fn().mockResolvedValue({ renamed: true });
      const tools = createWorkareaRemoteTools(() =>
        makeDeps({ renameProject }),
      );

      const result = await tools.rename_project.execute({
        name: "Churn model",
      });

      expect(renameProject).toHaveBeenCalledWith("Churn model");
      expect(result).toEqual({ renamed: true });
    });

    /** So the agent stops rather than retrying against a deliberate name. */
    it("rename_project reports a refusal as an answer, not a failure", async () => {
      const renameProject = vi.fn().mockResolvedValue({ renamed: false });
      const tools = createWorkareaRemoteTools(() =>
        makeDeps({ renameProject }),
      );

      await expect(
        tools.rename_project.execute({ name: "Churn model" }),
      ).resolves.toEqual({ renamed: false });
    });

    it("name_session names the session it is called from", async () => {
      const nameSession = vi.fn().mockResolvedValue(undefined);
      const tools = createWorkareaRemoteTools(() => makeDeps({ nameSession }));

      const result = await tools.name_session.execute({
        name: "Fix the churn run",
      });

      expect(nameSession).toHaveBeenCalledWith("Fix the churn run");
      expect(result).toEqual({ ok: true });
    });

    it("trims the name before writing it", async () => {
      const nameSession = vi.fn().mockResolvedValue(undefined);
      const tools = createWorkareaRemoteTools(() => makeDeps({ nameSession }));

      await tools.name_session.execute({ name: "  Churn model  " });

      expect(nameSession).toHaveBeenCalledWith("Churn model");
    });

    it.each([
      ["missing", {}],
      ["blank", { name: "   " }],
      ["not a string", { name: 42 }],
    ])("refuses a %s name", async (_case, args) => {
      const nameSession = vi.fn();
      const renameProject = vi.fn();
      const tools = createWorkareaRemoteTools(() =>
        makeDeps({ nameSession, renameProject }),
      );

      await expect(tools.name_session.execute(args)).rejects.toThrow(/name/);
      await expect(tools.rename_project.execute(args)).rejects.toThrow(/name/);
      expect(nameSession).not.toHaveBeenCalled();
      expect(renameProject).not.toHaveBeenCalled();
    });

    /** A title, not a summary — the lists these appear in are one line tall. */
    it("refuses a name too long to be a title", async () => {
      const nameSession = vi.fn();
      const tools = createWorkareaRemoteTools(() => makeDeps({ nameSession }));

      await expect(
        tools.name_session.execute({ name: "a".repeat(61) }),
      ).rejects.toThrow(/60 characters/);
      expect(nameSession).not.toHaveBeenCalled();
    });
  });

  describe("run inspect tools", () => {
    it("get_run_status resolves the run from the active run tab and derives the overall status", async () => {
      const run = { id: 1, execution_status_stats: { SUCCEEDED: 2 } };
      const getRunDetails = vi.fn().mockResolvedValue(run);
      const tools = createWorkareaRemoteTools(() =>
        makeDeps({
          getTabs: () => [runTab("tab-run", "run-77")],
          getActiveTabId: () => "tab-run",
          runInspect: makeRunInspect({ getRunDetails }),
        }),
      );

      const result = await tools.get_run_status.execute({});

      expect(getRunDetails).toHaveBeenCalledWith("run-77");
      expect(result).toEqual({
        run,
        status: getOverallExecutionStatusFromStats(run.execution_status_stats),
      });
    });

    it("get_run_status prefers an explicit runId over the open tabs", async () => {
      const getRunDetails = vi.fn().mockResolvedValue({});
      const tools = createWorkareaRemoteTools(() =>
        makeDeps({
          getTabs: () => [runTab("tab-run", "run-open")],
          getActiveTabId: () => "tab-run",
          runInspect: makeRunInspect({ getRunDetails }),
        }),
      );

      await tools.get_run_status.execute({ runId: "run-explicit" });

      expect(getRunDetails).toHaveBeenCalledWith("run-explicit");
    });

    it("rejects a malformed explicit runId instead of falling back", async () => {
      const getRunDetails = vi.fn();
      const tools = createWorkareaRemoteTools(() =>
        makeDeps({
          getTabs: () => [runTab("tab-run", "run-open")],
          getActiveTabId: () => "tab-run",
          runInspect: makeRunInspect({ getRunDetails }),
        }),
      );

      await expect(
        tools.get_run_status.execute({ runId: 123 }),
      ).rejects.toThrow(/non-empty string/);
      await expect(tools.get_run_status.execute({ runId: "" })).rejects.toThrow(
        /non-empty string/,
      );
      expect(getRunDetails).not.toHaveBeenCalled();
    });

    it("debug_pipeline_run resolves the only open run tab when none is active", async () => {
      const debugPipelineRun = vi.fn().mockResolvedValue({ ok: true });
      const tools = createWorkareaRemoteTools(() =>
        makeDeps({
          getTabs: () => [runTab("tab-run", "run-solo")],
          getActiveTabId: () => undefined,
          runInspect: makeRunInspect({ debugPipelineRun }),
        }),
      );

      await tools.debug_pipeline_run.execute({});

      expect(debugPipelineRun).toHaveBeenCalledWith("run-solo");
    });

    it("run inspect throws a helpful error when no run is open", async () => {
      const tools = createWorkareaRemoteTools(() => makeDeps());
      await expect(tools.get_run_status.execute({})).rejects.toThrow(/run/i);
    });

    it("run inspect throws when multiple runs are open and none is active", async () => {
      const tools = createWorkareaRemoteTools(() =>
        makeDeps({
          getTabs: () => [runTab("tab-a", "run-a"), runTab("tab-b", "run-b")],
          getActiveTabId: () => undefined,
        }),
      );
      await expect(tools.debug_pipeline_run.execute({})).rejects.toThrow(
        /Multiple runs/,
      );
    });

    it("get_execution_details requires an executionId and forwards it", async () => {
      const getExecutionDetails = vi.fn().mockResolvedValue({
        id: "exec-1",
        task_spec: {},
        child_task_execution_ids: {},
        input_artifact_ids: {},
        output_artifact_ids: {},
      });
      const tools = createWorkareaRemoteTools(() =>
        makeDeps({ runInspect: makeRunInspect({ getExecutionDetails }) }),
      );

      await tools.get_execution_details.execute({ executionId: "exec-1" });
      expect(getExecutionDetails).toHaveBeenCalledWith("exec-1");

      await expect(tools.get_execution_details.execute({})).rejects.toThrow(
        /executionId/,
      );
      await expect(
        tools.get_execution_details.execute({ executionId: "" }),
      ).rejects.toThrow(/non-empty string/);
    });

    it("get_container_log forwards the executionId to the inspect bridge", async () => {
      const getContainerLog = vi.fn().mockResolvedValue({
        log: "done",
        error_message: null,
        orchestration_error: null,
        truncated: false,
      });
      const tools = createWorkareaRemoteTools(() =>
        makeDeps({ runInspect: makeRunInspect({ getContainerLog }) }),
      );

      await tools.get_container_log.execute({ executionId: "exec-9" });
      expect(getContainerLog).toHaveBeenCalledWith("exec-9");
    });
  });
});
