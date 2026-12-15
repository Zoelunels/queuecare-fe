import type { z } from "zod";
import { API_URL } from "../config";
import { ApiErrorBody } from "./schemas";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
    readonly requestId?: string,
  ) {
    super(message);
  }
}

export interface ClientOptions {
  baseUrl?: string;
  getToken: () => string | null;
  onUnauthenticated?: () => void;
  fetch?: typeof fetch;
}

export interface RequestOptions<T extends z.ZodType> {
  body?: unknown;
  schema?: T;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

/**
 * Typed JSON client. Every response is validated with its Zod schema, so a
 * contract change in the API surfaces as a clear error here rather than a
 * broken screen. API errors become ApiError with the server's code and request id.
 */
export function createClient(opts: ClientOptions) {
  const base = opts.baseUrl ?? API_URL;
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));

  async function request<T extends z.ZodType>(method: string, path: string, o: RequestOptions<T> = {}): Promise<z.infer<T>> {
    const headers: Record<string, string> = { accept: "application/json" };
    const token = opts.getToken();
    if (token) headers.authorization = `Bearer ${token}`;
    if (o.body !== undefined) headers["content-type"] = "application/json";
    if (o.idempotencyKey) headers["idempotency-key"] = o.idempotencyKey;

    let res: Response;
    try {
      res = await doFetch(`${base}/api/v1${path}`, {
        method,
        headers,
        body: o.body === undefined ? undefined : JSON.stringify(o.body),
        signal: o.signal,
      });
    } catch (err) {
      if ((err as Error).name === "AbortError") throw err;
      throw new ApiError(0, "NETWORK", "Cannot reach the QueueCare server. Check your connection and try again.");
    }

    const text = await res.text();
    const json: unknown = text ? safeJson(text) : null;
    if (!res.ok) {
      const parsed = ApiErrorBody.safeParse(json);
      if (res.status === 401) opts.onUnauthenticated?.();
      if (parsed.success) {
        const e = parsed.data.error;
        throw new ApiError(res.status, e.code, e.message, e.details, e.requestId);
      }
      throw new ApiError(res.status, "HTTP_ERROR", `Request failed (${res.status})`);
    }
    if (!o.schema) return json as z.infer<T>;
    const parsed = o.schema.safeParse(json);
    if (!parsed.success) {
      console.error("Unexpected API response", path, parsed.error.issues);
      throw new ApiError(res.status, "CONTRACT", "The server sent a response this app does not understand.");
    }
    return parsed.data;
  }

  return {
    get: <T extends z.ZodType>(path: string, schema?: T, signal?: AbortSignal) => request("GET", path, { schema, signal }),
    post: <T extends z.ZodType>(path: string, body?: unknown, schema?: T, idempotencyKey?: string) =>
      request("POST", path, { body: body ?? {}, schema, idempotencyKey }),
    patch: <T extends z.ZodType>(path: string, body: unknown, schema?: T) => request("PATCH", path, { body, schema }),
    put: <T extends z.ZodType>(path: string, body: unknown, schema?: T) => request("PUT", path, { body, schema }),
    del: (path: string) => request("DELETE", path),
    baseUrl: base,
  };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** A user-facing sentence for any thrown value. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Something went wrong.";
}
