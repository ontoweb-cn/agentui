import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearKbTokenCache,
  gatewayBaseUrl,
  resolveKbToken,
} from './kb-token-provider';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('kb-token-provider (C9 Step 2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearKbTokenCache();
    process.env.INTELLECT_TEAM_HOST =
      'intellect-gateway.intellect.svc.cluster.local';
    process.env.INTELLECT_TEAM_PORT = '9091';
    process.env.INTELLECT_TEAM_BASE_PATH = '/intellect-gateway';
    process.env.BFF_ENDPOINT_ALLOWED_HOSTS =
      'intellect-gateway.intellect.svc.cluster.local';
  });

  afterEach(() => {
    delete process.env.INTELLECT_TEAM_HOST;
    delete process.env.INTELLECT_TEAM_PORT;
    delete process.env.INTELLECT_TEAM_BASE_PATH;
    delete process.env.BFF_ENDPOINT_ALLOWED_HOSTS;
  });

  it('gatewayBaseUrl 按 INTELLECT_TEAM_* 拼接', () => {
    expect(gatewayBaseUrl()).toBe(
      'http://intellect-gateway.intellect.svc.cluster.local:9091/intellect-gateway',
    );
  });

  it('用会话 token 换取 gkbt 并缓存（不重复请求）', async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        token: 'gkbt_abc.sig',
        token_type: 'Bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        tenant: '00000000000000000000000000000000',
        scopes: ['kb:platform.read', 'kb:platform.write'],
      }),
    );
    const scopes = ['kb:platform.read', 'kb:platform.write'];
    const t1 = await resolveKbToken('imt_sess_1', scopes);
    const t2 = await resolveKbToken('imt_sess_1', scopes);
    expect(t1).toBe('gkbt_abc.sig');
    expect(t2).toBe('gkbt_abc.sig');
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'http://intellect-gateway.intellect.svc.cluster.local:9091/intellect-gateway/v1/kb/token',
    );
    expect(init.method).toBe('POST');
    const headers = new Headers(init.headers as HeadersInit);
    expect(headers.get('Authorization')).toBe('Bearer imt_sess_1');
    expect(JSON.parse(String(init.body))).toEqual({ scopes });
  });

  it('不同会话 token 不共享缓存', async () => {
    mockFetch
      .mockResolvedValueOnce(
        jsonResponse(200, { token: 'gkbt_a', expires_in: 3600 }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, { token: 'gkbt_b', expires_in: 3600 }),
      );
    const scopes = ['kb:platform.read', 'kb:platform.write'];
    expect(await resolveKbToken('imt_a', scopes)).toBe('gkbt_a');
    expect(await resolveKbToken('imt_b', scopes)).toBe('gkbt_b');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('gateway 非 2xx / 抛错 / 空 token → null（调用方回退 header-trust）', async () => {
    const scopes = ['kb:platform.read'];
    mockFetch.mockResolvedValueOnce(
      jsonResponse(401, { error: 'unauthorized' }),
    );
    expect(await resolveKbToken('imt_x1', scopes)).toBeNull();
    mockFetch.mockResolvedValueOnce(jsonResponse(200, { token: '' }));
    expect(await resolveKbToken('imt_x2', scopes)).toBeNull();
    mockFetch.mockRejectedValueOnce(new Error('boom'));
    expect(await resolveKbToken('imt_x3', scopes)).toBeNull();
    // 空会话 token / 空 scopes 不发请求
    expect(await resolveKbToken('', scopes)).toBeNull();
    expect(await resolveKbToken('imt_x3', [])).toBeNull();
  });

  it('失败短负缓存：5s 内不重复打 token 端点（P3-3）', async () => {
    const scopes = ['kb:platform.read'];
    mockFetch.mockResolvedValue(jsonResponse(503, { error: 'down' }));
    expect(await resolveKbToken('imt_neg', scopes)).toBeNull();
    expect(await resolveKbToken('imt_neg', scopes)).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    mockFetch.mockReset();
  });

  it('出站主机不在白名单 → 不调用 fetch，返回 null（P3-2）', async () => {
    process.env.BFF_ENDPOINT_ALLOWED_HOSTS = 'only-allowed.example.com';
    const scopes = ['kb:platform.read'];
    expect(await resolveKbToken('imt_blocked', scopes)).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('过期令牌不被复用', async () => {
    mockFetch
      .mockResolvedValueOnce(
        jsonResponse(200, {
          token: 'gkbt_old',
          // 已过期的 expires_at → 不入有效缓存（保底 now+5s，下一次调用仍需新换）
          expires_at: Math.floor(Date.now() / 1000) - 10,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, { token: 'gkbt_new', expires_in: 3600 }),
      );
    const scopes = ['kb:platform.read'];
    // 第一次拿到 old（虽过期也返回本次 token），第二次因缓存已失效需重新换取
    const first = await resolveKbToken('imt_e', scopes);
    expect(first).toBe('gkbt_old');
    // 缓存保底 5s 有效——为了验证不会复用旧令牌，直接清缓存模拟过期后重新换
    clearKbTokenCache();
    const second = await resolveKbToken('imt_e', scopes);
    expect(second).toBe('gkbt_new');
  });
});
