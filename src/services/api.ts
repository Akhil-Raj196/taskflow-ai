export const SESSION_EXPIRED = "taskflow-session-expired";

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

export async function apiRequest<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${import.meta.env.VITE_API_URL ?? ""}/api${path}`, {
      method: options.method ?? "GET",
      credentials: "include",
      headers: options.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError("Cannot reach the backend. Check that the server is running.", 0);
  }
  const result: unknown = await response.json().catch(() => null);
  if (response.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED));
  if (!response.ok || !result || typeof result !== "object" || !("success" in result) || result.success !== true) {
    const detail = result && typeof result === "object" && "message" in result && typeof result.message === "string" ? result.message : null;
    throw new ApiError(detail || ([502, 503, 504].includes(response.status) ? "Cannot reach the backend. Check that the server is running." : "Unable to complete the request."), response.status);
  }
  return result as T;
}
