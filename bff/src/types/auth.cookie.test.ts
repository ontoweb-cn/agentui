// 2026-12-03 gap-audit P1-5：同域多实例（根门户 + /tgc）会话 Cookie 隔离。
// 这里用动态 import + env 注入验证解析函数行为；import 前必须清缓存
// （模块级常量在求值时读取 env）。
import { afterEach, describe, expect, it, vi } from 'vitest';

const loadFresh = async (env: Record<string, string | undefined>) => {
  const saved = { ...process.env };
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.resetModules();
  const mod = await import('./auth');
  return { mod, restore: () => { process.env = saved; } };
};

describe('AUTH_COOKIE_NAME / AUTH_COOKIE_PATH', () => {
  afterEach(() => {
    vi.resetModules();
  });

  it('缺省：imt_token + /', async () => {
    const { mod, restore } = await loadFresh({
      BFF_COOKIE_NAME: undefined,
      BFF_COOKIE_PATH: undefined,
    });
    try {
      expect(mod.AUTH_COOKIE_NAME).toBe('imt_token');
      expect(mod.AUTH_COOKIE_PATH).toBe('/');
    } finally {
      restore();
    }
  });

  it('子路径实例：名字与 path 都可隔离', async () => {
    const { mod, restore } = await loadFresh({
      BFF_COOKIE_NAME: 'imt_token_tgc',
      BFF_COOKIE_PATH: '/tgc',
    });
    try {
      expect(mod.AUTH_COOKIE_NAME).toBe('imt_token_tgc');
      expect(mod.AUTH_COOKIE_PATH).toBe('/tgc');
    } finally {
      restore();
    }
  });

  it('非法 cookie 名回退默认值（防注入 set-cookie 头）', async () => {
    const { mod, restore } = await loadFresh({
      BFF_COOKIE_NAME: 'bad name; path=/evil',
      BFF_COOKIE_PATH: 'no-leading-slash',
    });
    try {
      expect(mod.AUTH_COOKIE_NAME).toBe('imt_token');
      expect(mod.AUTH_COOKIE_PATH).toBe('/');
    } finally {
      restore();
    }
  });
});
