import type { DayResponse, ErrorResponse, P, SimpleResponse, SubmitResponse } from '../../shared/api';

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => ({ type: 'error', message: `HTTP ${res.status}` }))) as T | ErrorResponse;
  if (!res.ok || (typeof body === 'object' && body !== null && 'type' in body && body.type === 'error')) {
    throw new Error((body as ErrorResponse).message ?? `HTTP ${res.status}`);
  }
  return body as T;
}

export const loadDay = (date?: string): Promise<DayResponse> => {
  const d = date ?? new URLSearchParams(location.search).get('date');
  return call<DayResponse>(`/api/day${d ? `?date=${encodeURIComponent(d)}` : ''}`);
};

export const submitPlay = (date: string, pings: P[], pin: P) => call<SubmitResponse>('/api/submit', { method: 'POST', body: JSON.stringify({ date, pings, pin }) });
export const share = (date: string) => call<SimpleResponse>('/api/share', { method: 'POST', body: JSON.stringify({ date }) });
export const subscribe = () => call<SimpleResponse>('/api/subscribe', { method: 'POST', body: '{}' });
