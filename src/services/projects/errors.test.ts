import { describe, expect, it } from "vitest";

import {
  isProjectsApiUnavailable,
  ProjectResourcesApiError,
  ProjectsApiError,
  WorkspacesApiError,
} from "./errors";

describe("isProjectsApiUnavailable", () => {
  it("reads a 404 from listing workspaces as a backend without the API", () => {
    expect(
      isProjectsApiUnavailable(
        new WorkspacesApiError("Failed to list workspaces", 404),
      ),
    ).toBe(true);
  });

  it("reads a 404 from listing projects as a backend without the API", () => {
    expect(
      isProjectsApiUnavailable(
        new ProjectsApiError("Failed to list projects", 404),
      ),
    ).toBe(true);
  });

  it("leaves any other failure to be reported as it is", () => {
    expect(
      isProjectsApiUnavailable(
        new WorkspacesApiError("Failed to list workspaces", 500),
      ),
    ).toBe(false);
    expect(
      isProjectsApiUnavailable(
        new ProjectsApiError("Failed to list projects", 403),
      ),
    ).toBe(false);
  });

  it("does not take a 404 from elsewhere for a missing Projects API", () => {
    expect(
      isProjectsApiUnavailable(
        new ProjectResourcesApiError("Failed to list resources", 404),
      ),
    ).toBe(false);
    expect(
      isProjectsApiUnavailable(
        Object.assign(new Error("Not Found"), { status: 404 }),
      ),
    ).toBe(false);
  });

  it("finds nothing to explain without an error", () => {
    expect(isProjectsApiUnavailable(null)).toBe(false);
  });
});
