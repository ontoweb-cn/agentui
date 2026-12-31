import { afterEach, describe, expect, it } from 'vitest';
import {
  isBffKbFacadeEnabled,
  isKbPlatformPath,
  KB_PLATFORM_PREFIXES,
} from './kb-facade';

describe('kb-facade (C9 Step 2 utils)', () => {
  afterEach(() => {
    delete process.env.BFF_KB_FACADE;
  });

  it('flag 默认关闭，1/true/yes/on 开启', () => {
    expect(isBffKbFacadeEnabled()).toBe(false);
    for (const v of ['1', 'true', 'TRUE', 'yes', 'on']) {
      process.env.BFF_KB_FACADE = v;
      expect(isBffKbFacadeEnabled()).toBe(true);
    }
    process.env.BFF_KB_FACADE = '0';
    expect(isBffKbFacadeEnabled()).toBe(false);
  });

  it('platform 业务前缀判定（与门面 kbPlatformPathRegex 同源）', () => {
    expect([...KB_PLATFORM_PREFIXES]).toEqual([
      'agents',
      'agentbots',
      'memories',
      'messages',
      'searches',
      'tenants',
      'mcp',
    ]);
    expect(isKbPlatformPath('agents')).toBe(true);
    expect(isKbPlatformPath('agents/123/sessions')).toBe(true);
    expect(isKbPlatformPath('memories?page=1')).toBe(true);
    expect(isKbPlatformPath('tenants')).toBe(true);
    // 非 platform 前缀（rag 数据面/模型管理/系统）→ 不走 /kb/platform 腿
    expect(isKbPlatformPath('datasets')).toBe(false);
    expect(isKbPlatformPath('providers')).toBe(false);
    expect(isKbPlatformPath('system/version')).toBe(false);
    expect(isKbPlatformPath('')).toBe(false);
    expect(isKbPlatformPath('agentsx')).toBe(false);
  });
});
