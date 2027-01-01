// Multi-Harness P4 v1.3.0: serializeChunk + 审批路由 单元测试。
// Constitution Principle IV (v1.3.0) + VII (Test-First)。
// 覆盖:
// - serializeChunk: 8 + 2 = 10 种 StreamChunk 类型序列化
// - streamChunksAsSSE: approval_request 后过滤 tool_* 事件
// - POST /agents/:agentId/runs/:runId/approval 路由:成功/无 adapter/不支持/缺参/无效 choice/上游错误

import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { backendContextMiddleware } from '../middleware/backend-context';
import { TenantNotFoundError } from '../services/adapter-registry-errors';
import type { IAdapterRegistry } from '../services/adapter-registry-types';
import {
  _clearRunRegistryForTests,
  registerRun,
  verifyRunReadAccess,
} from '../services/run-registry';
import type { IHarnessAdapter } from '../types/adapter';
import type { HarnessBackend, HarnessCapabilities } from '../types/harness';
import type { BackendStore, HarnessStore } from '../types/stores';
import type { StreamChunk } from '../types/stream';
import type { BffTenant } from '../types/tenant';
import {
  bffAgentRoutes,
  serializeChunk,
  streamChunksAsSSE,
} from './bff-agents';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const enterpriseCapabilities: HarnessCapabilities = {
  canvas: false,
  knowledgeBase: false,
  memory: true,
  mcp: true,
  multiTenant: true,
  modelManagement: false,
};

const enterpriseBackend: HarnessBackend = {
  id: 'intellect-enterprise-default',
  name: 'Intellect Enterprise Default',
  type: 'intellect-enterprise',
  endpoint: 'http://localhost:9091',
  adminTokenEnvVar: 'HARNESS_INTELLECT_ENTERPRISE_API_SERVER_KEY',
  capabilities: enterpriseCapabilities,
  adminToken: 'test-api-server-key',
};

const tenant1: BffTenant = {
  id: 'tenant-1',
  name: 'T1',
  intellectBackendId: 'intellect-enterprise-default',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function createFakeAdapter(
  backend: HarnessBackend,
  options: {
    withSubmitApproval?: boolean;
    withSubmitClarify?: boolean;
  } = {},
): IHarnessAdapter {
  const withSubmitApproval = options.withSubmitApproval ?? true;
  const withSubmitClarify = options.withSubmitClarify ?? true;
  const adapter: IHarnessAdapter = {
    backendId: backend.id,
    adapterKind: 'multi-tenant' as const,
    listAgents: vi.fn(),
    getAgent: vi.fn(),
    createSession: vi.fn(),
    listSessions: vi.fn(),
    getSession: vi.fn(),
    deleteSession: vi.fn(),
    updateSession: vi.fn(),
    getSessionMessages: vi.fn(),
    sendMessage: vi.fn(),
    cancelMessage: vi.fn(),
    healthCheck: vi.fn().mockResolvedValue(true),
    discoverCapabilities: vi.fn().mockResolvedValue(backend.capabilities),
  };
  if (withSubmitApproval) {
    (adapter as { submitApproval?: unknown }).submitApproval = vi.fn();
  }
  if (withSubmitClarify) {
    (adapter as { submitClarify?: unknown }).submitClarify = vi.fn();
  }
  return adapter;
}

interface MockSetup {
  harnessStore: HarnessStore;
  backendStore: BackendStore;
  registry: IAdapterRegistry;
  adapter: IHarnessAdapter;
}

function createMocks(
  options: {
    ready?: boolean;
    tenant?: BffTenant;
    backend?: HarnessBackend;
    adapter?: IHarnessAdapter;
    withSubmitApproval?: boolean;
    withSubmitClarify?: boolean;
  } = {},
): MockSetup {
  const ready = options.ready ?? true;
  const tenant = options.tenant ?? tenant1;
  const backend = options.backend ?? enterpriseBackend;
  const adapter =
    options.adapter ??
    createFakeAdapter(backend, {
      withSubmitApproval: options.withSubmitApproval ?? true,
      withSubmitClarify: options.withSubmitClarify ?? true,
    });

  const harnessStore: HarnessStore = {
    load: vi.fn().mockResolvedValue(undefined),
    list: vi.fn(() => (ready ? [backend] : [])),
    get: vi.fn((id: string) => (id === backend.id ? backend : undefined)),
    saveConfig: vi.fn(),
  };

  const backendStore: BackendStore = {
    load: vi.fn().mockResolvedValue(undefined),
    getBackend: vi.fn((id: string) => (id === tenant.id ? tenant : undefined)),
    listBackends: vi.fn(() => (tenant ? [tenant] : [])),
    createBackend: vi.fn(),
    setHarnessBinding: vi.fn(),
    getHarnessBinding: vi.fn(),
    setCanvasBinding: vi.fn(),
    getCanvasBinding: vi.fn(),
    setIntellectBinding: vi.fn(),
    getIntellectTeamId: vi.fn(),
    getIntellectProjectId: vi.fn(),
  };

  const registry: IAdapterRegistry = {
    getAdapterForBackend: vi.fn(() => adapter),
    registerFactory: vi.fn(),
    isReady: vi.fn(() => ready),
    invalidate: vi.fn(),
    getCanvasBackendForBackend: vi.fn(
      () => adapter,
    ) as unknown as IAdapterRegistry['getCanvasBackendForBackend'],
  };

  return { harnessStore, backendStore, registry, adapter };
}

interface TestVariables {
  harnessStore: HarnessStore;
  backendStore: BackendStore;
  adapterRegistry: IAdapterRegistry;
}

function createApp(mocks: MockSetup): Hono<{ Variables: TestVariables }> {
  const app = new Hono<{ Variables: TestVariables }>();
  app.use('*', async (c, next) => {
    c.set('harnessStore', mocks.harnessStore);
    c.set('backendStore', mocks.backendStore);
    c.set('adapterRegistry', mocks.registry);
    await next();
  });
  app.use('/agents/*', backendContextMiddleware);
  app.route(
    '/',
    bffAgentRoutes as unknown as Hono<{ Variables: TestVariables }>,
  );
  return app;
}

// ---------------------------------------------------------------------------
// serializeChunk 单元测试
// ---------------------------------------------------------------------------

describe('serializeChunk', () => {
  function parseFrame(frame: string): { event: string; data: unknown } {
    expect(frame.startsWith('data: ')).toBe(true);
    expect(frame.endsWith('\n\n')).toBe(true);
    const json = frame.slice(6, -2);
    return JSON.parse(json);
  }

  it('StreamDelta → {event:"message", data:{content, answer}}', () => {
    const frame = serializeChunk({ type: 'delta', content: '你好' });
    expect(frame).not.toBeNull();
    expect(parseFrame(frame!)).toEqual({
      event: 'message',
      data: { content: '你好', answer: '你好' },
    });
  });

  it('StreamDelta 带 metadata → data 含 _metadata', () => {
    const frame = serializeChunk({
      type: 'delta',
      content: 'a',
      // 测试中 metadata 通过扩展字段注入
      ...({ metadata: { reference: { chunks: [] } } } as object),
    });
    expect(frame).not.toBeNull();
    const parsed = parseFrame(frame!);
    expect((parsed.data as { _metadata?: unknown })._metadata).toEqual({
      reference: { chunks: [] },
    });
  });

  it('StreamReasoning → {event:"message", data:{content, answer, start_to_think:true}}', () => {
    const frame = serializeChunk({ type: 'reasoning', content: '思考' });
    expect(frame).not.toBeNull();
    expect(parseFrame(frame!)).toEqual({
      event: 'message',
      data: { content: '思考', answer: '思考', start_to_think: true },
    });
  });

  it('StreamToolStart → {event:"tool_start", data:{tool_name, tool_call_id, args?}}', () => {
    const frame = serializeChunk({
      type: 'tool_start',
      toolName: 'read_file',
      toolCallId: 'call-1',
      args: { path: '/a' },
    });
    expect(frame).not.toBeNull();
    expect(parseFrame(frame!)).toEqual({
      event: 'tool_start',
      data: {
        tool_name: 'read_file',
        tool_call_id: 'call-1',
        args: { path: '/a' },
      },
    });
  });

  it('StreamToolComplete → {event:"tool_complete", data:{tool_call_id, result?}}', () => {
    const frame = serializeChunk({
      type: 'tool_complete',
      toolCallId: 'call-1',
      result: '文件内容',
    });
    expect(frame).not.toBeNull();
    expect(parseFrame(frame!)).toEqual({
      event: 'tool_complete',
      data: { tool_call_id: 'call-1', result: '文件内容' },
    });
  });

  it('StreamToolProgress → {event:"tool_progress", data:{tool_name, tool_call_id?, content}}', () => {
    const frame = serializeChunk({
      type: 'tool_progress',
      toolName: 'coder',
      toolCallId: 'call-2',
      content: 'progress',
    });
    expect(frame).not.toBeNull();
    expect(parseFrame(frame!)).toEqual({
      event: 'tool_progress',
      data: {
        tool_name: 'coder',
        tool_call_id: 'call-2',
        content: 'progress',
      },
    });
  });

  it('StreamUsage → {event:"message_end", data:{usage}}', () => {
    const frame = serializeChunk({
      type: 'usage',
      usage: { promptTokens: 10, completionTokens: 5 },
    });
    expect(frame).not.toBeNull();
    expect(parseFrame(frame!)).toEqual({
      event: 'message_end',
      data: { usage: { promptTokens: 10, completionTokens: 5 } },
    });
  });

  it('StreamDone → {event:"workflow_finished", data:true}', () => {
    const frame = serializeChunk({ type: 'done' });
    expect(frame).not.toBeNull();
    expect(parseFrame(frame!)).toEqual({
      event: 'workflow_finished',
      data: true,
    });
  });

  it('StreamError → {event:"error", data:{message, answer, tool_call_id?, errorDetails?}}', () => {
    const frame = serializeChunk({
      type: 'error',
      message: 'fail',
      toolCallId: 'call-3',
    });
    expect(frame).not.toBeNull();
    const parsed = parseFrame(frame!);
    expect(parsed.event).toBe('error');
    expect(
      (
        parsed.data as {
          message: string;
          answer: string;
          tool_call_id?: string;
        }
      ).message,
    ).toBe('fail');
    expect((parsed.data as { answer: string }).answer).toBe('**ERROR**: fail');
    expect((parsed.data as { tool_call_id?: string }).tool_call_id).toBe(
      'call-3',
    );
  });

  it('StreamApprovalRequest → {event:"approval_request", data:{tool_name, arguments, choices, run_id}}', () => {
    const frame = serializeChunk({
      type: 'approval_request',
      toolName: 'bash',
      arguments: '{"command":"ls"}',
      choices: ['once', 'session', 'always', 'deny'],
      runId: 'run-1',
    });
    expect(frame).not.toBeNull();
    expect(parseFrame(frame!)).toEqual({
      event: 'approval_request',
      data: {
        tool_name: 'bash',
        arguments: '{"command":"ls"}',
        choices: ['once', 'session', 'always', 'deny'],
        run_id: 'run-1',
      },
    });
  });

  it('StreamApprovalResponded → {event:"approval_responded", data:{choice, resolved, run_id}}', () => {
    const frame = serializeChunk({
      type: 'approval_responded',
      choice: 'once',
      resolved: 1,
      runId: 'run-1',
    });
    expect(frame).not.toBeNull();
    expect(parseFrame(frame!)).toEqual({
      event: 'approval_responded',
      data: { choice: 'once', resolved: 1, run_id: 'run-1' },
    });
  });

  it('StreamClarifyRequest → {event:"clarify_request", data:{question, choices, clarify_id, session_id}}', () => {
    const frame = serializeChunk({
      type: 'clarify_request',
      question: '使用哪个框架?',
      choices: ['React', 'Vue'],
      clarifyId: 'sess-1:1700000000000',
      sessionId: 'sess-1',
    });
    expect(frame).not.toBeNull();
    expect(parseFrame(frame!)).toEqual({
      event: 'clarify_request',
      data: {
        question: '使用哪个框架?',
        choices: ['React', 'Vue'],
        clarify_id: 'sess-1:1700000000000',
        session_id: 'sess-1',
      },
    });
  });

  it('StreamClarifyRequest choices 为空数组(自由文本)→ 透传空数组', () => {
    const frame = serializeChunk({
      type: 'clarify_request',
      question: '请描述需求',
      choices: [],
      clarifyId: 'sess-2:1700000000001',
      sessionId: 'sess-2',
    });
    expect(frame).not.toBeNull();
    const parsed = parseFrame(frame!);
    expect((parsed.data as { choices: unknown[] }).choices).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// streamChunksAsSSE 集成测试(approval_request 后过滤 tool_*)
// ---------------------------------------------------------------------------

describe('streamChunksAsSSE: tool_* filtering after approval_request', () => {
  function createMockContext(): unknown {
    // Mock Hono Context: 只需 c.req.raw.signal 可读
    return {
      req: {
        raw: {
          signal: new AbortController().signal,
        },
      },
    };
  }

  async function collectSse(response: Response): Promise<string[]> {
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    const frames: string[] = [];
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf('\n\n')) !== -1) {
        frames.push(buffer.slice(0, idx + 2));
        buffer = buffer.slice(idx + 2);
      }
    }
    if (buffer.trim()) frames.push(buffer);
    return frames;
  }

  it('approval_request 后续 tool_start/tool_complete/tool_progress 被过滤', async () => {
    const chunks: StreamChunk[] = [
      { type: 'delta', content: 'begin' },
      {
        type: 'tool_start',
        toolName: 'bash',
        toolCallId: 'call-1',
      },
      {
        type: 'approval_request',
        toolName: 'bash',
        arguments: '{"command":"rm -rf /"}',
        choices: ['once', 'session', 'always', 'deny'],
        runId: 'run-1',
      },
      // 以下 tool_* 应被过滤
      {
        type: 'tool_progress',
        toolName: 'bash',
        toolCallId: 'call-1',
        content: 'should be filtered',
      },
      {
        type: 'tool_complete',
        toolCallId: 'call-1',
        result: 'should be filtered',
      },
      // delta 和 done 应保留
      { type: 'delta', content: 'after' },
      { type: 'done' },
    ];

    const mockContext = createMockContext() as unknown as Parameters<
      typeof streamChunksAsSSE
    >[0];
    async function* gen(): AsyncIterable<StreamChunk> {
      for (const c of chunks) yield c;
    }
    const response = await streamChunksAsSSE(mockContext, gen());
    const frames = await collectSse(response);

    // 验证:delta(begin) + tool_start + approval_request + delta(after) + done
    // tool_progress 和 tool_complete 被过滤
    const events = frames.map((f) => {
      const json = f.slice(6, -2);
      return (JSON.parse(json) as { event: string }).event;
    });

    expect(events).toEqual([
      'message', // begin
      'tool_start', // approval 前的 tool_start 不过滤
      'approval_request',
      'message', // after
      'workflow_finished',
    ]);
    // 确保无 tool_progress / tool_complete 帧出现
    expect(events).not.toContain('tool_progress');
    expect(events).not.toContain('tool_complete');
  });

  it('无 approval_request 时 tool_* 事件正常透传', async () => {
    const chunks: StreamChunk[] = [
      {
        type: 'tool_start',
        toolName: 'read_file',
        toolCallId: 'call-1',
      },
      {
        type: 'tool_progress',
        toolName: 'read_file',
        toolCallId: 'call-1',
        content: 'reading',
      },
      {
        type: 'tool_complete',
        toolCallId: 'call-1',
        result: 'content',
      },
      { type: 'done' },
    ];

    const mockContext = createMockContext() as unknown as Parameters<
      typeof streamChunksAsSSE
    >[0];
    async function* gen(): AsyncIterable<StreamChunk> {
      for (const c of chunks) yield c;
    }
    const response = await streamChunksAsSSE(mockContext, gen());
    const frames = await collectSse(response);
    const events = frames.map((f) => {
      const json = f.slice(6, -2);
      return (JSON.parse(json) as { event: string }).event;
    });

    expect(events).toEqual([
      'tool_start',
      'tool_progress',
      'tool_complete',
      'workflow_finished',
    ]);
  });

  it('clarify_request 透传到前端(不过滤 tool_*)', async () => {
    // clarify 是非阻塞 UI,与 approval 不同:
    // - clarify_request 后的 tool_* 事件应正常透传(用户可边回答边看其它事件)
    // - clarify_request 不调 registerRun(无 runId 字段)
    const chunks: StreamChunk[] = [
      { type: 'delta', content: 'before' },
      {
        type: 'clarify_request',
        question: '使用哪个框架?',
        choices: ['React', 'Vue'],
        clarifyId: 'sess-1:1700000000000',
        sessionId: 'sess-1',
      },
      // clarify_request 后的 tool_* 应保留(非阻塞)
      {
        type: 'tool_start',
        toolName: 'read_file',
        toolCallId: 'call-1',
      },
      { type: 'delta', content: 'after' },
      { type: 'done' },
    ];

    const mockContext = createMockContext() as unknown as Parameters<
      typeof streamChunksAsSSE
    >[0];
    async function* gen(): AsyncIterable<StreamChunk> {
      for (const c of chunks) yield c;
    }
    const response = await streamChunksAsSSE(mockContext, gen());
    const frames = await collectSse(response);
    const events = frames.map((f) => {
      const json = f.slice(6, -2);
      return (JSON.parse(json) as { event: string }).event;
    });

    expect(events).toEqual([
      'message', // before
      'clarify_request',
      'tool_start', // clarify_request 后 tool_* 保留(非阻塞)
      'message', // after
      'workflow_finished',
    ]);
  });
});

// ---------------------------------------------------------------------------
// GET /agents/:agentId/sessions/:sessionId — chat 加载 404 误判回归
// ---------------------------------------------------------------------------
describe('GET /agents/:agentId/sessions/:sessionId (chat-session-load)', () => {
  let mocks: MockSetup;
  let app: Hono<{ Variables: TestVariables }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks = createMocks();
    app = createApp(mocks);
  });

  it('session id 含 404 但上游为 500 时不得误判为 404', async () => {
    const sessionId = 'api_1788432157_7ba582f9d051bc3d6bed2fa599b40467';
    (
      mocks.adapter.getSession as ReturnType<typeof vi.fn>
    ).mockRejectedValueOnce(
      Object.assign(
        new Error(
          `GET /api/sessions/${sessionId} → 500: {"error":{"message":"internal server error"}}`,
        ),
        { status: 500 },
      ),
    );

    const warnSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await app.request(`/agents/agent-1/sessions/${sessionId}`, {
      headers: {
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
    });

    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.code).toBe(502);
    expect(body.message).toBe('Adapter error');
    warnSpy.mockRestore();
  });

  it('结构化 status=404 仍映射为 404', async () => {
    (
      mocks.adapter.getSession as ReturnType<typeof vi.fn>
    ).mockRejectedValueOnce(
      Object.assign(new Error('session missing'), { status: 404 }),
    );

    const warnSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await app.request('/agents/agent-1/sessions/missing', {
      headers: {
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
    });

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.code).toBe(404);
    warnSpy.mockRestore();
  });

  it('仅文案含词边界 404 时兼容映射为 404', async () => {
    (
      mocks.adapter.getSession as ReturnType<typeof vi.fn>
    ).mockRejectedValueOnce(new Error('upstream responded (404) Not Found'));

    const warnSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await app.request('/agents/agent-1/sessions/gone', {
      headers: {
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
    });

    expect(res.status).toBe(404);
    warnSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// PATCH /agents/:agentId/sessions/:sessionId 路由测试(T2.10:保存链路透传修复)
// ---------------------------------------------------------------------------
describe('PATCH /agents/:agentId/sessions/:sessionId (T2.10)', () => {
  let mocks: MockSetup;
  let app: Hono<{ Variables: TestVariables }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks = createMocks();
    app = createApp(mocks);
  });

  it('整包保存:name/kb_ids/prompt_config → 透传为 title/kbIds/promptConfig', async () => {
    (
      mocks.adapter.updateSession as ReturnType<typeof vi.fn>
    ).mockResolvedValueOnce({
      id: 'sess-1',
      agentId: 'agent-1',
      title: '新标题',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    const res = await app.request('/agents/agent-1/sessions/sess-1', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
      },
      body: JSON.stringify({
        name: '新标题',
        kb_ids: ['kb-1', 'kb-2'],
        prompt_config: {
          system: 'you are a tester',
          web_search: { provider: 'tavily' },
        },
      }),
    });

    expect(res.status).toBe(200);
    expect(mocks.adapter.updateSession).toHaveBeenCalledWith(
      expect.anything(),
      'agent-1',
      'sess-1',
      {
        title: '新标题',
        kbIds: ['kb-1', 'kb-2'],
        promptConfig: {
          system: 'you are a tester',
          web_search: { provider: 'tavily' },
        },
      },
    );
  });

  it('仅 kb_ids 空数组(清空绑定)也放行,不再要求 title', async () => {
    const res = await app.request('/agents/agent-1/sessions/sess-1', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
      },
      body: JSON.stringify({ kb_ids: [] }),
    });
    expect(res.status).toBe(200);
    expect(mocks.adapter.updateSession).toHaveBeenCalledWith(
      expect.anything(),
      'agent-1',
      'sess-1',
      { kbIds: [] },
    );
  });

  it('camelCase 键名(kbIds/promptConfig)同样接受', async () => {
    const res = await app.request('/agents/agent-1/sessions/sess-1', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
      },
      body: JSON.stringify({
        title: 't',
        kbIds: ['k'],
        promptConfig: { a: 1 },
      }),
    });
    expect(res.status).toBe(200);
    expect(mocks.adapter.updateSession).toHaveBeenCalledWith(
      expect.anything(),
      'agent-1',
      'sess-1',
      { title: 't', kbIds: ['k'], promptConfig: { a: 1 } },
    );
  });

  it('非法 kb_ids(含非字符串项)被过滤;全空 body → 400', async () => {
    const res1 = await app.request('/agents/agent-1/sessions/sess-1', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
      },
      body: JSON.stringify({ kb_ids: ['ok', 42, null] }),
    });
    expect(res1.status).toBe(200);
    expect(mocks.adapter.updateSession).toHaveBeenCalledWith(
      expect.anything(),
      'agent-1',
      'sess-1',
      { kbIds: ['ok'] },
    );

    const res2 = await app.request('/agents/agent-1/sessions/sess-1', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
      },
      body: JSON.stringify({}),
    });
    expect(res2.status).toBe(400);
    expect((await res2.json()).message).toContain(
      'title, kb_ids or prompt_config',
    );
  });

  it('prompt_config 非 JSON 对象(字符串)不透传', async () => {
    const res = await app.request('/agents/agent-1/sessions/sess-1', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
      },
      body: JSON.stringify({ title: 't', prompt_config: 'not-an-object' }),
    });
    expect(res.status).toBe(200);
    expect(mocks.adapter.updateSession).toHaveBeenCalledWith(
      expect.anything(),
      'agent-1',
      'sess-1',
      { title: 't' },
    );
  });
});

// ---------------------------------------------------------------------------
// POST /agents/:agentId/runs/:runId/approval 路由测试
// ---------------------------------------------------------------------------

describe('POST /agents/:agentId/runs/:runId/approval', () => {
  let mocks: MockSetup;
  let app: Hono<{ Variables: TestVariables }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks = createMocks();
    app = createApp(mocks);
    // P0-S1 修复后,审批路由校验 runId 归属(RunRegistry)。
    // 测试中需先注册 runId → backendId 映射,否则路由返回 403。
    // 注册测试用 runId 到 tenant-1(与 X-Backend-Id: tenant-1 对齐)。
    _clearRunRegistryForTests();
    registerRun('run-1', 'tenant-1', 'agent-1');
    registerRun('run-x', 'tenant-1', 'agent-1');
    registerRun('run-y', 'tenant-1', 'agent-1');
  });

  it('合法请求 → 调用 adapter.submitApproval 并返回响应', async () => {
    const submitMock = mocks.adapter.submitApproval as ReturnType<typeof vi.fn>;
    submitMock.mockResolvedValueOnce({
      runId: 'run-1',
      choice: 'once',
      resolved: 1,
    });

    const res = await app.request('/agents/agent-1/runs/run-1/approval', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({ choice: 'once' }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ runId: 'run-1', choice: 'once', resolved: 1 });
    expect(submitMock).toHaveBeenCalledWith(
      expect.objectContaining({ backendId: 'tenant-1' }),
      'run-1',
      'once',
    );
  });

  it('无 adapter 配置 → 503', async () => {
    mocks = createMocks({ ready: false });
    // 覆写 registry.isReady 让 getAdapter 返回 null
    mocks.registry.isReady = vi.fn(() => false);
    mocks.harnessStore.get = vi.fn(() => undefined);
    mocks.backendStore.getBackend = vi.fn(() => undefined);
    app = createApp(mocks);

    const res = await app.request('/agents/agent-1/runs/run-1/approval', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({ choice: 'once' }),
    });

    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe(503);
  });

  it('adapter 未实现 submitApproval(IntellectRagAdapter) → 501', async () => {
    mocks = createMocks({ withSubmitApproval: false });
    app = createApp(mocks);

    const res = await app.request('/agents/agent-1/runs/run-1/approval', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({ choice: 'once' }),
    });

    expect(res.status).toBe(501);
    const body = await res.json();
    expect(body.code).toBe(501);
    expect(body.message).toContain('not supported');
  });

  it('choice 缺失 → 400', async () => {
    const res = await app.request('/agents/agent-1/runs/run-1/approval', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({}),
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe(400);
    expect(body.message).toContain('Invalid choice');
  });

  it('choice 无效 → 400', async () => {
    const res = await app.request('/agents/agent-1/runs/run-1/approval', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({ choice: 'invalid' }),
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe(400);
    expect(body.message).toContain('once');
    expect(body.message).toContain('session');
    expect(body.message).toContain('always');
    expect(body.message).toContain('deny');
  });

  it('body 非 JSON → 400', async () => {
    const res = await app.request('/agents/agent-1/runs/run-1/approval', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: 'not json',
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe(400);
    expect(body.message).toContain('JSON');
  });

  it('adapter.submitApproval 抛 404 → 404 Not found(handleAdapterError)', async () => {
    const submitMock = mocks.adapter.submitApproval as ReturnType<typeof vi.fn>;
    const err = new Error('run not found (404)');
    submitMock.mockRejectedValueOnce(err);

    const warnSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await app.request('/agents/agent-1/runs/run-x/approval', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({ choice: 'deny' }),
    });

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.code).toBe(404);
    expect(body.message).toBe('Not found');
    warnSpy.mockRestore();
  });

  it('adapter.submitApproval 抛通用错误 → 502 Adapter error(不透传 err.message)', async () => {
    const submitMock = mocks.adapter.submitApproval as ReturnType<typeof vi.fn>;
    const err = new Error('upstream internal: tenant-001 session expired');
    submitMock.mockRejectedValueOnce(err);

    const warnSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await app.request('/agents/agent-1/runs/run-y/approval', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({ choice: 'session' }),
    });

    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.code).toBe(502);
    // 不透传 err.message(含内部信息)
    expect(body.message).toBe('Adapter error');
    expect(body.message).not.toContain('tenant-001');
    warnSpy.mockRestore();
  });

  it('adapter.submitApproval 抛结构化 400 → 透传 status/errorCode/message', async () => {
    const submitMock = mocks.adapter.submitApproval as ReturnType<typeof vi.fn>;
    const err = Object.assign(
      new Error('POST /v1/runs/run-z/approval → 400: ...'),
      {
        status: 400,
        upstreamCode: 'always_not_allowed_in_shared_session',
        upstreamMessage: 'always approval is not allowed in shared sessions',
      },
    );
    submitMock.mockRejectedValueOnce(err);

    const warnSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await app.request('/agents/agent-1/runs/run-x/approval', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({ choice: 'always' }),
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe(400);
    expect(body.errorCode).toBe('always_not_allowed_in_shared_session');
    expect(body.message).toBe(
      'always approval is not allowed in shared sessions',
    );
    warnSpy.mockRestore();
  });

  it('所有合法 choice 值均被接受(once/session/always/deny)', async () => {
    const submitMock = mocks.adapter.submitApproval as ReturnType<typeof vi.fn>;
    submitMock.mockResolvedValue({
      runId: 'run-x',
      choice: 'once',
      resolved: 1,
    });

    for (const choice of ['once', 'session', 'always', 'deny'] as const) {
      submitMock.mockClear();
      submitMock.mockResolvedValueOnce({
        runId: 'run-x',
        choice,
        resolved: 1,
      });
      const res = await app.request('/agents/agent-1/runs/run-x/approval', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Backend-Id': 'tenant-1',
          'X-User-Id': 'user-1',
        },
        body: JSON.stringify({ choice }),
      });
      expect(res.status).toBe(200);
      expect(submitMock).toHaveBeenCalledWith(
        expect.any(Object),
        'run-x',
        choice,
      );
    }
  });

  it('registry 抛 TenantNotFoundError → 404(handleAdapterError 不覆盖,由 registry 抛出)', async () => {
    mocks.registry.getAdapterForBackend = vi.fn((tid: string) => {
      if (tid === 'unknown') {
        throw new TenantNotFoundError(tid);
      }
      return mocks.adapter;
    });
    app = createApp(mocks);

    const res = await app.request('/agents/agent-1/runs/run-1/approval', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'unknown',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({ choice: 'once' }),
    });

    // 注:本路由 getAdapter 自身已捕获 Registry 错误并 fallback 到 BackendContext 路径;
    // 在 backendStore 也无法解析时返回 null → 503。
    // 测试此场景:backendStore.getBackend('unknown') 返回 undefined,getAdapter 返回 null。
    expect([404, 503]).toContain(res.status);
  });

  // P0-S1 修复测试:跨租户越权校验
  it('runId 未注册到当前 backend → 403 Forbidden(跨租户越权拦截)', async () => {
    // run-unregistered 未在 beforeEach 中注册到 tenant-1
    const res = await app.request(
      '/agents/agent-1/runs/run-unregistered/approval',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Backend-Id': 'tenant-1',
          'X-User-Id': 'user-1',
        },
        body: JSON.stringify({ choice: 'once' }),
      },
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe(403);
    expect(body.message).toContain('Forbidden');
    // 安全:不透传内部 reason
    expect(body.message).not.toContain('not registered');
  });

  it('runId 注册到其他 backend → 403 Forbidden(跨租户越权拦截)', async () => {
    // run-other-tenant 注册到 tenant-other,但请求用 tenant-1
    registerRun('run-other-tenant', 'tenant-other', 'agent-1');

    const res = await app.request(
      '/agents/agent-1/runs/run-other-tenant/approval',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Backend-Id': 'tenant-1',
          'X-User-Id': 'user-1',
        },
        body: JSON.stringify({ choice: 'once' }),
      },
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe(403);
  });

  // P1-S3 修复测试:adapter 返回 resolved<1 时 BFF 返回 409
  it('adapter.submitApproval 返回 resolved=0 → 409(审批未真正解决)', async () => {
    const submitMock = mocks.adapter.submitApproval as ReturnType<typeof vi.fn>;
    submitMock.mockResolvedValueOnce({
      runId: 'run-1',
      choice: 'once',
      resolved: 0, // 未真正解决
    });

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const res = await app.request('/agents/agent-1/runs/run-1/approval', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({ choice: 'once' }),
    });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe(409);
    expect(body.message).toContain('already resolved');
    warnSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// POST /agents/:agentId/sessions/:sessionId/clarify 路由测试 (v1.4.0)
// ---------------------------------------------------------------------------

describe('POST /agents/:agentId/sessions/:sessionId/clarify', () => {
  let mocks: MockSetup;
  let app: Hono<{ Variables: TestVariables }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks = createMocks();
    app = createApp(mocks);
  });

  it('合法请求 → 调用 adapter.submitClarify 并返回 {code:0, data:{status:"ok"}}', async () => {
    const submitClarifyMock = mocks.adapter.submitClarify as ReturnType<
      typeof vi.fn
    >;
    submitClarifyMock.mockResolvedValueOnce({ status: 'ok' });

    const res = await app.request('/agents/agent-1/sessions/sess-1/clarify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({
        clarify_id: 'sess-1:1700000000000',
        answer: '使用 React',
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ code: 0, data: { status: 'ok' } });
    expect(submitClarifyMock).toHaveBeenCalledWith(
      expect.objectContaining({ backendId: 'tenant-1' }),
      'sess-1',
      'sess-1:1700000000000',
      '使用 React',
    );
  });

  it('无 adapter 配置 → 503', async () => {
    mocks = createMocks({ ready: false });
    mocks.registry.isReady = vi.fn(() => false);
    mocks.harnessStore.get = vi.fn(() => undefined);
    mocks.backendStore.getBackend = vi.fn(() => undefined);
    app = createApp(mocks);

    const res = await app.request('/agents/agent-1/sessions/sess-1/clarify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({
        clarify_id: 'sess-1:1',
        answer: 'a',
      }),
    });

    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe(503);
  });

  it('adapter 未实现 submitClarify → 501', async () => {
    mocks = createMocks({ withSubmitClarify: false });
    app = createApp(mocks);

    const res = await app.request('/agents/agent-1/sessions/sess-1/clarify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({
        clarify_id: 'sess-1:1',
        answer: 'a',
      }),
    });

    expect(res.status).toBe(501);
    const body = await res.json();
    expect(body.code).toBe(501);
    expect(body.message).toContain('not supported');
  });

  it('clarify_id 缺失 → 400', async () => {
    const res = await app.request('/agents/agent-1/sessions/sess-1/clarify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({ answer: 'a' }),
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe(400);
    expect(body.message).toContain('clarify_id');
  });

  it('answer 缺失 → 400', async () => {
    const res = await app.request('/agents/agent-1/sessions/sess-1/clarify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({ clarify_id: 'sess-1:1' }),
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe(400);
    expect(body.message).toContain('answer');
  });

  it('body 非 JSON → 400', async () => {
    const res = await app.request('/agents/agent-1/sessions/sess-1/clarify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: 'not json',
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe(400);
    expect(body.message).toContain('JSON');
  });

  it('clarify_id 和 answer 均缺失 → 400(同时提示两者)', async () => {
    const res = await app.request('/agents/agent-1/sessions/sess-1/clarify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({}),
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe(400);
    expect(body.message).toContain('clarify_id');
    expect(body.message).toContain('answer');
  });

  it('clarify_id 类型错误(非字符串)→ 400', async () => {
    const res = await app.request('/agents/agent-1/sessions/sess-1/clarify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({ clarify_id: 123, answer: 'a' }),
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe(400);
  });

  it('adapter.submitClarify 抛 404 → 404 Not found(handleAdapterError)', async () => {
    const submitClarifyMock = mocks.adapter.submitClarify as ReturnType<
      typeof vi.fn
    >;
    const err = new Error('no active clarify (404)');
    submitClarifyMock.mockRejectedValueOnce(err);

    const warnSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await app.request('/agents/agent-1/sessions/sess-1/clarify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({
        clarify_id: 'sess-1:1',
        answer: 'a',
      }),
    });

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.code).toBe(404);
    expect(body.message).toBe('Not found');
    warnSpy.mockRestore();
  });

  it('adapter.submitClarify 抛通用错误 → 502 Adapter error(不透传 err.message)', async () => {
    const submitClarifyMock = mocks.adapter.submitClarify as ReturnType<
      typeof vi.fn
    >;
    const err = new Error('upstream internal: tenant-001 session expired');
    submitClarifyMock.mockRejectedValueOnce(err);

    const warnSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await app.request('/agents/agent-1/sessions/sess-1/clarify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({
        clarify_id: 'sess-1:1',
        answer: 'a',
      }),
    });

    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.code).toBe(502);
    expect(body.message).toBe('Adapter error');
    expect(body.message).not.toContain('tenant-001');
    warnSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// POST /agents/:agentId/sessions/:sessionId/stop 路由测试(P1 停止生成 + 评审加固)
// ---------------------------------------------------------------------------

describe('POST /agents/:agentId/sessions/:sessionId/stop', () => {
  let mocks: MockSetup;
  let app: Hono<{ Variables: TestVariables }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks = createMocks();
    app = createApp(mocks);
  });

  it('合法请求 → 调用 adapter.cancelMessage 并返回 204', async () => {
    const cancelMock = mocks.adapter.cancelMessage as ReturnType<typeof vi.fn>;
    cancelMock.mockResolvedValueOnce(undefined);

    const res = await app.request('/agents/agent-1/sessions/sess-1/stop', {
      method: 'POST',
      headers: {
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
    });

    expect(res.status).toBe(204);
    expect(cancelMock).toHaveBeenCalledTimes(1);
    expect(cancelMock).toHaveBeenCalledWith(
      expect.objectContaining({ backendId: 'tenant-1' }),
      'sess-1',
    );
  });

  it('无 adapter 配置 → 503', async () => {
    mocks = createMocks({ ready: false });
    mocks.registry.isReady = vi.fn(() => false);
    mocks.harnessStore.get = vi.fn(() => undefined);
    mocks.backendStore.getBackend = vi.fn(() => undefined);
    app = createApp(mocks);

    const res = await app.request('/agents/agent-1/sessions/sess-1/stop', {
      method: 'POST',
      headers: {
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
    });

    expect(res.status).toBe(503);
  });

  it('adapter 未实现 cancelMessage → 501', async () => {
    const bare = createFakeAdapter(enterpriseBackend);
    delete (bare as { cancelMessage?: unknown }).cancelMessage;
    mocks = createMocks({ adapter: bare });
    app = createApp(mocks);

    const res = await app.request('/agents/agent-1/sessions/sess-1/stop', {
      method: 'POST',
      headers: {
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
    });

    expect(res.status).toBe(501);
    const body = await res.json();
    expect(body.message).toContain('not supported');
  });

  it('缺 sessionId(空参数)→ 400', async () => {
    const res = await app.request('/agents/agent-1/sessions//stop', {
      method: 'POST',
      headers: {
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
    });

    // Hono 路由 :sessionId 不匹配空段 → 404;显式空串参数场景由 adapter 层兜底,
    // 此处断言"不会调用 adapter"即可(404 或 400 均视为未命中路由语义)。
    if (res.status === 400) {
      const body = await res.json();
      expect(body.message).toContain('sessionId');
    } else {
      expect(res.status).toBe(404);
      expect(mocks.adapter.cancelMessage).not.toHaveBeenCalled();
    }
  });

  it('adapter 抛错 → 502 通用文案(不泄露内部信息)', async () => {
    const cancelMock = mocks.adapter.cancelMessage as ReturnType<typeof vi.fn>;
    cancelMock.mockRejectedValueOnce(
      new Error('internal url http://10.0.0.1 leaked'),
    );

    const res = await app.request('/agents/agent-1/sessions/sess-1/stop', {
      method: 'POST',
      headers: {
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
    });

    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.message).toBe('Adapter error');
    expect(JSON.stringify(body)).not.toContain('10.0.0.1');
  });
});

// ---------------------------------------------------------------------------
// 字段体积上限(quality-security-review-20261121 #9):
// Gateway 有字段白名单但体积约束未证实,BFF 先行兜底。
// ---------------------------------------------------------------------------
describe('PATCH 字段体积上限', () => {
  let mocks: MockSetup;
  let app: Hono<{ Variables: TestVariables }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks = createMocks();
    app = createApp(mocks);
  });

  it('title 超长(>200 字符)→ 400', async () => {
    const res = await app.request('/agents/agent-1/sessions/sess-1', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
      },
      body: JSON.stringify({ title: 'x'.repeat(201) }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toContain('title too long');
  });

  it('kb_ids 超量(>100 项)→ 400', async () => {
    const res = await app.request('/agents/agent-1/sessions/sess-1', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
      },
      body: JSON.stringify({
        kb_ids: Array.from({ length: 101 }, (_, i) => `kb-${i}`),
      }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toContain('kb_ids too many');
  });

  it('prompt_config 序列化超 256KB → 400', async () => {
    const res = await app.request('/agents/agent-1/sessions/sess-1', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
      },
      body: JSON.stringify({
        prompt_config: { system: 'y'.repeat(256 * 1024) },
      }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toContain('prompt_config too large');
  });

  it('上限边界内(200 字符/100 项)正常放行', async () => {
    (
      mocks.adapter.updateSession as ReturnType<typeof vi.fn>
    ).mockResolvedValueOnce({
      id: 'sess-1',
    });
    const res = await app.request('/agents/agent-1/sessions/sess-1', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
      },
      body: JSON.stringify({
        title: 'x'.repeat(200),
        kb_ids: Array.from({ length: 100 }, (_, i) => `kb-${i}`),
      }),
    });
    expect(res.status).toBe(200);
    expect(mocks.adapter.updateSession).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// PATCH prompt_config 联网搜索校验(T2.7:服务端镜像,防 superRefine 被直调绕过)
// ---------------------------------------------------------------------------

describe('PATCH prompt_config 联网搜索校验 (T2.7)', () => {
  let mocks: MockSetup;
  let app: Hono<{ Variables: TestVariables }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks = createMocks();
    app = createApp(mocks);
  });

  function patchSession(body: Record<string, unknown>) {
    return app.request('/agents/agent-1/sessions/sess-1', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
      },
      body: JSON.stringify(body),
    });
  }

  it('合法配置(需 key provider 带非空 key)→ 200 且透传不变', async () => {
    (
      mocks.adapter.updateSession as ReturnType<typeof vi.fn>
    ).mockResolvedValueOnce({
      id: 'sess-1',
    });
    const promptConfig = {
      system: 'x',
      web_search_provider: 'tavily',
      tavily_api_key: 'tvly-x',
    };
    const res = await patchSession({ prompt_config: promptConfig });
    expect(res.status).toBe(200);
    expect(mocks.adapter.updateSession).toHaveBeenCalledWith(
      expect.anything(),
      'agent-1',
      'sess-1',
      { promptConfig },
    );
  });

  it('已存 Gateway secret 的 provider → 空 key 保存放行(M3)', async () => {
    (
      mocks.adapter as unknown as Record<string, unknown>
    ).getWebSearchSecretStatus = vi.fn().mockResolvedValue(['tavily']);
    (
      mocks.adapter.updateSession as ReturnType<typeof vi.fn>
    ).mockResolvedValueOnce({
      id: 'sess-1',
    });
    const res = await patchSession({
      prompt_config: { system: 'x', web_search_provider: 'tavily' },
    });
    expect(res.status).toBe(200);
    expect(mocks.adapter.updateSession).toHaveBeenCalledWith(
      expect.anything(),
      'agent-1',
      'sess-1',
      { promptConfig: { system: 'x', web_search_provider: 'tavily' } },
    );
  });

  it('需 key provider 缺 key → 400,message 含字段名', async () => {
    const res = await patchSession({
      prompt_config: {
        system: 'x',
        web_search_provider: 'search1api',
        tavily_api_key: 'other-key',
      },
    });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toContain('search1api_api_key');
  });

  it('未知 provider → 400', async () => {
    const res = await patchSession({
      prompt_config: {
        web_search_provider: 'not-a-provider',
        tavily_api_key: 'tvly-x',
      },
    });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toContain('unknown web_search_provider');
  });

  it('keyless provider 无 key → 200', async () => {
    (
      mocks.adapter.updateSession as ReturnType<typeof vi.fn>
    ).mockResolvedValueOnce({
      id: 'sess-1',
    });
    const res = await patchSession({
      prompt_config: { web_search_provider: 'anysearch' },
    });
    expect(res.status).toBe(200);
  });

  it('清除态(provider 空串)与 legacy 数据(仅 tavily key)→ 200', async () => {
    (mocks.adapter.updateSession as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ id: 'sess-1' })
      .mockResolvedValueOnce({ id: 'sess-1' });
    const res1 = await patchSession({
      prompt_config: { web_search_provider: '', anysearch_api_key: 'k' },
    });
    expect(res1.status).toBe(200);
    const res2 = await patchSession({
      prompt_config: { tavily_api_key: 'tvly-x' },
    });
    expect(res2.status).toBe(200);
  });

  it('无 prompt_config(仅 title/kb_ids)→ 200,校验不误伤', async () => {
    (
      mocks.adapter.updateSession as ReturnType<typeof vi.fn>
    ).mockResolvedValueOnce({
      id: 'sess-1',
    });
    const res = await patchSession({ title: 't', kb_ids: [] });
    expect(res.status).toBe(200);
  });

  it('camelCase 键名同样校验(webSearchProvider 缺 key → 400)', async () => {
    const res = await patchSession({
      promptConfig: { webSearchProvider: 'search1api' },
    });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toContain('search1api_api_key');
  });

  it('T4.1a ①:多 provider key 共存整包透传(写侧不 prune)', async () => {
    (
      mocks.adapter.updateSession as ReturnType<typeof vi.fn>
    ).mockResolvedValueOnce({
      id: 'sess-1',
    });
    const prompt_config = {
      web_search_provider: 'exa',
      exa_api_key: 'exa-1',
      tavily_api_key: 'tvly-kept',
      brave_api_key: 'brave-kept',
    };
    const res = await patchSession({ prompt_config });
    expect(res.status).toBe(200);
    expect(mocks.adapter.updateSession).toHaveBeenCalledWith(
      expect.anything(),
      'agent-1',
      'sess-1',
      { promptConfig: prompt_config },
    );
  });
});

// ---------------------------------------------------------------------------
// GET external-info (T4.1a 分享页聚合)
// ---------------------------------------------------------------------------
describe('GET /agents/:agentId/sessions/:sessionId/external-info (T4.1a)', () => {
  let mocks: MockSetup;
  let app: Hono<{ Variables: TestVariables }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks = createMocks();
    app = createApp(mocks);
  });

  it('TC-T41A-03:Gateway session 含 exa+key → has_web_search_provider true', async () => {
    (
      mocks.adapter.getSession as ReturnType<typeof vi.fn>
    ).mockResolvedValueOnce({
      id: 'sess-1',
      agentId: 'chat',
      title: '分享助手',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      metadata: {
        prompt_config: {
          web_search_provider: 'exa',
          exa_api_key: 'secret-exa',
          tavily_api_key: 'secret-tavily',
        },
      },
    });

    const res = await app.request(
      '/agents/chat/sessions/sess-1/external-info',
      { headers: { 'X-Backend-Id': 'tenant-1' } },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.code).toBe(0);
    expect(body.data).toEqual({
      title: '分享助手',
      avatar: undefined,
      prologue: '',
      llm_id: '',
      has_tavily_key: true,
      has_web_search_provider: true,
    });
    // TC-T41A-05:无 key 泄漏
    expect(JSON.stringify(body)).not.toMatch(/_api_key/);
    expect(JSON.stringify(body)).not.toContain('secret');
  });

  it('TC-T41A-04:无 prompt_config → flags false(不伪造可用)', async () => {
    (
      mocks.adapter.getSession as ReturnType<typeof vi.fn>
    ).mockResolvedValueOnce({
      id: 'sess-1',
      agentId: 'chat',
      title: '空配置',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    const res = await app.request(
      '/agents/chat/sessions/sess-1/external-info',
      { headers: { 'X-Backend-Id': 'tenant-1' } },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.has_web_search_provider).toBe(false);
    expect(body.data.has_tavily_key).toBe(false);
  });

  it('session 404 → 404', async () => {
    (
      mocks.adapter.getSession as ReturnType<typeof vi.fn>
    ).mockRejectedValueOnce(new Error('upstream 404 Not Found'));
    const res = await app.request(
      '/agents/chat/sessions/missing/external-info',
      { headers: { 'X-Backend-Id': 'tenant-1' } },
    );
    expect(res.status).toBe(404);
  });

  it('评审加固:跨用户/无权 session → 404 且响应体无 prompt_config/密钥', async () => {
    (
      mocks.adapter.getSession as ReturnType<typeof vi.fn>
    ).mockRejectedValueOnce(new Error('upstream 404 Not Found'));
    const res = await app.request(
      '/agents/chat/sessions/other-user-sess/external-info',
      { headers: { 'X-Backend-Id': 'tenant-1' } },
    );
    expect(res.status).toBe(404);
    const bodyText = await res.text();
    expect(bodyText).not.toMatch(/prompt_config/);
    expect(bodyText).not.toMatch(/_api_key/);
    expect(bodyText).not.toContain('secret');
  });
});

// ---------------------------------------------------------------------------
// workspace-wire: 会话工作目录转发(create + completions)
// ---------------------------------------------------------------------------

describe('workspace-wire forwarding', () => {
  let mocks: MockSetup;
  let app: Hono<{ Variables: TestVariables }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks = createMocks();
    app = createApp(mocks);
  });

  it('POST /agents/:id/sessions 转发 body.workspace 到 adapter.createSession', async () => {
    (
      mocks.adapter.createSession as ReturnType<typeof vi.fn>
    ).mockResolvedValueOnce({ id: 's-ws', agentId: 'chat' });
    const res = await app.request('/agents/chat/sessions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({ name: 'e2e 会话', workspace: '/tmp/e2e-ws-demo' }),
    });
    expect(res.status).toBe(200);
    expect(mocks.adapter.createSession).toHaveBeenCalledWith(
      expect.anything(),
      'chat',
      'e2e 会话',
      undefined,
      undefined,
      '/tmp/e2e-ws-demo',
    );
  });

  it('POST /agents/:id/sessions 空/非字符串 workspace 不透传', async () => {
    (
      mocks.adapter.createSession as ReturnType<typeof vi.fn>
    ).mockResolvedValueOnce({ id: 's-plain', agentId: 'chat' });
    const res = await app.request('/agents/chat/sessions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({ name: 's', workspace: '   ' }),
    });
    expect(res.status).toBe(200);
    expect(mocks.adapter.createSession).toHaveBeenCalledWith(
      expect.anything(),
      'chat',
      's',
      undefined,
      undefined,
      undefined,
    );
  });

  it('POST /agents/chat/completions 转发 body.workspace 到 adapter.sendMessage', async () => {
    async function* emptyStream() {
      yield {
        type: 'done' as const,
        content: '',
        answer: '',
        sessionId: 's-ws-run',
      };
    }
    (
      mocks.adapter.sendMessage as ReturnType<typeof vi.fn>
    ).mockResolvedValueOnce(emptyStream());
    const res = await app.request('/agents/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-1',
        'X-User-Id': 'user-1',
      },
      body: JSON.stringify({
        session_id: 's-ws-run',
        content: 'hello',
        agent_id: 'chat',
        workspace: '/tmp/e2e-ws-demo',
      }),
    });
    expect(res.status).toBe(200);
    expect(mocks.adapter.sendMessage).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ workspace: '/tmp/e2e-ws-demo' }),
    );
  });
});

// ---------------------------------------------------------------------------
// F-CSI-02: run_started 序列化 + active-run/status/events 路由 + messages limit 透传
// ---------------------------------------------------------------------------
describe('F-CSI-02 run_started & active-run routes', () => {
  it('serializeChunk StreamRunStarted → {event:"run_started", data:{run_id, session_id?}}', () => {
    const frame = serializeChunk({
      type: 'run_started',
      runId: 'run-1',
      sessionId: 'sess-1',
    });
    expect(frame).not.toBeNull();
    expect(JSON.parse(frame!.slice(6, -2))).toEqual({
      event: 'run_started',
      data: { run_id: 'run-1', session_id: 'sess-1' },
    });
  });

  it('serializeChunk StreamRunStarted 无 sessionId → data 仅含 run_id', () => {
    const frame = serializeChunk({ type: 'run_started', runId: 'run-2' });
    expect(JSON.parse(frame!.slice(6, -2))).toEqual({
      event: 'run_started',
      data: { run_id: 'run-2' },
    });
  });

  let mocks: MockSetup;
  let app: Hono<{ Variables: TestVariables }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks = createMocks();
    app = createApp(mocks);
  });

  it('GET /agents/:agentId/sessions/:sessionId/active-run → adapter.getActiveRun 结果', async () => {
    (mocks.adapter as { getActiveRun?: unknown }).getActiveRun = vi
      .fn()
      .mockResolvedValueOnce({
        active: true,
        runId: 'run-active',
        status: 'running',
      });
    const res = await app.request('/agents/chat/sessions/sess-1/active-run', {
      headers: { 'X-Backend-Id': 'tenant-1', 'X-User-Id': 'user-1' },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      active: true,
      runId: 'run-active',
      status: 'running',
    });
    expect(
      (
        mocks.adapter as unknown as {
          getActiveRun: ReturnType<typeof vi.fn>;
        }
      ).getActiveRun,
    ).toHaveBeenCalledWith(expect.anything(), 'chat', 'sess-1');
  });

  it('GET .../active-run:adapter 未实现 → {active:false}', async () => {
    const res = await app.request('/agents/chat/sessions/sess-1/active-run', {
      headers: { 'X-Backend-Id': 'tenant-1', 'X-User-Id': 'user-1' },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ active: false });
  });

  it('GET /agents/:agentId/runs/:runId → run 状态', async () => {
    (mocks.adapter as { getRunStatus?: unknown }).getRunStatus = vi
      .fn()
      .mockResolvedValueOnce({
        runId: 'run-1',
        status: 'completed',
        sessionId: 'sess-1',
      });
    const res = await app.request('/agents/chat/runs/run-1', {
      headers: { 'X-Backend-Id': 'tenant-1', 'X-User-Id': 'user-1' },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      runId: 'run-1',
      status: 'completed',
      sessionId: 'sess-1',
    });
  });

  it('GET /agents/:agentId/runs/:runId:adapter 未实现 → 501', async () => {
    const res = await app.request('/agents/chat/runs/run-1', {
      headers: { 'X-Backend-Id': 'tenant-1', 'X-User-Id': 'user-1' },
    });
    expect(res.status).toBe(501);
  });

  it('GET /agents/:agentId/runs/:runId/events → SSE 透传 delta + done', async () => {
    async function* resumed() {
      yield { type: 'delta' as const, content: '恢复内容' };
      yield { type: 'done' as const };
    }
    (mocks.adapter as { resumeRunEvents?: unknown }).resumeRunEvents = vi
      .fn()
      .mockResolvedValueOnce(resumed());
    const res = await app.request('/agents/chat/runs/run-1/events', {
      headers: { 'X-Backend-Id': 'tenant-1', 'X-User-Id': 'user-1' },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/event-stream');
    const text = await res.text();
    expect(text).toContain('"event":"message"');
    expect(text).toContain('恢复内容');
    expect(text).toContain('"event":"workflow_finished"');
  });

  it('GET .../messages?limit=10000 → 作为 options 第四参透传 adapter', async () => {
    (
      mocks.adapter.getSessionMessages as ReturnType<typeof vi.fn>
    ).mockResolvedValueOnce([{ id: 1, role: 'user', content: 'hi' }]);
    const res = await app.request(
      '/agents/chat/sessions/sess-1/messages?limit=10000&after_seq=3',
      {
        headers: { 'X-Backend-Id': 'tenant-1', 'X-User-Id': 'user-1' },
      },
    );
    expect(res.status).toBe(200);
    expect(mocks.adapter.getSessionMessages).toHaveBeenCalledWith(
      expect.anything(),
      'chat',
      'sess-1',
      { limit: 10000, afterSeq: 3 },
    );
  });

  it('GET .../messages 无 query → 沿用三参数调用(兼容既有 fake adapter 断言)', async () => {
    (
      mocks.adapter.getSessionMessages as ReturnType<typeof vi.fn>
    ).mockResolvedValueOnce([]);
    const res = await app.request('/agents/chat/sessions/sess-1/messages', {
      headers: { 'X-Backend-Id': 'tenant-1', 'X-User-Id': 'user-1' },
    });
    expect(res.status).toBe(200);
    expect(mocks.adapter.getSessionMessages).toHaveBeenCalledWith(
      expect.anything(),
      'chat',
      'sess-1',
    );
  });
});

// ---------------------------------------------------------------------------
// SEC-CSI-03: run 状态/事件路由归属校验 + streamChunksAsSSE run_started 注册
// ---------------------------------------------------------------------------
describe('SEC-CSI-03 run read ownership', () => {
  let mocks: MockSetup;
  let app: Hono<{ Variables: TestVariables }>;

  beforeEach(() => {
    vi.clearAllMocks();
    _clearRunRegistryForTests();
    mocks = createMocks();
    (mocks.adapter as unknown as { getRunStatus?: unknown }).getRunStatus =
      vi.fn();
    (
      mocks.adapter as unknown as { resumeRunEvents?: unknown }
    ).resumeRunEvents = vi.fn();
    app = createApp(mocks);
  });

  it('未注册 run + 无成员身份(profile 无身份) → 404,不调用 adapter', async () => {
    const res = await app.request('/agents/chat/runs/run_unknown_1', {
      headers: { 'X-Backend-Id': 'tenant-1', 'X-User-Id': 'user-1' },
    });
    expect(res.status).toBe(404);
    expect(
      (mocks.adapter as unknown as { getRunStatus: ReturnType<typeof vi.fn> })
        .getRunStatus,
    ).not.toHaveBeenCalled();
  });

  it('未注册 run + 事件流 → 404,不调用 adapter.resumeRunEvents', async () => {
    const res = await app.request('/agents/chat/runs/run_unknown_2/events', {
      headers: { 'X-Backend-Id': 'tenant-1', 'X-User-Id': 'user-1' },
    });
    expect(res.status).toBe(404);
    expect(
      (
        mocks.adapter as unknown as {
          resumeRunEvents: ReturnType<typeof vi.fn>;
        }
      ).resumeRunEvents,
    ).not.toHaveBeenCalled();
  });

  it('非法 runId(含非法字符)→ 400', async () => {
    const res = await app.request('/agents/chat/runs/bad!run', {
      headers: { 'X-Backend-Id': 'tenant-1', 'X-User-Id': 'user-1' },
    });
    expect(res.status).toBe(400);
    expect(
      (mocks.adapter as unknown as { getRunStatus: ReturnType<typeof vi.fn> })
        .getRunStatus,
    ).not.toHaveBeenCalled();
  });

  it('已注册且同 backend 的 run(无 member 记录)→ 路由可调用 adapter(既有兼容路径)', async () => {
    registerRun('run_known_1', 'tenant-1', '');
    (
      mocks.adapter as unknown as { getRunStatus: ReturnType<typeof vi.fn> }
    ).getRunStatus.mockResolvedValueOnce({
      runId: 'run_known_1',
      status: 'completed',
    });
    const res = await app.request('/agents/chat/runs/run_known_1', {
      headers: { 'X-Backend-Id': 'tenant-1', 'X-User-Id': 'user-1' },
    });
    expect(res.status).toBe(200);
  });

  it('streamChunksAsSSE 收到 run_started 时登记 run(含 memberId),跨成员读取被拒', async () => {
    const chunks: StreamChunk[] = [
      { type: 'run_started', runId: 'run_reg_1', sessionId: 'sess-1' },
      { type: 'done' },
    ];
    const mockContext = {
      req: { raw: { signal: new AbortController().signal } },
      get: (key: string) =>
        key === 'backendContext'
          ? { backendId: 'tenant-1', userId: 'u', intellectUserId: 'mem_alice' }
          : undefined,
    } as unknown as Parameters<typeof streamChunksAsSSE>[0];
    async function* gen(): AsyncIterable<StreamChunk> {
      for (const c of chunks) yield c;
    }
    const response = await streamChunksAsSSE(mockContext, gen());
    await response.text();
    // 同成员可读
    expect(
      verifyRunReadAccess('run_reg_1', 'tenant-1', 'mem_alice').allowed,
    ).toBe(true);
    // 跨成员被拒
    expect(
      verifyRunReadAccess('run_reg_1', 'tenant-1', 'mem_bob').allowed,
    ).toBe(false);
    // 跨租户被拒
    expect(
      verifyRunReadAccess('run_reg_1', 'tenant-2', 'mem_alice').allowed,
    ).toBe(false);
  });
});
