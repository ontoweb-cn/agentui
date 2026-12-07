/**
 * app-owner 出网请求体的键名回归（防 `next-request` 的 snake_case 改写回潮）。
 *
 * 背景：本域后端契约是 camelCase（`baseUrl`/`agentId`/`memberId`），而
 * `@/utils/next-request` 的拦截器会把顶层键转 snake_case，曾导致「保存地址」
 * 静默失效与「探测」接口 400。客户端已改用 `tgcRequest`，本用例守住键名。
 */

import { probeAppOwner, saveAppOwner, setAppOwnerToken } from '../api';

const fetchMock = jest.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({
    ok: true,
    status: 200,
    text: async () =>
      JSON.stringify({ code: 'OK', message: 'success', data: {} }),
  });
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

function requestOf(index: number): { url: string; body: unknown } {
  const [url, init] = fetchMock.mock.calls[index] as [string, RequestInit];
  return {
    url,
    body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body,
  };
}

describe('app-owner 请求体键名', () => {
  it('保存地址与开关使用 camelCase', async () => {
    await saveAppOwner({
      baseUrl: 'http://kb.local',
      enabled: true,
      confirm: {
        a: { agentId: 'agent-a', memberId: 'member-a' },
        b: { agentId: 'agent-b', memberId: 'member-b' },
      },
    });

    const { url, body } = requestOf(0);
    expect(url).toContain('/api/v1/admin/app-owner');
    expect(body).toEqual({
      baseUrl: 'http://kb.local',
      enabled: true,
      confirm: {
        a: { agentId: 'agent-a', memberId: 'member-a' },
        b: { agentId: 'agent-b', memberId: 'member-b' },
      },
    });
  });

  it('单次探测使用 camelCase', async () => {
    await probeAppOwner({
      agentId: 'agent-a',
      memberId: 'member-a',
      baseUrl: 'http://kb.local',
    });

    const { url, body } = requestOf(0);
    expect(url).toContain('/api/v1/admin/app-owner/probe');
    expect(body).toEqual({
      agentId: 'agent-a',
      memberId: 'member-a',
      baseUrl: 'http://kb.local',
    });
  });

  it('凭证设置只在体内带 token / clear', async () => {
    await setAppOwnerToken('secret-token');
    expect(requestOf(0).body).toEqual({ token: 'secret-token' });

    await setAppOwnerToken('', true);
    expect(requestOf(1).body).toEqual({ clear: true });
  });
});
