import { KgApiError, getServiceStatus, requestKg } from '../client';

const originalFetch = global.fetch;

function mockFetch(response: {
  ok: boolean;
  status: number;
  statusText?: string;
  text: () => Promise<string>;
}) {
  const fetchMock = jest.fn().mockResolvedValue(response);
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
  localStorage.clear();
});

describe('kg api client', () => {
  it('走 /api/bff/kg 代理并解包 Result.data', async () => {
    const fetchMock = mockFetch({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({ success: true, code: 'OK', data: { status: 'up' } }),
    });

    await expect(getServiceStatus()).resolves.toEqual({ status: 'up' });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/bff/kg/api/kgmcp/status',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('BFF 503 转为 KG_UNAVAILABLE 的 KgApiError', async () => {
    mockFetch({
      ok: false,
      status: 503,
      statusText: 'Service Unavailable',
      text: async () =>
        JSON.stringify({
          code: 503,
          error: 'KG_UNAVAILABLE',
          message: 'kg upstream is unreachable',
        }),
    });

    await expect(getServiceStatus()).rejects.toMatchObject({
      name: 'KgApiError',
      code: 'KG_UNAVAILABLE',
      status: 503,
    });
  });

  it('上游 success=false 也抛 KgApiError', async () => {
    mockFetch({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({ success: false, code: 'KG_DENIED', message: 'no' }),
    });

    await expect(requestKg('/api/taskcenter/context')).rejects.toBeInstanceOf(
      KgApiError,
    );
  });

  it('保留 localStorage Authorization 兜底', async () => {
    localStorage.setItem('Authorization', 'token-abc');
    const fetchMock = mockFetch({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ success: true, data: {} }),
    });

    await requestKg('/api/kgmcp/status');
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Headers).get('Authorization')).toBe('token-abc');
  });
});
