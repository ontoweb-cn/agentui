// D-T6-A01 回归：动态 admin 登录必须走 resolveRagBaseUrl（RULES 感知），
// 不得绕表硬编码 python 基址——python 退场后硬编码即断链。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn();

describe('rag-token-provider doLogin RULES 感知基址', () => {
  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockClear();
    vi.stubGlobal('fetch', fetchMock);
    process.env.INTELLECT_RAG_ADMIN_EMAIL = 'admin@example.com';
    process.env.INTELLECT_RAG_ADMIN_PASSWORD = 'secret';
    process.env.INTELLECT_RAG_URL = 'http://127.0.0.1:9380';
    fetchMock.mockResolvedValue(
      new Response('ok', {
        status: 200,
        headers: { Authorization: 'Bearer jwt-x' },
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.RAG_GO_RULES;
  });

  it('auth 在 RULES 表内时登录打 Go 上游', async () => {
    process.env.RAG_GO_RULES = '/api/v1/auth=http://127.0.0.1:9382';
    const { ragTokenProvider } = await import('./rag-token-provider');
    await ragTokenProvider.login();
    const called = fetchMock.mock.calls[0]?.[0] as string;
    expect(called).toBe('http://127.0.0.1:9382/api/v1/auth/login');
  });

  it('RULES 为空时回退 INTELLECT_RAG_URL', async () => {
    // vitest 会加载 bff/.env(本地 23 条),显式清空全部规则源才落到 INTELLECT_RAG_URL。
    process.env.RAG_GO_RULES = '';
    process.env.RAG_GO_PREFIXES = '';
    process.env.RAG_GO_UPSTREAM = '';
    const { ragTokenProvider } = await import('./rag-token-provider');
    await ragTokenProvider.login();
    const called = fetchMock.mock.calls[0]?.[0] as string;
    expect(called).toBe('http://127.0.0.1:9380/api/v1/auth/login');
  });
});
