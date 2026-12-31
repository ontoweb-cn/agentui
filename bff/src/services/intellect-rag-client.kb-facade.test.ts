import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { proxy, type ProxyRequest } from './intellect-rag-client';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const ORIGIN = 'http://intellect-rag.intellect.svc.cluster.local/intellect-kb';

function baseReq(over: Partial<ProxyRequest> = {}): ProxyRequest {
  return {
    method: 'GET',
    headers: new Headers(),
    query: '',
    intellectUserId: 'mem_alice',
    intellectRole: 'member',
    intellectTenantId: '00000000000000000000000000000000',
    sessionToken: 'imt_sess_1',
    ragBaseUrl: ORIGIN,
    ...over,
  };
}

describe('intellect-rag-client proxy — C9 Step 2 (gkbt /kb/platform leg)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.BFF_ENDPOINT_ALLOWED_HOSTS =
      'intellect-rag.intellect.svc.cluster.local,intellect-gateway.intellect.svc.cluster.local';
    process.env.BFF_RAG_SERVICE_TOKEN = 'svc-token';
    process.env.BFF_ENABLE_IMT_CANVAS_AGENTS = 'false';
    mockFetch.mockResolvedValue(
      new Response('{}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
  });

  afterEach(() => {
    delete process.env.BFF_ENDPOINT_ALLOWED_HOSTS;
    delete process.env.BFF_RAG_SERVICE_TOKEN;
  });

  it('kbFacadeToken 存在时走 /kb/platform/api/v1/* 且只带 gkbt，不自注入 X-Intellect-*', async () => {
    await proxy('agents/123', baseReq({ kbFacadeToken: 'gkbt_abc.sig' }));
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${ORIGIN}/kb/platform/api/v1/agents/123`);
    const headers = new Headers(init.headers as HeadersInit);
    expect(headers.get('Authorization')).toBe('Bearer gkbt_abc.sig');
    expect(headers.get('X-Intellect-User')).toBeNull();
    expect(headers.get('X-Intellect-Tenant')).toBeNull();
    expect(headers.get('X-Intellect-Service-Token')).toBeNull();
  });

  it('无 kbFacadeToken 时保持 Step 1 行为：/api/v1/* + X-Intellect-* + 服务令牌', async () => {
    await proxy('agents/123', baseReq());
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${ORIGIN}/api/v1/agents/123`);
    const headers = new Headers(init.headers as HeadersInit);
    expect(headers.get('X-Intellect-User')).toBe('mem_alice');
    expect(headers.get('X-Intellect-Tenant')).toBe(
      '00000000000000000000000000000000',
    );
    expect(headers.get('X-Intellect-Service-Token')).toBe('svc-token');
    expect(headers.get('Authorization')).toBe('Bearer imt_sess_1');
  });
});
