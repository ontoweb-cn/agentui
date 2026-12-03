// N3(2026-12-04): wizard 保存后联合验证的**基址**回归。
//
// 缺陷：联检原先按 `${publicOrigin}/api/bff/auth/...` 探测自身 BFF。子路径实例
// （/tgc）真实 BFF 在 `${publicOrigin}/tgc/api/bff/...`，于是打到根门户：
// 渠道恒空 → 误判 fail；根门户 sso_disabled 的 302 / callback 400 → 误判 pass。
//
// 这里不校验探测结论（网络层），只锁「打出去的 URL」——这是缺陷的根因所在。

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const safeFetchMock = vi.fn();

vi.mock('./ssrf-guard', () => ({
  safeFetch: (...args: unknown[]) => safeFetchMock(...args),
  SSRF_PRIVATE_IP_HINT: 'hint',
}));

import { verifySsoLoginFlow } from './enterprise-sso-check';

function okJson(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  safeFetchMock.mockReset();
  safeFetchMock.mockImplementation(async (url: string) => {
    if (url.endsWith('/auth/login/channels')) {
      return okJson({ code: 0, message: 'success', data: [{ channel: 'wust-sso' }] });
    }
    if (url.endsWith('/auth/oauth/callback')) {
      return okJson({ code: 400, message: 'Missing code or state' }, 400);
    }
    // 登录跳转：返回 302 但**目标是 ssoError**（模拟打错门户的那类误导响应）
    return new Response(null, {
      status: 302,
      headers: { location: 'https://ai.wust.edu.cn/tgc/login-next?ssoError=sso_disabled' },
    });
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('verifySsoLoginFlow 的探测基址（N3）', () => {
  it('子路径实例：三个探测都打到 /tgc/api/bff（不是根 /api/bff）', async () => {
    vi.stubEnv('BFF_FRONTEND_BASE_PATH', '/tgc');
    await verifySsoLoginFlow('https://ai.wust.edu.cn', '');
    const urls = safeFetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls).toContain('https://ai.wust.edu.cn/tgc/api/bff/auth/login/channels');
    expect(urls).toContain('https://ai.wust.edu.cn/tgc/api/bff/auth/oauth/callback');
    expect(
      urls.some((u) => u.startsWith('https://ai.wust.edu.cn/tgc/api/bff/auth/login/')),
    ).toBe(true);
    for (const u of urls) {
      expect(u.startsWith('https://ai.wust.edu.cn/tgc/api/bff/')).toBe(true);
    }
  });

  it('根路径实例仍打 /api/bff（既有行为不变）', async () => {
    await verifySsoLoginFlow('https://ai.wust.edu.cn', '');
    const urls = safeFetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls).toContain('https://ai.wust.edu.cn/api/bff/auth/login/channels');
    for (const u of urls) {
      expect(u.startsWith('https://ai.wust.edu.cn/api/bff/')).toBe(true);
    }
  });

  it('publicOrigin 带路径时只取 origin，不会出现 /tgc/tgc', async () => {
    vi.stubEnv('BFF_FRONTEND_BASE_PATH', '/tgc');
    await verifySsoLoginFlow('https://ai.wust.edu.cn/tgc', '');
    const urls = safeFetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes('/tgc/tgc/'))).toBe(false);
    expect(urls).toContain('https://ai.wust.edu.cn/tgc/api/bff/auth/login/channels');
  });

  it('渠道非空时判 pass，并取首个渠道做登录跳转', async () => {
    vi.stubEnv('BFF_FRONTEND_BASE_PATH', '/tgc');
    const checks = await verifySsoLoginFlow('https://ai.wust.edu.cn', '');
    const channels = checks.find((c) => c.id === 'channels');
    expect(channels?.status).toBe('pass');
    const login = checks.find((c) => c.id === 'login_redirect');
    expect(login?.status).toBe('pass');
    const called = safeFetchMock.mock.calls.map((c) => String(c[0]));
    expect(called).toContain('https://ai.wust.edu.cn/tgc/api/bff/auth/login/wust-sso?probe=1');
  });

  it('非法 publicOrigin 时全部 skip，不发任何请求', async () => {
    const checks = await verifySsoLoginFlow('not-a-url', '');
    expect(checks.every((c) => c.status === 'skip')).toBe(true);
    expect(safeFetchMock).not.toHaveBeenCalled();
  });

  it('渠道为空时 login_redirect 判 skip（没有可用渠道）', async () => {
    safeFetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/auth/login/channels')) {
        return okJson({ code: 0, message: 'success', data: [] });
      }
      return okJson({ code: 400, message: 'Missing code or state' }, 400);
    });
    vi.stubEnv('BFF_FRONTEND_BASE_PATH', '/tgc');
    const checks = await verifySsoLoginFlow('https://ai.wust.edu.cn', '');
    expect(checks.find((c) => c.id === 'channels')?.status).toBe('fail');
    expect(checks.find((c) => c.id === 'login_redirect')?.status).toBe('skip');
  });
});
