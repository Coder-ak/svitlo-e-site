import type { Snapshot, ScopeQuery } from './types';

const BASE = `${import.meta.env.VITE_API_URL ?? ''}${import.meta.env.VITE_WEB_API_PATH}`;

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryAfter?: number
  ) {
    super(message);
  }
}

/** The API knows a single area; 'other' is client-only and means "raduzhnyi" + a group (schedule only). */
export const WIRE_AREA = 'raduzhnyi';

export function scopeParams(q: ScopeQuery): URLSearchParams {
  const p = new URLSearchParams({ area: WIRE_AREA });
  if (q.part !== undefined && q.part !== '') p.set('part', q.part);
  else if (q.group) p.set('group', q.group);
  return p;
}

export function apiUrl(path: string, q?: ScopeQuery, extra?: Record<string, string>): string {
  const p = q ? scopeParams(q) : new URLSearchParams();
  for (const [k, v] of Object.entries(extra ?? {})) p.set(k, v);
  const qs = p.toString();
  return `${BASE}${path}${qs ? `?${qs}` : ''}`;
}

export async function postJson<T = unknown>(
  path: string,
  body: unknown,
  method: 'POST' | 'PATCH' | 'DELETE' = 'POST',
  timeoutMs = 10_000
): Promise<{ status: number; data: T | null }> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  let data: T | null = null;
  if (res.status !== 204) {
    try {
      data = (await res.json()) as T;
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error ?? `HTTP ${res.status}`;
    throw new ApiError(msg, res.status, Number(res.headers.get('Retry-After')) || undefined);
  }
  return { status: res.status, data };
}

export async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new ApiError(`HTTP ${res.status}`, res.status);
  return (await res.json()) as T;
}

export type { Snapshot };
