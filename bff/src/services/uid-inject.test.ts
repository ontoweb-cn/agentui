/**
 * uid-identity-gap Phase 2 §4.2 单测：注入决策与在位探测（TC-UAP-1-x）。
 * 依赖全部注入（deps），不触真实 env/网络。
 */
import { beforeEach, expect, test, vi } from 'vitest';
import type { UidAssertionConfig, UidConfigResult } from './uid-assertion';
import {
  __resetUidInjectCacheForTest,
  isUidInjectionEnabled,
  resolveInjectableUidAssertion,
  uidInjectionAud,
  type UidInjectDeps,
} from './uid-inject';

function baseConfig(): UidAssertionConfig {
  return {
    baseUrl: 'http://uid:8099',
    iss: 'https://ai.wust.edu.cn/uid-assertion',
    aud: 'uid',
    org: 'wust',
    keys: [{ kid: 'uid-1', privateKey: new Uint8Array(32) } as never],
    timeoutMs: 5000,
    tenantOrgMap: {},
  };
}

function okConfig(): UidConfigResult {
  return { ok: true, config: baseConfig() };
}

function depsWith(overrides: Partial<UidInjectDeps>): UidInjectDeps {
  const calls = { probe: 0, exchange: 0 };
  const defaults: UidInjectDeps = {
    enabled: () => true,
    loadConfig: () => okConfig(),
    resolveExchangeAssertion: async () => {
      calls.exchange += 1;
      return 'exchange-assertion';
    },
    signProbeAssertion: () => {
      calls.probe += 1;
      return 'probe-assertion';
    },
    fetchImpl: (async () =>
      new Response('ok', { status: 200 })) as typeof fetch,
    now: () => 1_700_000_000_000,
  };
  return { ...defaults, ...overrides, calls } as UidInjectDeps & {
    calls: { probe: number; exchange: number };
  };
}

beforeEach(() => {
  __resetUidInjectCacheForTest();
});

test('TC-UAP-1-1: env 关闭时不做任何 exchange/probe', async () => {
  const probe = vi.fn(() => 'p');
  const exchange = vi.fn(async () => 'a');
  const got = await resolveInjectableUidAssertion(
    'sess',
    'mem-1',
    '0',
    undefined,
    undefined,
    {
      enabled: () => false,
      resolveExchangeAssertion: exchange,
      signProbeAssertion: probe,
      loadConfig: () => okConfig(),
      fetchImpl: (async () =>
        new Response('', { status: 200 })) as typeof fetch,
    },
  );
  expect(got).toBeNull();
  expect(exchange).not.toHaveBeenCalled();
  expect(probe).not.toHaveBeenCalled();
});

test('TC-UAP-1-2: probe 200 → 返回断言且缓存生效（第二次不再 probe）', async () => {
  const fetchImpl = vi.fn(
    async () => new Response('ok', { status: 200 }),
  ) as unknown as typeof fetch;
  const d1 = depsWith({ fetchImpl });
  const a1 = await resolveInjectableUidAssertion(
    'sess',
    'mem-2',
    '0',
    'sub',
    'login',
    d1,
  );
  expect(a1).toBe('exchange-assertion');
  const calls1 = (d1 as never as { calls: { probe: number } }).calls;
  expect(calls1.probe).toBe(1);

  const d2 = depsWith({ fetchImpl });
  const a2 = await resolveInjectableUidAssertion(
    'sess',
    'mem-2',
    '0',
    'sub',
    'login',
    d2,
  );
  expect(a2).toBe('exchange-assertion');
  const calls2 = (d2 as never as { calls: { probe: number } }).calls;
  expect(calls2.probe).toBe(0); // 缓存命中，不再探测
});

test('TC-UAP-1-3: probe 403（未绑定）→ null 且负缓存', async () => {
  const fetchImpl = vi.fn(
    async () => new Response('denied', { status: 403 }),
  ) as unknown as typeof fetch;
  const got1 = await resolveInjectableUidAssertion(
    'sess',
    'mem-3',
    '0',
    undefined,
    undefined,
    {
      fetchImpl,
    },
  );
  expect(got1).toBeNull();
  // 第二次：负缓存直接 null，fetch 不再被调
  const calls = (fetchImpl as ReturnType<typeof vi.fn>).mock.calls.length;
  const got2 = await resolveInjectableUidAssertion(
    'sess',
    'mem-3',
    '0',
    undefined,
    undefined,
    {
      fetchImpl,
    },
  );
  expect(got2).toBeNull();
  expect((fetchImpl as ReturnType<typeof vi.fn>).mock.calls.length).toBe(calls);
});

test('TC-UAP-1-4: probe 网络失败 → null（不炸、按未就绪）', async () => {
  const fetchImpl = vi.fn(async () => {
    throw new Error('boom');
  }) as unknown as typeof fetch;
  const got = await resolveInjectableUidAssertion(
    'sess',
    'mem-4',
    '0',
    undefined,
    undefined,
    {
      fetchImpl,
    },
  );
  expect(got).toBeNull();
});

test('TC-UAP-1-5: 无 exchange 断言（无 IdP 会话）→ 不 probe 直接 null', async () => {
  const signProbeAssertion = vi.fn(() => 'p');
  const got = await resolveInjectableUidAssertion(
    'sess',
    'mem-5',
    '0',
    undefined,
    undefined,
    {
      resolveExchangeAssertion: async () => null,
      signProbeAssertion,
    },
  );
  expect(got).toBeNull();
  expect(signProbeAssertion).not.toHaveBeenCalled();
});

test('TC-UAP-1-6: uid 配置不可用 → 不注入、不抛错', async () => {
  const got = await resolveInjectableUidAssertion(
    'sess',
    'mem-6',
    '0',
    undefined,
    undefined,
    {
      loadConfig: () =>
        ({
          ok: false,
          statusCode: 503,
          error: 'UID_PROXY_DISABLED',
          message: 'x',
        }) as UidConfigResult,
    },
  );
  expect(got).toBeNull();
});

test('辅助：isUidInjectionEnabled / uidInjectionAud 缺省口径', () => {
  expect(isUidInjectionEnabled({} as NodeJS.ProcessEnv)).toBe(false);
  expect(
    isUidInjectionEnabled({
      BFF_ASSERTION_INJECT_RAG: 'true',
    } as NodeJS.ProcessEnv),
  ).toBe(true);
  expect(uidInjectionAud({} as NodeJS.ProcessEnv)).toBe('kb-app');
  expect(
    uidInjectionAud({ BFF_UID_ASSERTION_AUD_RAG: 'rag' } as NodeJS.ProcessEnv),
  ).toBe('rag');
});
