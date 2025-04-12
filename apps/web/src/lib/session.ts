/**
 * Session handling. The short-lived access token lives only in memory; the refresh
 * token is an httpOnly cookie set by the API (path /auth), so scripts cannot read it.
 */
export interface SessionUser {
  id: string;
  email: string;
  name: string;
  locale: string;
}

export interface Membership {
  organizationId: string;
  organizationName: string;
  role: 'OWNER' | 'ACCOUNTANT' | 'VIEWER';
}

export interface Session {
  accessToken: string;
  expiresIn: number;
  user: SessionUser;
  organizationId: string;
  role: Membership['role'];
  memberships: Membership[];
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly fieldErrors: Array<{ path: string; message: string }> = [],
  ) {
    super(message);
  }
}

let current: Session | null = null;
let refreshing: Promise<Session | null> | null = null;
const listeners = new Set<(session: Session | null) => void>();

export const getSession = () => current;

export function setSession(session: Session | null): void {
  current = session;
  for (const listener of listeners) listener(session);
}

export function onSessionChange(listener: (session: Session | null) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function postJson<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new ApiError(
      String(data.detail ?? response.statusText),
      response.status,
      String(data.code ?? 'ERROR'),
      (data.errors as ApiError['fieldErrors']) ?? [],
    );
  }
  return data as T;
}

/** Uses the refresh cookie to get a new access token; null when there is no session. */
export function refreshSession(organizationId?: string): Promise<Session | null> {
  refreshing ??= postJson<Session>('/auth/refresh', organizationId ? { organizationId } : {})
    .then((session) => {
      setSession(session);
      return session;
    })
    .catch(() => {
      setSession(null);
      return null;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export async function logout(): Promise<void> {
  await postJson('/auth/logout').catch(() => undefined);
  setSession(null);
}

/** Authenticated fetch for REST endpoints (uploads, downloads, archive export). */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const run = (token: string | undefined) =>
    fetch(path, {
      ...init,
      credentials: 'include',
      headers: { ...(init.headers ?? {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  let response = await run(current?.accessToken);
  if (response.status === 401) {
    const renewed = await refreshSession();
    if (renewed) response = await run(renewed.accessToken);
  }
  return response;
}

/** Reads an RFC 9457 problem document into an ApiError. */
export async function problemOf(response: Response): Promise<ApiError> {
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return new ApiError(
    String(data.detail ?? response.statusText),
    response.status,
    String(data.code ?? 'ERROR'),
    (data.errors as ApiError['fieldErrors']) ?? [],
  );
}
