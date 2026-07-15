import { apiBase } from '../config.js';

export class ApiError extends Error {
  constructor(public code: string, public status: number, public details?: unknown) { super(code); }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const hasJsonBody = init.body !== undefined && init.body !== null && !(init.body instanceof FormData);
  const response = await fetch(`${apiBase}${path}`, { credentials: 'include', headers: { ...(hasJsonBody ? { 'content-type': 'application/json' } : {}), ...init.headers }, ...init });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as { code?: string; issues?: unknown };
    throw new ApiError(payload.code ?? 'REQUEST_FAILED', response.status, payload.issues);
  }
  return response.json() as Promise<T>;
}

export const apiUrl = (path: string) => `${apiBase}${path}`;
