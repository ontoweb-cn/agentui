// N1/N3(2026-12-04): 共享基址与 Cookie Secure 判定单测。
//
// 覆盖两类回归：
// 1) 子路径实例（/tgc）的回调路径前缀推导与 BFF 公开基址拼接（N3 联检基址错位）；
// 2) Cookie Secure 不再仅依赖 NODE_ENV（镜像未设该变量导致生产非 Secure，N1）。

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BFF_API_BASE_PATH,
  BFF_OAUTH_CALLBACK_PATH,
  resolveBffPublicBase,
  resolveFrontendBasePath,
  resolveFrontendBaseUrl,
  resolveFrontendHomePath,
  resolvePublicOrigin,
  resolveRouterHomePath,
  shouldUseSecureCookie,
} from './frontend-base';

const ENV_KEYS = [
  'BFF_FRONTEND_BASE_PATH',
  'BFF_OAUTH_REDIRECT_URI',
  'BFF_OAUTH_FRONTEND_HOME',
  'BFF_COOKIE_SECURE',
  'NODE_ENV',
];

function clearEnv() {
  for (const k of ENV_KEYS) vi.stubEnv(k, '');
}

const ctx = (headers: Record<string, string> = {}, url = 'http://127.0.0.1:9390/x') => ({
  req: {
    url,
    header: (name: string) => headers[name] ?? headers[name.toLowerCase()],
  },
});

beforeEach(() => {
  clearEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('常量与路径契约', () => {
  it('BFF_API_BASE_PATH 与回调路径保持既有契约（IdP 白名单登记值）', () => {
    expect(BFF_API_BASE_PATH).toBe('/api/bff');
    expect(BFF_OAUTH_CALLBACK_PATH).toBe('/api/bff/auth/oauth/callback');
  });
});

describe('resolveFrontendBasePath', () => {
  it('BFF_FRONTEND_BASE_PATH 优先并去尾斜杠', () => {
    vi.stubEnv('BFF_FRONTEND_BASE_PATH', '/tgc/');
    expect(resolveFrontendBasePath()).toBe('/tgc');
  });

  it('未设时从回调 URL 反推前缀', () => {
    vi.stubEnv('BFF_OAUTH_REDIRECT_URI', 'https://ai.wust.edu.cn/tgc/api/bff/auth/oauth/callback');
    expect(resolveFrontendBasePath()).toBe('/tgc');
  });

  it('根路径部署返回空串', () => {
    expect(resolveFrontendBasePath()).toBe('');
  });

  it('非法值（不以 / 开头或含换行）被忽略', () => {
    vi.stubEnv('BFF_FRONTEND_BASE_PATH', 'tgc');
    expect(resolveFrontendBasePath()).toBe('');
    vi.stubEnv('BFF_FRONTEND_BASE_PATH', '/tgc\nx');
    expect(resolveFrontendBasePath()).toBe('');
  });
});

describe('resolveBffPublicBase（N3：联检必须打到子路径实例）', () => {
  it('子路径实例拼成 origin + /tgc + /api/bff', () => {
    vi.stubEnv('BFF_FRONTEND_BASE_PATH', '/tgc');
    expect(resolveBffPublicBase('https://ai.wust.edu.cn')).toBe(
      'https://ai.wust.edu.cn/tgc/api/bff',
    );
  });

  it('根路径实例不带前缀', () => {
    expect(resolveBffPublicBase('https://ai.wust.edu.cn')).toBe(
      'https://ai.wust.edu.cn/api/bff',
    );
  });

  it('publicOrigin 带路径时只取 origin，避免双前缀', () => {
    vi.stubEnv('BFF_FRONTEND_BASE_PATH', '/tgc');
    expect(resolveBffPublicBase('https://ai.wust.edu.cn/tgc')).toBe(
      'https://ai.wust.edu.cn/tgc/api/bff',
    );
  });

  it('空输入返回空串（调用方据此跳过联检）', () => {
    expect(resolveBffPublicBase('')).toBe('');
    expect(resolveBffPublicBase('   ')).toBe('');
  });
});

describe('resolveFrontendBaseUrl / HomePath / RouterHomePath', () => {
  it('优先用回调 URL 的 origin + 前缀（避免 dev 代理端口不一致）', () => {
    vi.stubEnv('BFF_OAUTH_REDIRECT_URI', 'https://ai.wust.edu.cn/tgc/api/bff/auth/oauth/callback');
    expect(resolveFrontendBaseUrl(ctx())).toBe('https://ai.wust.edu.cn/tgc');
  });

  it('无回调 URL 时按转发头推导', () => {
    vi.stubEnv('BFF_FRONTEND_BASE_PATH', '/tgc');
    expect(resolveFrontendBaseUrl(ctx({ 'x-forwarded-proto': 'https', 'x-forwarded-host': 'ai.wust.edu.cn' })))
      .toBe('https://ai.wust.edu.cn/tgc');
  });

  it('home 缺省为 base + /', () => {
    vi.stubEnv('BFF_FRONTEND_BASE_PATH', '/tgc');
    expect(resolveFrontendHomePath()).toBe('/tgc/');
  });

  it('routerHomePath 去掉子路径前缀（react-router basename 语义）', () => {
    vi.stubEnv('BFF_FRONTEND_BASE_PATH', '/tgc');
    vi.stubEnv('BFF_OAUTH_FRONTEND_HOME', '/tgc/aihub/dev');
    expect(resolveRouterHomePath()).toBe('/aihub/dev');
  });

  it('根路径实例 routerHomePath = home', () => {
    vi.stubEnv('BFF_OAUTH_FRONTEND_HOME', '/aihub/dev');
    expect(resolveRouterHomePath()).toBe('/aihub/dev');
  });
});

describe('resolvePublicOrigin', () => {
  it('多级代理取第一跳', () => {
    expect(
      resolvePublicOrigin(
        ctx({ 'x-forwarded-proto': 'https,http', 'x-forwarded-host': 'a.test,b.test' }),
      ),
    ).toBe('https://a.test');
  });

  it('无转发头回落请求自身 proto/host（Host 头优先于 URL host）', () => {
    // 有 Host 头：取 Host（含端口，若头里带了的话）
    expect(resolvePublicOrigin(ctx({ Host: 'b.test:9390' }, 'http://b.test/x'))).toBe(
      'http://b.test:9390',
    );
    // 无 Host 头：回落 URL 的 host
    expect(resolvePublicOrigin(ctx({}, 'http://b.test:9390/x'))).toBe('http://b.test:9390');
  });
});

describe('shouldUseSecureCookie（N1）', () => {
  it('镜像未设 NODE_ENV 且配了 https 回调 → Secure', () => {
    vi.stubEnv('BFF_OAUTH_REDIRECT_URI', 'https://ai.wust.edu.cn/tgc/api/bff/auth/oauth/callback');
    expect(shouldUseSecureCookie()).toBe(true);
  });

  it('http 回调且非 production → 不 Secure（本地开发）', () => {
    vi.stubEnv('BFF_OAUTH_REDIRECT_URI', 'http://localhost:9391/api/bff/auth/oauth/callback');
    expect(shouldUseSecureCookie()).toBe(false);
  });

  it('显式 BFF_COOKIE_SECURE 优先于推导', () => {
    vi.stubEnv('BFF_OAUTH_REDIRECT_URI', 'https://ai.wust.edu.cn/x/api/bff/auth/oauth/callback');
    vi.stubEnv('BFF_COOKIE_SECURE', 'false');
    expect(shouldUseSecureCookie()).toBe(false);
    vi.stubEnv('BFF_COOKIE_SECURE', 'true');
    expect(shouldUseSecureCookie()).toBe(true);
  });

  it('NODE_ENV=production 仍作兜底（保持旧口径）', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(shouldUseSecureCookie()).toBe(true);
  });

  it('非法回调 URL 不影响兜底判定', () => {
    vi.stubEnv('BFF_OAUTH_REDIRECT_URI', 'not-a-url');
    expect(shouldUseSecureCookie()).toBe(false);
  });
});
