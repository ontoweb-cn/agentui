import { describe, it, expect } from 'vitest';
import { Hono } from 'hono';
import { createUidGate } from './uid-gate';

function createApp(enabled: boolean) {
  const app = new Hono();
  app.use('/uid/*', createUidGate(() => enabled));
  app.get('/uid/ping', (c) => c.json({ ok: true }));
  return app;
}

describe('uidGate', () => {
  it('总闸关闭时返回 503 FEATURE_DISABLED', async () => {
    const res = await createApp(false).request('/uid/ping');
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toEqual({
      code: 503,
      error: 'FEATURE_DISABLED',
      message: 'intellect-uid feature is disabled',
    });
  });

  it('总闸开启时放行', async () => {
    const res = await createApp(true).request('/uid/ping');
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true });
  });
});
