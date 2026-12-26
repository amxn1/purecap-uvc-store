import { apiBaseUrl } from "./api-base";

type PageMeta = { page: number; limit: number; total: number };

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
  }
}

type Options = RequestInit & { token?: string; next?: { revalidate: number } };

type RefreshHandler = (token: string) => Promise<string | null>;
let refresh: RefreshHandler | undefined;
export function registerRefresh(handler: RefreshHandler) {
  refresh = handler;
  return () => { if (refresh === handler) refresh = undefined; };
}

async function request(path: string, options: Options, retry = true): Promise<Response> {
  const { token, ...init } = options;
  const headers = new Headers(init.headers);
  if (init.body) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const endpoint = apiBaseUrl();
  let response: Response;
  try {
    response = await fetch(`${endpoint}${path}`, { ...init, headers, credentials: init.credentials ?? "include" });
  } catch {
    throw new ApiError("The store service is unavailable. Try again after the API is running.", 0);
  }
  if (response.status === 401 && token && retry && refresh && !path.endsWith("/logout")) {
    const updated = await refresh(token);
    if (updated && !options.signal?.aborted) return request(path, { ...options, token: updated }, false);
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new ApiError(payload?.error?.message ?? "This operation is unavailable.", response.status);
  }
  return response;
}

export async function api<T>(path: string, options: Options = {}) {
  const response = await request(path, options);
  return await response.json().catch(() => null) as { data: T; meta?: PageMeta };
}

export async function downloadCsv(path: string, token: string, filename: string) {
  const response = await request(path, { token, cache: "no-store" });
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function post<T>(path: string, body: unknown, token?: string, signal?: AbortSignal) {
  return api<T>(path, { method: "POST", body: JSON.stringify(body), token, signal });
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}
