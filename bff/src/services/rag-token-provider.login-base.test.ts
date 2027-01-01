// D-T6-A01 回归：动态 admin 登录必须走 resolveRagBaseUrl（统一单上游），
// 不得绕表硬编码基址——RAG_GO_RULES 退役后统一认 INTELLECT_RAG_URL。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn();

describe('rag-token-provider doLogin 基址（INTELLECT_RAG_URL）', () => {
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

  it('登录打 INTELLECT_RAG_URL（生产=kb-app 门面）', async () => {
    process.env.INTELLECT_RAG_URL = 'http://127.0.0.1:9382';
    const { ragTokenProvider } = await import('./rag-token-provider');
    await ragTokenProvider.login();
    const called = fetchMock.mock.calls[0]?.[0] as string;
    expect(called).toBe('http://127.0.0.1:9382/api/v1/auth/login');
  });

  it('RAG_GO_RULES 残留被忽略（仍打 INTELLECT_RAG_URL）', async () => {
    process.env.RAG_GO_RULES = '/api/v1/auth=http://127.0.0.1:9999';
    const { ragTokenProvider } = await import('./rag-token-provider');
    await ragTokenProvider.login();
    const called = fetchMock.mock.calls[0]?.[0] as string;
    expect(called).toBe('http://127.0.0.1:9380/api/v1/auth/login');
  });
});
