import { describe, expect, it } from "vitest";

import {
  isProjectGone,
  isProjectsApiUnavailable,
  ProjectsApiError,
  ProjectsApiUnavailableError,
} from "./errors";

describe("isProjectsApiUnavailable", () => {
  it("recognises the error the list calls raise for a backend without the API", () => {
    expect(
      isProjectsApiUnavailable(
        new ProjectsApiUnavailableError("Failed to list projects"),
      ),
    ).toBe(true);
  });

  it("does not take a project that is gone for a missing API", () => {
    const gone = new ProjectsApiError("Failed to fetch project p1", 404);

    expect(isProjectsApiUnavailable(gone)).toBe(false);
    expect(isProjectGone(gone)).toBe(true);
  });

  it("does not take a missing API for a project that is gone", () => {
    expect(
      isProjectGone(new ProjectsApiUnavailableError("Failed to list projects")),
    ).toBe(false);
  });

  it("finds nothing to explain without an error", () => {
    expect(isProjectsApiUnavailable(null)).toBe(false);
  });
});
