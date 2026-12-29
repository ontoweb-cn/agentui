// 认证模式解析(单一真源)单元测试:authMode 由租户主后端类型推导,不再单独存储。
// 背景:2026-12-26 生产默认租户被单独写入 authMode=intellect-community,而主后端仍是
// 企业版 → SSO 自动跳转被门控关闭。见 services/auth-mode.ts 头注释。

import { describe, expect, it, vi } from 'vitest';
import type {
  HarnessBackend,
  HarnessBackendConfig,
  HarnessStore,
} from '../types';
import type { BffTenant } from '../types/tenant';
import {
  DEFAULT_AUTH_MODE,
  authModeForBackendType,
  resolveAuthMode,
} from './auth-mode';

const enterpriseBackend: HarnessBackend = {
  id: 'gw',
  name: 'Gateway',
  type: 'intellect-enterprise',
  endpoint: 'https://gw.example',
  adminTokenEnvVar: 'HARNESS_GW_TOKEN',
  adminToken: 'x',
  capabilities: {
    canvas: false,
    knowledgeBase: false,
    memory: true,
    mcp: true,
    multiTenant: true,
    modelManagement: false,
  },
};

const ragBackend: HarnessBackend = {
  ...enterpriseBackend,
  id: 'rag',
  name: 'RAG',
  type: 'intellect-rag',
};

const tenant = (intellectBackendId: string): BffTenant => ({
  id: '0',
  name: 'Default',
  intellectBackendId,
  createdAt: '2026-12-03T09:49:42.064Z',
  updatedAt: '2026-12-03T09:49:42.064Z',
});

function harnessStore(
  backends: HarnessBackend[],
  configs?: HarnessBackendConfig[],
): HarnessStore {
  const base: HarnessStore = {
    load: vi.fn(async () => undefined),
    list: vi.fn(() => backends),
    get: vi.fn((id: string) => backends.find((b) => b.id === id)),
    saveConfig: vi.fn(async () => undefined),
  };
  return configs
    ? ({ ...base, listConfigs: () => configs } as HarnessStore)
    : base;
}

const configOf = (backend: HarnessBackend): HarnessBackendConfig => {
  const { adminToken: _token, ...config } = backend;
  return config;
};

describe('authModeForBackendType', () => {
  it('仅 intellect-enterprise 走企业认证链路,其余一律社区版', () => {
    expect(authModeForBackendType('intellect-enterprise')).toBe(
      'intellect-enterprise',
    );
    for (const type of [
      'intellect-rag',
      'intellect-community',
      'intellect-llm',
      'hermes',
      'kag',
      'agent-scope',
    ] as const) {
      expect(authModeForBackendType(type)).toBe(DEFAULT_AUTH_MODE);
    }
    expect(authModeForBackendType(undefined)).toBe(DEFAULT_AUTH_MODE);
  });
});

describe('resolveAuthMode', () => {
  it('主后端为企业版 → intellect-enterprise(2026-12-26 事故回归:不再读取存储副本)', () => {
    const store = harnessStore([enterpriseBackend, ragBackend]);
    expect(resolveAuthMode(tenant('gw'), store)).toBe('intellect-enterprise');
    // 同一租户记录上即便残留旧的 authMode 副本,也不改变结论
    const stale = {
      ...tenant('gw'),
      authMode: 'intellect-community',
    } as BffTenant;
    expect(resolveAuthMode(stale, store)).toBe('intellect-enterprise');
  });

  it('主后端非企业版 → 社区版;残留 authMode=intellect-enterprise 同样无效', () => {
    const store = harnessStore([enterpriseBackend, ragBackend]);
    expect(resolveAuthMode(tenant('rag'), store)).toBe('intellect-community');
    const stale = {
      ...tenant('rag'),
      authMode: 'intellect-enterprise',
    } as BffTenant;
    expect(resolveAuthMode(stale, store)).toBe('intellect-community');
  });

  it('认证模式只跟绑定走:切换主后端后自动跟随(管理页 switch 路径)', () => {
    const store = harnessStore([enterpriseBackend, ragBackend]);
    expect(resolveAuthMode(tenant('gw'), store)).toBe('intellect-enterprise');
    expect(resolveAuthMode(tenant('rag'), store)).toBe('intellect-community');
  });

  it('主后端 token 未就绪时按配置里的类型推导(listConfigs 优先)', () => {
    const { adminToken: _token, ...ragConfig } = ragBackend;
    // 只有企业后端就绪;rag 的配置仍在
    const store = harnessStore(
      [enterpriseBackend],
      [configOf(enterpriseBackend), ragConfig],
    );
    expect(resolveAuthMode(tenant('rag'), store)).toBe('intellect-community');
  });

  it('未实现 listConfigs 时回落已就绪后端', () => {
    const store = harnessStore([enterpriseBackend]);
    expect(resolveAuthMode(tenant('gw'), store)).toBe('intellect-enterprise');
  });

  it('listConfigs 为空数组时回落已就绪后端(与 backend-store 口径一致)', () => {
    const store = harnessStore([enterpriseBackend], []);
    expect(resolveAuthMode(tenant('gw'), store)).toBe('intellect-enterprise');
  });

  it('租户或主后端解析不到 → 缺省 intellect-community(向后兼容)', () => {
    expect(resolveAuthMode(undefined, harnessStore([enterpriseBackend]))).toBe(
      DEFAULT_AUTH_MODE,
    );
    expect(
      resolveAuthMode(tenant('missing'), harnessStore([enterpriseBackend])),
    ).toBe(DEFAULT_AUTH_MODE);
    expect(resolveAuthMode(tenant('gw'), undefined)).toBe(DEFAULT_AUTH_MODE);
  });
});
