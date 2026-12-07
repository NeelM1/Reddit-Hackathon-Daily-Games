import type { DecideRequest, DecideResponse, ErrorResponse, ShareResponse, ShiftResponse } from '../../shared/api';

const dateParam = (): string | null => new URLSearchParams(location.search).get('date');

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => ({ type: 'error', message: `HTTP ${res.status}` }))) as T | ErrorResponse;
  if (!res.ok || (typeof body === 'object' && body !== null && 'type' in body && body.type === 'error')) {
    throw new Error((body as ErrorResponse).message ?? `HTTP ${res.status}`);
  }
  return body as T;
}

export const loadShift = (): Promise<ShiftResponse> => {
  const d = dateParam();
  return call<ShiftResponse>(`/api/shift${d ? `?date=${encodeURIComponent(d)}` : ''}`);
};

export const decide = (req: DecideRequest): Promise<DecideResponse> => call<DecideResponse>('/api/tray/decide', { method: 'POST', body: JSON.stringify(req) });

export const share = (date: string): Promise<ShareResponse> => call<ShareResponse>('/api/share', { method: 'POST', body: JSON.stringify({ date }) });
