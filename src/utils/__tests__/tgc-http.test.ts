/**
 * 共用请求层单测（评审 P3 整改配套）：ABORTED/TIMEOUT/NETWORK 三态区分与
 * BAD_ENVELOPE 契约保护。fetch 用 jest.fn 直接打桩，不发起真实网络。
 */

import { requestEnvelope, TGC_API_TIMEOUT_MS } from '@/utils/tgc-http';

class FakeApiError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(message: string, code: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const makeError = (message: string, code: string, status: number) =>
  new FakeApiError(message, code, status);

// jsdom 无 Response 构造器：requestEnvelope 只消费 ok/status/text，给最小 stub 即可
const jsonResponse = (body: unknown, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  } as Response);

// 模拟真实 fetch 对 abort 的行为：signal 一旦 abort 即以 AbortError reject
const hangingFetchAborting = () =>
  jest.fn(
    (_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        const rejectAbort = () => {
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          reject(err);
        };
        // 真实 fetch 语义：signal 已 abort 时同步拒绝；否则监听 abort 事件
        if (init?.signal?.aborted) rejectAbort();
        else init?.signal?.addEventListener('abort', rejectAbort);
      }),
  );

beforeEach(() => {
  (global.fetch as jest.Mock) = jest.fn();
});

describe('requestEnvelope（共用请求层）', () => {
  it('网络层失败（fetch 抛 TypeError）归一为 NETWORK，不透传英文原文', async () => {
    (global.fetch as jest.Mock).mockRejectedValue(
      new TypeError('Failed to fetch'),
    );
    await expect(requestEnvelope('/x', {}, makeError)).rejects.toMatchObject({
      code: 'NETWORK',
      message: '网络异常，请重试',
    });
  });

  it('调用方取消 → ABORTED（区别于超时），调用方据此静默', async () => {
    (global.fetch as jest.Mock).mockImplementation(hangingFetchAborting());
    const controller = new AbortController();
    controller.abort();
    await expect(
      requestEnvelope('/x', { signal: controller.signal }, makeError),
    ).rejects.toMatchObject({ code: 'ABORTED' });
  });

  it('信封缺 data → BAD_ENVELOPE，不再以 {} 掩盖', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(jsonResponse({ code: 'OK' }));
    await expect(requestEnvelope('/x', {}, makeError)).rejects.toMatchObject({
      code: 'BAD_ENVELOPE',
    });
  });

  it(`超时（预算 ${TGC_API_TIMEOUT_MS}ms 语义）→ TIMEOUT 504，区别于取消`, async () => {
    (global.fetch as jest.Mock).mockImplementation(hangingFetchAborting());
    await expect(
      requestEnvelope('/x', {}, makeError, 1), // 1ms 预算触发超时分支
    ).rejects.toMatchObject({ code: 'TIMEOUT', status: 504 });
  });

  it('成功路径返回信封 data', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      jsonResponse({ code: 'OK', data: { items: [1, 2] } }),
    );
    await expect(
      requestEnvelope<{ items: number[] }>('/x', {}, makeError),
    ).resolves.toEqual({
      items: [1, 2],
    });
  });
});
