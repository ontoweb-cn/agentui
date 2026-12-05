import { getAuthorization } from '@/utils/authorization-util';

const AISTACK_BASE = '/api/bff/aistack';

export class ServiceApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ServiceApiError';
    this.status = status;
    this.code = code;
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

export async function requestServiceAistack<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const authorization = getAuthorization();
  if (authorization) headers.set('Authorization', authorization);

  const response = await fetch(`${AISTACK_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });
  const text = await response.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = text;
  }

  if (!response.ok) {
    const record = asRecord(body);
    throw new ServiceApiError(
      asString(record.message) ??
        response.statusText ??
        'AIStack request failed',
      response.status,
      asString(record.error) ?? asString(record.code),
    );
  }

  return body as T;
}
