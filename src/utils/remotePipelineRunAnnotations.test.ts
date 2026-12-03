import { describe, expect, it } from "vitest";

import {
  EDITOR_PIPELINE_ID_ANNOTATION,
  REMOTE_PIPELINE_ID_ANNOTATION,
} from "./annotationKeys";
import {
  editorPipelineRunAnnotations,
  remotePipelineIdFromRunAnnotations,
  resolvePipelineInspectPath,
} from "./remotePipelineRunAnnotations";

describe("remotePipelineIdFromRunAnnotations", () => {
  it("reads the backend pipeline id annotation", () => {
    expect(
      remotePipelineIdFromRunAnnotations({
        [REMOTE_PIPELINE_ID_ANNOTATION]: " pipeline-123 ",
      }),
    ).toBe("pipeline-123");
  });

  it("falls back to the pipeline id the editor recorded at submit", () => {
    expect(
      remotePipelineIdFromRunAnnotations({
        [EDITOR_PIPELINE_ID_ANNOTATION]: "editor-pipeline",
      }),
    ).toBe("editor-pipeline");
  });

  it("prefers the backend provenance over the editor's record", () => {
    expect(
      remotePipelineIdFromRunAnnotations({
        [REMOTE_PIPELINE_ID_ANNOTATION]: "backend-pipeline",
        [EDITOR_PIPELINE_ID_ANNOTATION]: "editor-pipeline",
      }),
    ).toBe("backend-pipeline");
  });

  it("ignores the saved-pipeline search key, which runs never carry", () => {
    expect(
      remotePipelineIdFromRunAnnotations({
        "system/pipeline.id": "pipeline-123",
      }),
    ).toBeUndefined();
  });

  it("ignores absent or non-string values", () => {
    expect(remotePipelineIdFromRunAnnotations(null)).toBeUndefined();
    expect(
      remotePipelineIdFromRunAnnotations({
        [REMOTE_PIPELINE_ID_ANNOTATION]: 123,
      }),
    ).toBeUndefined();
    expect(
      remotePipelineIdFromRunAnnotations({
        [REMOTE_PIPELINE_ID_ANNOTATION]: " ",
      }),
    ).toBeUndefined();
  });
});

describe("resolvePipelineInspectPath", () => {
  it("prefers the remote pipeline editor path when annotations identify one", () => {
    expect(
      resolvePipelineInspectPath(
        { [REMOTE_PIPELINE_ID_ANNOTATION]: "remote-id" },
        "Local Name",
      ),
    ).toBe("/editor/pipeline/remote-id");
  });

  it("falls back to the named local pipeline path", () => {
    expect(resolvePipelineInspectPath({}, "Local Name")).toBe(
      "/editor/Local%20Name",
    );
  });

  it("returns nothing without a remote id or pipeline name", () => {
    expect(resolvePipelineInspectPath({}, undefined)).toBeUndefined();
  });
});

describe("editorPipelineRunAnnotations", () => {
  it("records the source pipeline under the editor key, not the provenance key", () => {
    expect(editorPipelineRunAnnotations("pipeline-123")).toEqual({
      [EDITOR_PIPELINE_ID_ANNOTATION]: "pipeline-123",
    });
  });

  it("adds nothing for a pipeline that is not remote", () => {
    expect(editorPipelineRunAnnotations(undefined)).toEqual({});
  });
});
