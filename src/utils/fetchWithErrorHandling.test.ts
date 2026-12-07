import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  fetchWithErrorHandling,
  HttpError,
  RemoteAuthError,
  retryUnlessAuthOrNotFound,
} from "./fetchWithErrorHandling";

const buildResponse = (overrides: Partial<Response> = {}): Response => {
  const headers = new Headers();
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    type: "basic",
    redirected: false,
    url: "https://example.com/api/foo",
    headers,
    json: async () => ({}),
    text: async () => "",
    ...overrides,
  } as Response;
};

describe("fetchWithErrorHandling", () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch");

  beforeEach(() => {
    fetchSpy.mockReset();
  });

  afterEach(() => {
    fetchSpy.mockReset();
  });

  it("requests with redirect: 'manual' by default", async () => {
    fetchSpy.mockResolvedValueOnce(
      buildResponse({
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ ok: true }),
      }),
    );

    await fetchWithErrorHandling("https://example.com/api/foo");

    expect(fetchSpy).toHaveBeenCalledWith(
      "https://example.com/api/foo",
      expect.objectContaining({ redirect: "manual" }),
    );
  });

  it("throws RemoteAuthError when the response is an opaque redirect", async () => {
    fetchSpy.mockResolvedValueOnce(
      buildResponse({
        type: "opaqueredirect",
        ok: false,
        status: 0,
      }),
    );

    await expect(
      fetchWithErrorHandling("https://example.com/api/foo"),
    ).rejects.toBeInstanceOf(RemoteAuthError);
  });

  it("preserves the request URL on RemoteAuthError", async () => {
    fetchSpy.mockResolvedValueOnce(
      buildResponse({
        type: "opaqueredirect",
        ok: false,
        status: 0,
      }),
    );

    await expect(
      fetchWithErrorHandling("https://example.com/api/bar"),
    ).rejects.toMatchObject({ url: "https://example.com/api/bar" });
  });

  it("returns parsed JSON on success", async () => {
    fetchSpy.mockResolvedValueOnce(
      buildResponse({
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ value: 42 }),
      }),
    );

    const result = await fetchWithErrorHandling("https://example.com/api/foo");

    expect(result).toEqual({ value: 42 });
  });

  it("wraps network failures with the request URL", async () => {
    fetchSpy.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(
      fetchWithErrorHandling("https://example.com/api/foo"),
    ).rejects.toThrow(/Network error.*example.com\/api\/foo/);
  });

  it("throws HttpError with the status and message on a 404", async () => {
    fetchSpy.mockResolvedValueOnce(
      buildResponse({
        ok: false,
        status: 404,
        statusText: "Not Found",
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ message: "Run not found" }),
      }),
    );

    const error = await fetchWithErrorHandling(
      "https://example.com/api/foo",
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({
      // Bugsnag normalises grouping only for errors whose class is "Error".
      name: "Error",
      status: 404,
      message:
        "HTTP 404 Not Found: Run not found (URL: https://example.com/api/foo)",
    });
  });

  it("throws HttpError with the status and message on a 403", async () => {
    fetchSpy.mockResolvedValueOnce(
      buildResponse({
        ok: false,
        status: 403,
        statusText: "Forbidden",
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({ message: "Not allowed" }),
      }),
    );

    const error = await fetchWithErrorHandling(
      "https://example.com/api/foo",
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({
      // Bugsnag normalises grouping only for errors whose class is "Error".
      name: "Error",
      status: 403,
      message: "Not allowed",
    });
  });

  it("allows callers to override the redirect option", async () => {
    fetchSpy.mockResolvedValueOnce(
      buildResponse({
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({}),
      }),
    );

    await fetchWithErrorHandling("https://example.com/api/foo", {
      redirect: "follow",
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      "https://example.com/api/foo",
      expect.objectContaining({ redirect: "follow" }),
    );
  });
});

describe("retryUnlessAuthOrNotFound", () => {
  it("does not retry a 404", () => {
    expect(retryUnlessAuthOrNotFound(0, new HttpError("Not Found", 404))).toBe(
      false,
    );
  });

  it("retries a 500 before the retry limit", () => {
    expect(
      retryUnlessAuthOrNotFound(0, new HttpError("Server error", 500)),
    ).toBe(true);
  });

  it("stops retrying a 500 at the retry limit", () => {
    expect(
      retryUnlessAuthOrNotFound(3, new HttpError("Server error", 500)),
    ).toBe(false);
  });

  it("does not retry a remote authentication interception", () => {
    expect(
      retryUnlessAuthOrNotFound(
        0,
        new RemoteAuthError("https://example.com/api/foo"),
      ),
    ).toBe(false);
  });

  it("retries a plain error", () => {
    expect(retryUnlessAuthOrNotFound(0, new Error("Network error"))).toBe(true);
  });
});
