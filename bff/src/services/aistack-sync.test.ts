// D2 wave1 同步器测试:计划构建(ready/charset/standby 过滤)、dry-run 不写、
// 执行写入(provider→key→models)、单模型失败不中断、aistack 拉取失败早退。
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildSyncPlan,
  normalizeAistackRoute,
  runSyncCycle,
  type SyncCycleDeps,
} from './aistack-sync';

const ROUTES = [
  {
    name: 'Qwen3-30B-A3B-Instruct-2507',
    categories: ['llm'],
    ready_targets: 1,
    meta: { max_model_len: 32768 },
  },
  {
    name: 'Qwen2.5-VL-72B',
    categories: ['image'],
    ready_targets: 1,
  },
  { name: 'GLM-5.3-Flash-w8a8', categories: ['llm'], ready_targets: 0 }, // standby
  { name: 'wust/some-model', categories: ['llm'], ready_targets: 1 }, // 跨 Org 跳过
  { name: 'has space', categories: ['llm'], ready_targets: 1 }, // 字符白名单外跳过
];

describe('normalizeAistackRoute', () => {
  it('ready=0 归一为 null(standby 由调用方记档)', () => {
    expect(normalizeAistackRoute(ROUTES[2])).toBeNull();
  });

  it('跨 Org 与非法字符路由拒绝', () => {
    expect(normalizeAistackRoute(ROUTES[3])).toBeNull();
    expect(normalizeAistackRoute(ROUTES[4])).toBeNull();
  });

  it('vision 类别映射 supports_vision;max_model_len 进 context_length', () => {
    const n = normalizeAistackRoute(ROUTES[0]);
    expect(n).toMatchObject({
      name: 'Qwen3-30B-A3B-Instruct-2507',
      context_length: 32768,
      supports_vision: false,
    });
    expect(normalizeAistackRoute(ROUTES[1])?.supports_vision).toBe(true);
  });
});

describe('buildSyncPlan', () => {
  it('只收 ready 且合法的路由;provider 缺失时置 createProvider', () => {
    const plan = buildSyncPlan(ROUTES, false);
    expect(plan.createProvider).toBe(true);
    expect(plan.upsertModels.map((m) => m.name)).toEqual([
      'Qwen3-30B-A3B-Instruct-2507',
      'Qwen2.5-VL-72B',
    ]);
    expect(plan.standby).toEqual(['GLM-5.3-Flash-w8a8']);
    expect(plan.skipped).toEqual(['wust/some-model', 'has space']);
  });
});

describe('runSyncCycle', () => {
  const deps = (overrides: Partial<SyncCycleDeps> = {}): SyncCycleDeps => ({
    aistackAdminKey: 'sk-admin',
    gatewayApiKey: 'gw-key',
    providerKey: 'sk-consumer',
    dryRun: false,
    fetchAistack: async () => ({ ok: true, data: { items: ROUTES } }),
    gatewayGet: async () => ({ ok: true, data: { providers: [] } }),
    gatewayPut: async () => ({ ok: true, data: { status: 'ok' } }),
    ...overrides,
  });

  it('dry-run:只产计划,零网关写', async () => {
    const put = vi.fn(deps().gatewayPut);
    const report = await runSyncCycle(deps({ dryRun: true, gatewayPut: put }));
    expect(report.dryRun).toBe(true);
    expect(report.upsertModels.length).toBeGreaterThan(0);
    expect(put).not.toHaveBeenCalled();
  });

  it('执行:provider 创建+key+逐模型 PUT,模型名与载体字段正确', async () => {
    const putCalls: Array<{ url: string; body: unknown }> = [];
    const report = await runSyncCycle(
      deps({
        gatewayPut: async (url, body) => {
          putCalls.push({ url, body });
          return { ok: true, data: { status: 'ok' } };
        },
      }),
    );
    expect(report.errors).toEqual([]);
    const urls = putCalls.map((c) => c.url);
    expect(urls[0]).toContain('/v1/admin/providers');
    expect(urls.filter((u) => u.includes('/models/')).length).toBe(2);
    const qwen = putCalls.find((c) => c.url.includes('Qwen3-30B'));
    expect(qwen?.body).toMatchObject({
      display_name: 'Qwen3-30B-A3B-Instruct-2507',
      context_length: 32768,
      enabled: true,
    });
  });

  it('单模型 PUT 失败不中断其余模型,错误进 report.errors', async () => {
    const report = await runSyncCycle(
      deps({
        gatewayPut: async (url) => {
          if (String(url).includes('Qwen3-30B')) {
            return { ok: false, status: 500, message: 'boom' };
          }
          return { ok: true, data: { status: 'ok' } };
        },
      }),
    );
    expect(report.errors.some((e) => e.includes('boom'))).toBe(true);
    expect(report.upsertModels.length).toBe(2);
  });

  it('aistack 拉取失败:错误早退,零网关写', async () => {
    const put = vi.fn(deps().gatewayPut);
    const report = await runSyncCycle(
      deps({
        fetchAistack: async () => ({ ok: false, status: 503 }),
        gatewayPut: put,
      }),
    );
    expect(report.errors[0]).toContain('503');
    expect(put).not.toHaveBeenCalled();
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
