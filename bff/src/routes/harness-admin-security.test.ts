/**
 * harness-admin 安全整改单测（4.4.20 / 4.4.22）：
 * - endpoint/ragEndpoint 写入主机策略（白名单/私网拒绝）
 * - switch 活跃后端审计事件
 * - GET 响应裁剪敏感字段（adminTokenEnvVar 等）
 */
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  setHarnessAuditSink,
  type HarnessAuditEvent,
} from '../services/harness-audit';
import {
  _clearRunRegistryForTests,
  markRunCompleted,
  registerRun,
} from '../services/run-registry';
import type { HarnessBackendConfig } from '../types/harness';
import { harnessAdminRoutes } from './harness-admin';

const caps = {
  canvas: true,
  knowledgeBase: true,
  memory: true,
  mcp: false,
  multiTenant: false,
  modelManagement: false,
};

const ragConfig: HarnessBackendConfig = {
  id: 'rag-default',
  name: 'RAG Default',
  type: 'intellect-rag',
  endpoint: 'http://allowed.test:9380',
  adminTokenEnvVar: 'HARNESS_RAG_DEFAULT_TOKEN',
  capabilities: caps,
  defaultForTenant: true,
};

const otherConfig: HarnessBackendConfig = {
  ...ragConfig,
  id: 'rag-other',
  name: 'RAG Other',
  endpoint: 'http://allowed.test:9381',
  adminTokenEnvVar: 'HARNESS_RAG_OTHER_TOKEN',
  defaultForTenant: false,
};

function buildApp(configs: HarnessBackendConfig[]) {
  const store = {
    listConfigs: vi.fn(() => configs),
    list: vi.fn(() => []),
    saveConfig: vi.fn().mockResolvedValue(undefined),
    load: vi.fn().mockResolvedValue(undefined),
  };
  const backendStore = {
    getBackend: vi.fn((id: string) =>
      id === '0' ? { id: '0', intellectBackendId: 'rag-default' } : undefined,
    ),
    listBackends: vi.fn(() => [{ id: '0', intellectBackendId: 'rag-default' }]),
    setHarnessBinding: vi.fn().mockResolvedValue(undefined),
    setCanvasBinding: vi.fn().mockResolvedValue(undefined),
    getIntellectTeamId: vi.fn(),
    getIntellectProjectId: vi.fn(),
  };
  const registry = { invalidate: vi.fn() };
  const app = new Hono<{ Variables: Record<string, unknown> }>();
  app.use('*', async (c, next) => {
    c.set('harnessStore', store as never);
    c.set('backendStore', backendStore as never);
    c.set('adapterRegistry', registry as never);
    await next();
  });
  app.route('/', harnessAdminRoutes);
  return { app, store, backendStore, registry };
}

describe('harness-admin 安全整改（4.4.20/4.4.22）', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _clearRunRegistryForTests();
    delete process.env.BFF_ENDPOINT_ALLOWED_HOSTS;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    delete process.env.BFF_ENDPOINT_ALLOWED_HOSTS;
    setHarnessAuditSink(null);
    _clearRunRegistryForTests();
  });

  it('白名单模式：写私网/回环/元数据 endpoint → 400，且不落盘', async () => {
    vi.stubEnv('BFF_ENDPOINT_ALLOWED_HOSTS', 'allowed.test');
    const { app, store } = buildApp([ragConfig]);
    for (const endpoint of [
      'http://10.255.255.1:81/',
      'http://127.0.0.1:9091',
      'http://169.254.169.254/',
      'http://attack.example.com/',
    ]) {
      const res = await app.request('/admin/harness-backends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'new-backend',
          name: 'New',
          type: 'intellect-community',
          endpoint,
          capabilities: caps,
        }),
      });
      expect(res.status, endpoint).toBe(400);
    }
    expect(store.saveConfig).not.toHaveBeenCalled();
  });

  it('白名单模式：企业版 ragEndpoint 指向私网 → 400', async () => {
    vi.stubEnv('BFF_ENDPOINT_ALLOWED_HOSTS', 'allowed.test');
    const { app } = buildApp([ragConfig]);
    const res = await app.request('/admin/harness-backends', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'ent-new',
        name: 'Ent',
        type: 'intellect-enterprise',
        endpoint: 'http://allowed.test:9091',
        ragEndpoint: 'http://127.0.0.1:9380',
        ragApiKey: 'k',
        capabilities: caps,
      }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.message).toContain('BFF_ENDPOINT_ALLOWED_HOSTS');
  });

  it('未配置白名单：localhost endpoint 写入仍被拒绝（默认私网拒绝）', async () => {
    const { app } = buildApp([ragConfig]);
    const res = await app.request('/admin/harness-backends', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'new-local',
        name: 'Local',
        type: 'intellect-community',
        endpoint: 'http://localhost:9091',
        capabilities: caps,
      }),
    });
    expect(res.status).toBe(400);
  });

  it('白名单内 endpoint 写入成功，响应不含 adminTokenEnvVar', async () => {
    vi.stubEnv('BFF_ENDPOINT_ALLOWED_HOSTS', 'allowed.test');
    const { app, store } = buildApp([ragConfig]);
    const res = await app.request('/admin/harness-backends', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'new-ok',
        name: 'OK',
        type: 'intellect-community',
        endpoint: 'http://allowed.test:9091',
        capabilities: { ...caps, canvas: false },
      }),
    });
    const body = await res.json();
    expect(res.status, JSON.stringify(body)).toBe(200);
    expect(body.data.adminTokenEnvVar).toBeUndefined();
    expect(store.saveConfig).toHaveBeenCalled();
  });

  it('PUT 私有 endpoint → 400', async () => {
    const { app, store } = buildApp([ragConfig]);
    const res = await app.request('/admin/harness-backends/rag-default', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'RAG Default',
        type: 'intellect-rag',
        endpoint: 'http://10.0.0.5:9380',
        capabilities: caps,
      }),
    });
    expect(res.status).toBe(400);
    expect(store.saveConfig).not.toHaveBeenCalled();
  });

  it('switch 成功写结构化审计（无令牌）', async () => {
    const events: HarnessAuditEvent[] = [];
    setHarnessAuditSink((e) => events.push(e));
    const { app, backendStore } = buildApp([ragConfig, otherConfig]);
    const res = await app.request('/admin/harness-backends/rag-other/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId: '0', role: 'primary' }),
    });
    expect(res.status).toBe(200);
    expect(backendStore.setHarnessBinding).toHaveBeenCalledWith(
      '0',
      'rag-other',
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      event: 'harness.backend.switch',
      backendId: 'rag-other',
      tenantId: '0',
      role: 'primary',
    });
    expect(JSON.stringify(events[0])).not.toContain('token');
  });

  it('switch 活跃 run 拒绝（409）也写审计事件 rejected=active_runs', async () => {
    const events: HarnessAuditEvent[] = [];
    setHarnessAuditSink((e) => events.push(e));
    const { app } = buildApp([ragConfig, otherConfig]);
    registerRun('run-1', 'rag-other', 'agent-1');
    const res = await app.request('/admin/harness-backends/rag-other/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId: '0', role: 'primary' }),
    });
    expect(res.status).toBe(409);
    expect(events[0]).toMatchObject({
      rejected: 'active_runs',
      backendId: 'rag-other',
    });
    markRunCompleted('run-1');
  });
});
