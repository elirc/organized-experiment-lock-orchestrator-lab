/*
 * What this file does:
 * Wraps browser fetch calls so every request carries the selected demo actor header.
 * What calls it:
 * React Query hooks in `src/hooks`.
 * What it calls:
 * The browser `fetch` API.
 * One thing a junior engineer would likely get wrong:
 * Forgetting to forward the actor header, then debugging "random" permission behavior that is really just default-session fallback.
 */

export class ApiClientError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
  }
}

export async function apiClient<T>(
  path: string,
  actorId: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "x-demo-user-id": actorId,
      ...(init?.headers ?? {})
    }
  });

  const payload = (await response.json()) as T & { message?: string };

  if (!response.ok) {
    throw new ApiClientError(payload.message ?? "Request failed.", response.status);
  }

  return payload;
}
