// A small client for the public REST API (/api/v1), used by the MCP server.
// It authenticates with an API key and never logs it, the ping URLs, or response bodies.

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export type Query = Record<string, string | number | boolean | string[] | undefined>;

export interface ApiClient {
  get<T>(path: string, query?: Query): Promise<T>;
  post<T>(path: string): Promise<T>;
}

export interface ClientOptions {
  /** e.g. https://app.example.com (no trailing slash needed) */
  baseUrl: string;
  /** a jm_... API key; "read" keys can list, "full" keys can also pause and resume */
  apiKey: string;
  /** per request; default 15 seconds */
  timeoutMs?: number;
  fetch?: typeof fetch;
}

function buildUrl(baseUrl: string, path: string, query?: Query): string {
  const url = new URL(path, baseUrl.replace(/\/+$/, '') + '/');
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) url.searchParams.append(key, String(v));
  }
  return url.toString();
}

export function createApiClient(opts: ClientOptions): ApiClient {
  const doFetch = opts.fetch ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 15_000;

  async function request<T>(method: 'GET' | 'POST', path: string, query?: Query): Promise<T> {
    const res = await doFetch(buildUrl(opts.baseUrl, path, query), {
      method,
      headers: { authorization: `Bearer ${opts.apiKey}`, accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      throw new ApiError(res.status, 'bad_response', `The API answered ${res.status} with a body that is not JSON`);
    }
    if (!res.ok) {
      const err = (body as { error?: { code?: string; message?: string } } | undefined)?.error;
      throw new ApiError(res.status, err?.code ?? 'http_error', err?.message ?? `The API answered ${res.status}`);
    }
    return body as T;
  }

  return {
    get: (path, query) => request('GET', path, query),
    post: (path) => request('POST', path),
  };
}
