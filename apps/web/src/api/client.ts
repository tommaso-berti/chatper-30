import { apiBase } from '../config.js';

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, { credentials: 'include', headers: { ...(init.body instanceof FormData ? {} : { 'content-type': 'application/json' }), ...init.headers }, ...init });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as { code?: string };
    throw new Error(payload.code ?? 'REQUEST_FAILED');
  }
  return response.json() as Promise<T>;
}

export const apiUrl = (path: string) => `${apiBase}${path}`;
