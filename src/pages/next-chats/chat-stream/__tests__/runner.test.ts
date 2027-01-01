/**
 * gateway-stream runner 测试(F-CSI-02):
 * - 模块级 reader 直接写 store(不依赖 React 挂载)
 * - run_started → sessionStorage runId → 完成清理
 * - recoverGatewayRun:active-run 探测、resume 事件流、failed 终态
 */
jest.mock('@/utils/authorization-util', () => ({
  __esModule: true,
  getAuthorization: () => 'Bearer test-token',
  default: {},
}));

jest.mock('sonner', () => ({
  toast: { error: jest.fn(), success: jest.fn(), info: jest.fn() },
}));

jest.mock('@/utils/api', () => ({
  __esModule: true,
  default: {
    agentChatCompletion: '/api/bff/agents/chat/completions',
    agentRunEvents: (agentId: string, runId: string) =>
      `/api/bff/agents/${agentId}/runs/${runId}/events`,
    agentRunStatus: (agentId: string, runId: string) =>
      `/api/bff/agents/${agentId}/runs/${runId}`,
    agentSessionActiveRun: (agentId: string, sessionId: string) =>
      `/api/bff/agents/${agentId}/sessions/${sessionId}/active-run`,
    // gateway-chat-service 模块加载时会解构这些字段构造方法表
    createAgentSession: () => '/api/bff/agents/x/sessions',
    fetchAgentSessions: () => '/api/bff/agents/x/sessions',
    fetchAgentSessionById: () => '/api/bff/agents/x/sessions/y',
    deleteAgentSession: () => '/api/bff/agents/x/sessions/y',
    patchAgentSession: () => '/api/bff/agents/x/sessions/y',
    fetchAgentSessionMessages: () => '/api/bff/agents/x/sessions/y/messages',
    fetchExternalChatSessionInfo: () =>
      '/api/bff/agents/x/sessions/y/external-info',
  },
}));

import { toast } from 'sonner';
import { recoverGatewayRun, runGatewayStream } from '../runner';
import {
  __resetGatewayStreamStoreForTest,
  getGatewayStreamState,
  loadActiveRunId,
  resetGatewayStreamState,
  saveActiveRunId,
} from '../store';

const encoder = new TextEncoder();

function frame(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

function sseFrameResponse(frames: string[]): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const f of frames) controller.enqueue(encoder.encode(f));
      controller.close();
    },
  });
  return {
    status: 200,
    ok: true,
    body: stream,
    json: () => Promise.reject(new Error('not json')),
    text: () => Promise.resolve(''),
    clone: () => ({
      json: () => Promise.reject(new Error('not json')),
    }),
  } as unknown as Response;
}

function jsonResponse(body: unknown, status = 200): Response {
  const text = JSON.stringify(body);
  return {
    status,
    ok: status >= 200 && status < 300,
    body: null,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(text),
    clone: () => ({
      json: () => Promise.resolve(body),
    }),
  } as unknown as Response;
}

describe('runGatewayStream — 模块级流式消费', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    __resetGatewayStreamStoreForTest();
    sessionStorage.clear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('reader 在模块层消费:run_started/工具/正文/usage/终态全部写入 store,完成后清理 runId 存储', async () => {
    let streamController!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        streamController = controller;
      },
    });
    global.fetch = jest.fn().mockResolvedValueOnce({
      status: 200,
      ok: true,
      body: stream,
      json: () => Promise.reject(new Error('not json')),
      text: () => Promise.resolve(''),
      clone: () => ({ json: () => Promise.reject(new Error('not json')) }),
    } as unknown as Response);

    const promise = runGatewayStream({
      url: '/api/bff/agents/chat/completions',
      body: { session_id: 'sess-run', content: 'hi', agent_id: 'chat' },
      sessionId: 'sess-run',
    });

    // 同步:流已进入 streaming(不依赖组件挂载)
    expect(getGatewayStreamState('sess-run').status).toBe('streaming');

    streamController.enqueue(
      encoder.encode(
        frame({
          event: 'run_started',
          data: { run_id: 'run-1', session_id: 'sess-run' },
        }),
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getGatewayStreamState('sess-run').runId).toBe('run-1');
    expect(loadActiveRunId('sess-run')).toBe('run-1');

    const frames = [
      frame({
        event: 'message',
        data: { content: '思考一下', answer: '思考一下', start_to_think: true },
      }),
      frame({ event: 'message', data: { content: '你', answer: '你' } }),
      frame({
        event: 'tool_start',
        data: {
          tool_name: 'search_knowledge',
          tool_call_id: 'call-1',
          args: { q: 'x' },
        },
      }),
      frame({
        event: 'tool_progress',
        data: {
          tool_name: 'search_knowledge',
          tool_call_id: 'call-1',
          content: 'working...',
        },
      }),
      frame({
        event: 'tool_complete',
        data: { tool_call_id: 'call-1', result: 'ok' },
      }),
      frame({ event: 'message', data: { content: '好', answer: '好' } }),
      frame({
        event: 'message_end',
        data: { usage: { promptTokens: 3, completionTokens: 2 } },
      }),
      frame({ event: 'workflow_finished', data: true }),
    ];
    for (const f of frames) streamController.enqueue(encoder.encode(f));
    streamController.close();

    const result = await promise;
    expect(result?.response.status).toBe(200);

    const state = getGatewayStreamState('sess-run');
    expect(state.status).toBe('completed');
    expect(state.runId).toBe('run-1');
    expect(state.answer).toBe('你好');
    expect(state.reasoning).toBe('思考一下');
    expect(state.usage).toEqual({ promptTokens: 3, completionTokens: 2 });
    expect(state.toolCalls).toHaveLength(1);
    expect(state.toolCalls[0]).toMatchObject({
      toolCallId: 'call-1',
      toolName: 'search_knowledge',
      status: 'completed',
      result: 'ok',
      preview: 'working...',
    });
    // 终态后清理刷新恢复用的 runId 存储
    expect(loadActiveRunId('sess-run')).toBeNull();
  });

  it('流式状态在 runGatewayStream 完成后仍保留在模块 store(供重挂合并)', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce(
      sseFrameResponse([
        frame({
          event: 'run_started',
          data: { run_id: 'run-keep', session_id: 'sess-keep' },
        }),
        frame({ event: 'message', data: { content: '保持', answer: '保持' } }),
        frame({ event: 'workflow_finished', data: true }),
      ]),
    );
    await runGatewayStream({
      url: '/api/bff/agents/chat/completions',
      body: { session_id: 'sess-keep', content: 'q', agent_id: 'chat' },
      sessionId: 'sess-keep',
    });
    const snapshot = getGatewayStreamState('sess-keep');
    expect(snapshot.status).toBe('completed');
    expect(snapshot.answer).toBe('保持');
  });

  it('fetch 失败 → status error 且正文写入错误提示', async () => {
    global.fetch = jest.fn().mockRejectedValueOnce(new Error('network down'));
    await runGatewayStream({
      url: '/api/bff/agents/chat/completions',
      body: { session_id: 'sess-err', content: 'q', agent_id: 'chat' },
      sessionId: 'sess-err',
    });
    const state = getGatewayStreamState('sess-err');
    expect(state.status).toBe('error');
    expect(state.error).toBe('network down');
    expect(state.answer).toBe('**ERROR**: network down');
  });
});

describe('recoverGatewayRun — 刷新恢复', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    __resetGatewayStreamStoreForTest();
    sessionStorage.clear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('无 runId 且 active-run=false → 返回 false,不发后续请求', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse({ active: false }));
    global.fetch = fetchMock;
    expect(await recoverGatewayRun('sess-none', 'chat')).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getGatewayStreamState('sess-none').status).toBe('idle');
  });

  it('active-run 命中 running → 订阅 events 并消费到完成', async () => {
    const fetchMock = jest.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/active-run')) {
        return Promise.resolve(
          jsonResponse({ active: true, runId: 'run-r', status: 'running' }),
        );
      }
      if (url.includes('/runs/run-r/events')) {
        return Promise.resolve(
          sseFrameResponse([
            frame({
              event: 'message',
              data: { content: '恢复内容', answer: '恢复内容' },
            }),
            frame({ event: 'workflow_finished', data: true }),
          ]),
        );
      }
      return Promise.resolve(
        jsonResponse({
          run_id: 'run-r',
          status: 'running',
          session_id: 'sess-r',
        }),
      );
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    expect(await recoverGatewayRun('sess-r', 'chat')).toBe(true);
    const state = getGatewayStreamState('sess-r');
    expect(state.status).toBe('completed');
    expect(state.answer).toBe('恢复内容');
    // active-run → status → events 三次请求
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('sessionStorage runId 直查 status=failed → 置 error 态并清理 runId', async () => {
    saveActiveRunId('sess-f', 'run-f');
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ run_id: 'run-f', status: 'failed' }),
      );
    expect(await recoverGatewayRun('sess-f', 'chat')).toBe(false);
    const state = getGatewayStreamState('sess-f');
    expect(state.status).toBe('error');
    expect(state.answer).toContain('Run failed');
    expect(loadActiveRunId('sess-f')).toBeNull();
  });

  it('runId 查询 404 → 清理并返回 false', async () => {
    saveActiveRunId('sess-404', 'run-404');
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse({ message: 'not found' }, 404));
    expect(await recoverGatewayRun('sess-404', 'chat')).toBe(false);
    expect(loadActiveRunId('sess-404')).toBeNull();
  });

  it('模块 store 已在 streaming → 直接返回 true 不重复请求', async () => {
    resetGatewayStreamState('sess-busy', {
      status: 'streaming',
      runId: 'run-busy',
    });
    const fetchMock = jest.fn();
    global.fetch = fetchMock;
    expect(await recoverGatewayRun('sess-busy', 'chat')).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('recoverGatewayRun — 终态 onTerminal 刷新(P1 评审)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    __resetGatewayStreamStoreForTest();
    sessionStorage.clear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('终态 completed → onTerminal 被调用(即使 store 未经历 streaming/done 过渡)', async () => {
    saveActiveRunId('sess-done', 'run-done');
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ run_id: 'run-done', status: 'completed' }),
      );
    const onTerminal = jest.fn();
    expect(await recoverGatewayRun('sess-done', 'chat', { onTerminal })).toBe(
      false,
    );
    expect(onTerminal).toHaveBeenCalledTimes(1);
    expect(loadActiveRunId('sess-done')).toBeNull();
  });

  it('终态 failed → 置 error 态并调用 onTerminal', async () => {
    saveActiveRunId('sess-fail2', 'run-fail2');
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ run_id: 'run-fail2', status: 'failed' }),
      );
    const onTerminal = jest.fn();
    expect(await recoverGatewayRun('sess-fail2', 'chat', { onTerminal })).toBe(
      false,
    );
    expect(onTerminal).toHaveBeenCalledTimes(1);
    expect(getGatewayStreamState('sess-fail2').status).toBe('error');
  });

  it('状态查询 404 → 清理 runId 并调用 onTerminal 重拉历史', async () => {
    saveActiveRunId('sess-gone2', 'run-gone2');
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse({ message: 'gone' }, 404));
    const onTerminal = jest.fn();
    expect(await recoverGatewayRun('sess-gone2', 'chat', { onTerminal })).toBe(
      false,
    );
    expect(onTerminal).toHaveBeenCalledTimes(1);
    expect(loadActiveRunId('sess-gone2')).toBeNull();
  });
});

describe('review fixes — runner/store 负例与竞态', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    __resetGatewayStreamStoreForTest();
    sessionStorage.clear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('QA-CSI-04: 非 2xx(401)→ status error + 错误正文 + toast,不解析 SSE', async () => {
    const toastError = toast.error as jest.Mock;
    toastError.mockClear();
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          { code: 401, message: 'Unauthorized: missing session' },
          401,
        ),
      );
    const res = await runGatewayStream({
      url: '/api/bff/agents/chat/completions',
      body: { session_id: 'sess-401', content: 'q', agent_id: 'chat' },
      sessionId: 'sess-401',
    });
    expect(res?.response.status).toBe(401);
    const state = getGatewayStreamState('sess-401');
    expect(state.status).toBe('error');
    expect(state.error).toBe('Unauthorized: missing session');
    expect(state.answer).toBe('**ERROR**: Unauthorized: missing session');
    expect(toastError).toHaveBeenCalledWith('Unauthorized: missing session');
  });

  it('QA-CSI-03: 旧流晚到 run_started 不覆盖新流的 sessionStorage runId', async () => {
    // 构造旧流:先调用 runGatewayStream 但不结束,然后启动新流,再向旧流喂 run_started
    let oldController!: ReadableStreamDefaultController<Uint8Array>;
    const oldStream = new ReadableStream<Uint8Array>({
      start(controller) {
        oldController = controller;
      },
    });
    let newController!: ReadableStreamDefaultController<Uint8Array>;
    const newStream = new ReadableStream<Uint8Array>({
      start(controller) {
        newController = controller;
      },
    });
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        body: oldStream,
        headers: { get: () => 'text/event-stream' },
        json: () => Promise.reject(new Error('not json')),
        text: () => Promise.resolve(''),
        clone: () => ({ json: () => Promise.reject(new Error('not json')) }),
      } as unknown as Response)
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        body: newStream,
        headers: { get: () => 'text/event-stream' },
        json: () => Promise.reject(new Error('not json')),
        text: () => Promise.resolve(''),
        clone: () => ({ json: () => Promise.reject(new Error('not json')) }),
      } as unknown as Response);
    global.fetch = fetchMock;

    const oldPromise = runGatewayStream({
      url: '/api/bff/agents/chat/completions',
      body: { session_id: 'sess-race', content: 'old', agent_id: 'chat' },
      sessionId: 'sess-race',
    });
    // 启动新流(会 abort 旧 controller,但旧流仍可能晚到一帧)
    const newPromise = runGatewayStream({
      url: '/api/bff/agents/chat/completions',
      body: { session_id: 'sess-race', content: 'new', agent_id: 'chat' },
      sessionId: 'sess-race',
    });
    // 新流先写 run_started
    newController.enqueue(
      encoder.encode(
        frame({
          event: 'run_started',
          data: { run_id: 'run_new', session_id: 'sess-race' },
        }),
      ),
    );
    newController.enqueue(
      encoder.encode(frame({ event: 'workflow_finished', data: true })),
    );
    newController.close();
    await newPromise_(newPromise);
    expect(loadActiveRunId('sess-race')).toBeNull(); // 完成后清理

    // 旧流晚到 run_started(此时旧 controller 已非活跃,不应写 sessionStorage)
    oldController.enqueue(
      encoder.encode(
        frame({
          event: 'run_started',
          data: { run_id: 'run_old', session_id: 'sess-race' },
        }),
      ),
    );
    oldController.close();
    await oldPromise.catch(() => undefined);
    // 旧流不得把 run_old 写入存储/覆盖状态
    expect(loadActiveRunId('sess-race')).not.toBe('run_old');
    expect(getGatewayStreamState('sess-race').runId).not.toBe('run_old');
  });

  it('QA-CSI-02: active-run 返回 active:false + terminal status(无 sessionStorage)→ 触发 onTerminal 刷新历史', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce(
      jsonResponse({
        active: false,
        runId: 'run_done',
        status: 'completed',
      }),
    );
    const onTerminal = jest.fn();
    expect(await recoverGatewayRun('sess-newtab', 'chat', { onTerminal })).toBe(
      false,
    );
    expect(onTerminal).toHaveBeenCalledTimes(1);
  });

  it('QA-CSI-02: recover 重连 events 失败 → 触发 onTerminal 兜底刷新', async () => {
    saveActiveRunId('sess-resume-fail', 'run_resume_fail');
    const fetchMock = jest.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/events')) {
        return Promise.resolve(jsonResponse({ message: 'gone' }, 404));
      }
      return Promise.resolve(
        jsonResponse({ run_id: 'run_resume_fail', status: 'running' }),
      );
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    const onTerminal = jest.fn();
    expect(
      await recoverGatewayRun('sess-resume-fail', 'chat', { onTerminal }),
    ).toBe(false);
    expect(onTerminal).toHaveBeenCalledTimes(1);
  });

  it('SEC-CSI-05: 非法 runId(sessionStorage 被篡改)→ 清理且不用于路径拼接,回退 active-run 探测', async () => {
    saveActiveRunId('sess-tamper', '../evil');
    const fetchMock = jest
      .fn()
      .mockResolvedValue(jsonResponse({ active: false }));
    global.fetch = fetchMock;
    expect(await recoverGatewayRun('sess-tamper', 'chat')).toBe(false);
    // 篡改的 runId 不得进入任何请求路径
    for (const call of fetchMock.mock.calls) {
      expect(String(call[0])).not.toContain('evil');
    }
    expect(loadActiveRunId('sess-tamper')).toBeNull();
  });
});

async function newPromise_(p: Promise<unknown>): Promise<void> {
  await p;
}
