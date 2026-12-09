// 配置中心 P1:解析层单测(方案 §15.2 显式 env 判定 + 优先级 + 水合)。
// 硬验收 A11:无 UI 值时解析结果与既有 env 行为完全一致。

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  isExplicitEnv,
  isRuntimeParamAllowed,
  resolveAistackSettings,
  hydrateSystemServiceSecrets,
  setUiSecret,
  clearUiSecret,
  __resetUiSecretsForTest,
} from './system-services-resolve';
import { JSONFileSystemServicesStore } from './system-services-store';

describe('system-services-resolve', () => {
  let dir: string;
  let store: JSONFileSystemServicesStore;

  beforeEach(() => {
    __resetUiSecretsForTest();
    dir = mkdtempSync(join(tmpdir(), 'ss-resolve-'));
    store = new JSONFileSystemServicesStore(join(dir, 'system-services.json'));
    store.load();
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('isExplicitEnv:非空才算显式;空串/undefined 为隐式', () => {
    expect(isExplicitEnv(undefined)).toBe(false);
    expect(isExplicitEnv('')).toBe(false);
    expect(isExplicitEnv('   ')).toBe(false);
    expect(isExplicitEnv('http://x')).toBe(true);
  });

  it('runtimeParams 白名单:P1 仅 aistack.enabled', () => {
    expect(isRuntimeParamAllowed('aistack', 'enabled')).toBe(true);
    expect(isRuntimeParamAllowed('aistack', 'apiKey')).toBe(false);
    expect(isRuntimeParamAllowed('team', 'enabled')).toBe(false);
  });

  it('A11:env 与 UI 均未配置时,全部为 default 且值为空', () => {
    const r = resolveAistackSettings({}, store);
    expect(r.baseUrl).toEqual({ value: '', source: 'default' });
    expect(r.apiKey).toEqual({ value: '', source: 'default' });
    expect(r.enabled).toEqual({ value: 'false', source: 'default' });
  });

  it('env 显式 > UI > 默认(baseUrl)', async () => {
    await store.update('aistack', { baseUrl: 'https://ui.example' });
    // env 未设置 → UI 接管
    expect(resolveAistackSettings({}, store).baseUrl).toEqual({
      value: 'https://ui.example',
      source: 'ui',
    });
    // env 显式 → 覆盖 UI
    expect(
      resolveAistackSettings(
        { AISTACK_BASE_URL: 'https://env.example' },
        store,
      ).baseUrl,
    ).toEqual({ value: 'https://env.example', source: 'env' });
    // env 空串 = 隐式 → UI 接管
    expect(
      resolveAistackSettings({ AISTACK_BASE_URL: '  ' }, store).baseUrl,
    ).toEqual({ value: 'https://ui.example', source: 'ui' });
  });

  it('enabled:env 字面 true 显式生效;UI 走 runtimeParams.enabled', async () => {
    await store.update('aistack', { runtimeParams: { enabled: 'true' } });
    expect(resolveAistackSettings({}, store).enabled).toEqual({
      value: 'true',
      source: 'ui',
    });
    expect(
      resolveAistackSettings({ AISTACK_ENABLED: 'false' }, store).enabled,
    ).toEqual({ value: 'false', source: 'env' });
  });

  it('密钥:vault 镜像作为 UI 值,env 显式时优先', () => {
    setUiSecret('aistack', 'sk-ui-key');
    expect(resolveAistackSettings({}, store).apiKey).toEqual({
      value: 'sk-ui-key',
      source: 'ui',
    });
    expect(
      resolveAistackSettings({ AISTACK_API_KEY: 'sk-env-key' }, store).apiKey,
    ).toEqual({ value: 'sk-env-key', source: 'env' });
    clearUiSecret('aistack');
    expect(resolveAistackSettings({}, store).apiKey.source).toBe('default');
  });

  it('hydrate:从 vault 读回 bearer 凭据填充镜像;失败按未配置', async () => {
    const vault = {
      getCredentials: async (ref: string) =>
        ref.endsWith('aistack')
          ? { kind: 'bearer-token' as const, token: 'sk-hydrated' }
          : null,
    };
    await store.update('aistack', {
      secretRef: 'system-service:aistack',
    });
    const count = await hydrateSystemServiceSecrets(vault, store);
    expect(count).toBe(1);
    expect(resolveAistackSettings({}, store).apiKey).toEqual({
      value: 'sk-hydrated',
      source: 'ui',
    });
  });
});
