export class RemoteAuthError extends Error {
  constructor(public readonly url: string) {
    super(
      `Request to ${url} was intercepted by a remote authentication service.`,
    );
    this.name = "RemoteAuthError";
    Object.setPrototypeOf(this, RemoteAuthError.prototype);
  }
}

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    // The name stays "Error": the Bugsnag handler (src/services/errorManagement/bugsnag.ts) normalises
    // grouping only for errors whose class is "Error"; the subclass exists for `instanceof` and `status`.
    Object.setPrototypeOf(this, HttpError.prototype);
  }
}

const NUM_RETRIES = 3;

export const retryUnlessAuthOrNotFound = (failureCount: number, error: Error) =>
  !(error instanceof RemoteAuthError) &&
  !(error instanceof HttpError && error.status === 404) &&
  failureCount < NUM_RETRIES;

export const fetchWithErrorHandling = async (
  url: string,
  options?: RequestInit,
): Promise<any> => {
  let response: Response;

  try {
    response = await fetch(url, { redirect: "manual", ...options });
  } catch (fetchError) {
    const message =
      fetchError instanceof Error ? fetchError.message : String(fetchError);
    throw new Error(`Network error: ${message} (URL: ${url})`);
  }

  if (response.type === "opaqueredirect") {
    throw new RemoteAuthError(url);
  }

  if (!response.ok) {
    let message = "No error details";
    try {
      let errorBody: any;
      if (response.headers.get("content-type")?.includes("application/json")) {
        errorBody = await response.json();
      } else {
        errorBody = await response.text();
      }
      message = errorBody.message;
    } catch {
      // Ignore if we can't read the error body
    }

    if (response.status === 403) {
      throw new HttpError(message || "Access denied (403)", response.status);
    }

    throw new HttpError(
      `HTTP ${response.status} ${response.statusText}: ${message} (URL: ${url})`,
      response.status,
    );
  }

  const contentType = response.headers.get("content-type");
  const contentLength = response.headers.get("content-length");

  if (!contentType || contentLength === "0") {
    return response;
  }

  if (contentType?.includes("application/json")) {
    try {
      return await response.json();
    } catch (parseError) {
      const message =
        parseError instanceof Error ? parseError.message : String(parseError);
      throw new Error(`Invalid JSON response: ${message} (URL: ${url})`);
    }
  }

  return response;
};
