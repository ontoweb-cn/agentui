import { Hono } from 'hono';
import { createHash } from 'node:crypto';

import { getAuthSession } from '../middleware/auth-session';
import { resolveMemberInfoFromContext } from '../services/member-id-resolver';
import {
  uidServiceHealthClient,
  type ServiceHealthEntry,
} from '../services/uid-service-health';

const SERVICE_NAME_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;
const MAX_SERVICE_NAMES = 50;
const REFRESH_INTERVAL_MS = 10_000;

function visibleEntry(
  entry: ServiceHealthEntry,
  includeReason: boolean,
): ServiceHealthEntry {
  return includeReason ? entry : { ...entry, reason: null };
}

function parseServiceNames(raw: string):
  | { ok: true; names: string[] }
  | { ok: false; message: string } {
  const names = raw
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  if (names.length > MAX_SERVICE_NAMES) {
    return { ok: false, message: 'Too many service names' };
  }
  if (names.some((name) => !SERVICE_NAME_PATTERN.test(name))) {
    return { ok: false, message: 'Invalid service name' };
  }
  return { ok: true, names: [...new Set(names)] };
}

export interface ServiceHealthRouteOptions {
  now?: () => number;
  refreshIntervalMs?: number;
}

export function createServiceHealthRoutes(
  client = uidServiceHealthClient,
  options: ServiceHealthRouteOptions = {},
) {
  const routes = new Hono();
  const now = options.now ?? Date.now;
  const refreshIntervalMs =
    options.refreshIntervalMs ?? REFRESH_INTERVAL_MS;
  const lastRefreshByActor = new Map<string, number>();

  routes.get('/service-health', async (c) => {
    const parsed = parseServiceNames(c.req.query('names') ?? '');
    if (!parsed.ok) {
      return c.json(
        { code: 400, error: 'INVALID_SERVICE_NAME', message: parsed.message },
        400,
      );
    }
    const member = await resolveMemberInfoFromContext(c);
    const includeReason =
      member?.role === 'admin' || member?.role === 'owner';
    const snapshot = await client.get(parsed.names);
    c.header('Cache-Control', 'no-store');
    return c.json({
      code: 0,
      message: 'success',
      data: {
        ...snapshot,
        services: Object.fromEntries(
          Object.entries(snapshot.services).map(([name, entry]) => [
            name,
            visibleEntry(entry, includeReason),
          ]),
        ),
      },
    });
  });

  routes.get('/service-health/:name', async (c) => {
    const name = c.req.param('name');
    if (!SERVICE_NAME_PATTERN.test(name)) {
      return c.json(
        { code: 400, error: 'INVALID_SERVICE_NAME', message: 'Invalid service name' },
        400,
      );
    }
    const member = await resolveMemberInfoFromContext(c);
    const includeReason =
      member?.role === 'admin' || member?.role === 'owner';
    const snapshot = await client.get([name]);
    const entry = snapshot.services[name];
    if (!entry) {
      return c.json(
        { code: 404, error: 'UNKNOWN_SERVICE', message: 'Unknown service' },
        404,
      );
    }
    c.header('Cache-Control', 'no-store');
    return c.json({
      code: 0,
      message: 'success',
      data: {
        ...snapshot,
        services: {
          [name]: visibleEntry(entry, includeReason),
        },
      },
    });
  });

  routes.post('/service-health/refresh', async (c) => {
    const parsed = parseServiceNames(c.req.query('names') ?? '');
    if (!parsed.ok) {
      return c.json(
        { code: 400, error: 'INVALID_SERVICE_NAME', message: parsed.message },
        400,
      );
    }
    const session = getAuthSession(c);
    const member = await resolveMemberInfoFromContext(c);
    const actorIdentity =
      member?.memberId ??
      (session?.token
        ? createHash('sha256')
            .update(session.token)
            .digest('hex')
            .slice(0, 16)
        : 'anonymous');
    const actorKey = `${session?.backendId ?? '0'}:${actorIdentity}`;
    const timestamp = now();
    const previous = lastRefreshByActor.get(actorKey);
    if (previous !== undefined && timestamp - previous < refreshIntervalMs) {
      const retryAfter = Math.max(
        1,
        Math.ceil((refreshIntervalMs - (timestamp - previous)) / 1000),
      );
      c.header('Retry-After', String(retryAfter));
      return c.json(
        {
          code: 429,
          error: 'SERVICE_HEALTH_REFRESH_RATE_LIMITED',
          message: 'Service health refresh is rate limited',
        },
        429,
      );
    }
    lastRefreshByActor.set(actorKey, timestamp);
    const snapshot = await client.refresh(parsed.names);
    const includeReason =
      member?.role === 'admin' || member?.role === 'owner';
    c.header('Cache-Control', 'no-store');
    return c.json({
      code: 0,
      message: 'success',
      data: {
        ...snapshot,
        services: Object.fromEntries(
          Object.entries(snapshot.services).map(([name, entry]) => [
            name,
            visibleEntry(entry, includeReason),
          ]),
        ),
      },
    });
  });

  return routes;
}

export const serviceHealthRoutes = createServiceHealthRoutes();
