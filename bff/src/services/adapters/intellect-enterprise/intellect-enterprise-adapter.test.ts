// Multi-Harness P3 US1: IntellectEnterpriseAdapter 单元测试。
// Constitution Principle VII (Test-First) + V (Tenant Isolation) + VIII (API_SERVER_KEY)。

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HarnessBackend } from '../../../types/harness';
import type { StreamChunk } from '../../../types/stream';
import type { BackendContext } from '../../../types/tenant';
import {
  makeStream,
  runEventsCommunityInteractiveFrames,
} from './fixtures/sse-streams';
import { IntellectBackendError, IntellectNotFoundError } from './http-client';
import { IntellectEnterpriseAdapter } from './intellect-enterprise-adapter';

function toReadableStream(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      chunks.forEach((c) => controller.enqueue(c));
      controller.close();
    },
  });
}

// Mock httpClient 工厂方法
const httpClientMock = {
  request: vi.fn(),
  requestStream: vi.fn(),
  requestGetStream: vi.fn(),
};

vi.mock('./http-client', () => ({
  IntellectEnterpriseHttpClient: vi.fn(() => httpClientMock),
  IntellectNotFoundError: class IntellectNotFoundError extends Error {
    readonly status = 404;
    constructor(m: string) {
      super(m);
      this.name = 'IntellectNotFoundError';
    }
  },
  IntellectBackendError: class IntellectBackendError extends Error {
    readonly status: number;
    constructor(m: string, s: number) {
      super(m);
      this.name = 'IntellectBackendError';
      this.status = s;
    }
  },
}));

const backend: HarnessBackend = {
  id: 'intellect-enterprise-default',
  name: 'Intellect Enterprise Default',
  type: 'intellect-enterprise',
  endpoint: 'http://localhost:9091',
  adminTokenEnvVar: 'HARNESS_INTELLECT_ENTERPRISE_ADMIN_TOKEN',
  capabilities: {
    canvas: false,
    knowledgeBase: false,
    memory: true,
    mcp: true,
    multiTenant: true,
    modelManagement: false,
  },
  adminToken: 'test-api-server-key',
};

const ctx: BackendContext = {
  backendId: 'tenant-001',
  userId: 'user-001',
  intellectTeamId: 'team-abc',
  intellectProjectId: 'project-xyz',
};

describe('IntellectEnterpriseAdapter', () => {
  let adapter: IntellectEnterpriseAdapter;

  beforeEach(() => {
    vi.clearAllMocks();
    adapter = new IntellectEnterpriseAdapter(backend);
  });

  // -----------------------------------------------------------------------
  // US1: healthCheck / listAgents / discoverCapabilities
  // -----------------------------------------------------------------------

  describe('healthCheck', () => {
    it('GET /health 返回 200 → true', async () => {
      httpClientMock.request.mockResolvedValueOnce({ status: 'ok' });
      const res = await adapter.healthCheck();
      expect(res).toBe(true);
      expect(httpClientMock.request).toHaveBeenCalledWith(
        'GET',
        '/health',
        expect.any(Object),
      );
    });

    it('healthCheck 不抛异常(后端不可达返回 false)', async () => {
      httpClientMock.request.mockRejectedValueOnce(
        new IntellectBackendError('network error', 502),
      );
      const res = await adapter.healthCheck();
      expect(res).toBe(false);
    });

    it('healthCheck 404 也返回 false(不抛异常)', async () => {
      httpClientMock.request.mockRejectedValueOnce(
        new IntellectNotFoundError('/health'),
      );
      const res = await adapter.healthCheck();
      expect(res).toBe(false);
    });
  });

  describe('listAgents', () => {
    it('GET /v1/models 返回 AgentSummary[]', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        data: [
          { id: 'coder', name: 'Coder Agent', description: '编码助手' },
          { id: 'analyst', name: 'Analyst' },
        ],
      });
      const res = await adapter.listAgents(ctx);
      expect(res).toHaveLength(2);
      expect(res[0]).toEqual({
        id: 'coder',
        name: 'Coder Agent',
        description: '编码助手',
      });
    });

    it('后端不可达(网络错误)返回空数组 + 不抛异常', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      httpClientMock.request.mockRejectedValueOnce(
        new IntellectBackendError('network', 502),
      );
      const res = await adapter.listAgents(ctx);
      expect(res).toEqual([]);
      expect(warnSpy).toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('404 返回空数组 + 不抛异常', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      httpClientMock.request.mockRejectedValueOnce(
        new IntellectNotFoundError('/v1/models'),
      );
      const res = await adapter.listAgents(ctx);
      expect(res).toEqual([]);
      warnSpy.mockRestore();
    });
  });

  describe('discoverCapabilities', () => {
    it('GET /v1/capabilities 成功 → 映射为 HarnessCapabilities', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        canvas: false,
        knowledgeBase: false,
        memory: true,
        mcp: true,
        multiTenant: true,
        modelManagement: false,
      });
      const res = await adapter.discoverCapabilities();
      expect(res.multiTenant).toBe(true);
      expect(res.canvas).toBe(false);
    });

    it('404 → 降级返回硬编码默认能力', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      httpClientMock.request.mockRejectedValueOnce(
        new IntellectNotFoundError('/v1/capabilities'),
      );
      const res = await adapter.discoverCapabilities();
      // 默认能力(research.md R4)
      expect(res).toEqual({
        canvas: false,
        knowledgeBase: false,
        memory: true,
        mcp: true,
        multiTenant: true,
        modelManagement: false,
      });
      expect(warnSpy).toHaveBeenCalled();
      warnSpy.mockRestore();
    });
  });

  // -----------------------------------------------------------------------
  // US2: Session CRUD (intellect-team /api/sessions,不嵌套在 agent 下)
  // -----------------------------------------------------------------------

  describe('createSession', () => {
    it('POST /api/sessions 带 title → 返回 Session', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        id: 'sess-1',
        title: '测试会话',
        created_at: '2026-06-26T10:00:00Z',
        updated_at: '2026-06-26T10:00:00Z',
      });
      const res = await adapter.createSession(ctx, 'agent-1', '测试会话');
      expect(res.id).toBe('sess-1');
      expect(res.title).toBe('测试会话');
      expect(res.agentId).toBe('agent-1');
      // body 含 title
      const [, , , body] = httpClientMock.request.mock.calls[0];
      expect(body).toEqual({ title: '测试会话' });
    });

    it('无 title 时 body 为空对象', async () => {
      httpClientMock.request.mockResolvedValueOnce({ id: 'sess-2' });
      await adapter.createSession(ctx, 'agent-1');
      const [, , , body] = httpClientMock.request.mock.calls[0];
      expect(body).toEqual({});
    });

    // X-T1 P1-1: 兼容 Python 对齐后 {session_id} 格式(M1 核心目标)
    it('X-T1: POST 响应顶层 {session_id} 格式(Python 对齐后) → 提取 session_id', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        session_id: 'sess-python-1',
        title: 'Python 对齐格式',
      });
      const res = await adapter.createSession(
        ctx,
        'agent-1',
        'Python 对齐格式',
      );
      expect(res.id).toBe('sess-python-1');
      expect(res.title).toBe('Python 对齐格式');
      expect(res.agentId).toBe('agent-1');
    });

    // X-T1 P1-1: 兼容 Python 当前 {session:{id}} 嵌套格式(M1 现状)
    it('X-T1: POST 响应 {session:{id}} 嵌套格式(Python 当前) → 解包并提取 id', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        object: 'intellect.session',
        session: {
          id: 'sess-nested-1',
          title: '嵌套格式',
          started_at: 1785241917.0,
          ended_at: 1785249148.0,
        },
      });
      const res = await adapter.createSession(ctx, 'agent-1', '嵌套格式');
      expect(res.id).toBe('sess-nested-1');
      expect(res.title).toBe('嵌套格式');
      // 1785241917 秒 → 2026-07-28T12:31:57.000Z
      expect(res.createdAt).toBe('2026-07-28T12:31:57.000Z');
    });

    // X-T1 P1-1: 兼容嵌套 + session_id 组合格式
    it('X-T1: POST 响应 {session:{session_id}} 嵌套+session_id 格式 → 解包并提取 session_id', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        object: 'intellect.session',
        session: {
          session_id: 'sess-nested-sid-1',
          title: '嵌套 session_id',
        },
      });
      const res = await adapter.createSession(ctx, 'agent-1');
      expect(res.id).toBe('sess-nested-sid-1');
      expect(res.title).toBe('嵌套 session_id');
    });

    // X-T1 P1-1: 响应缺少 id/session_id → 兜底为空字符串(防御性)
    it('X-T1: POST 响应既无 id 也无 session_id → 兜底空字符串', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        object: 'intellect.session',
      });
      const res = await adapter.createSession(ctx, 'agent-1');
      expect(res.id).toBe('');
    });
  });

  describe('getSession', () => {
    it('GET /api/sessions/{id} → 返回 Session', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        id: 'sess-1',
        title: 't1',
        created_at: '2026-06-26T10:00:00Z',
        updated_at: '2026-06-26T10:00:00Z',
      });
      const res = await adapter.getSession(ctx, 'agent-1', 'sess-1');
      expect(res.id).toBe('sess-1');
      expect(res.agentId).toBe('agent-1');
    });

    it('Gateway 实际响应 {session:{...}} 包裹格式 → 解包并归一化', async () => {
      // Gateway GET /api/sessions/{id} 实际返回 {object, session:{id, title, started_at, ended_at, ...}}
      httpClientMock.request.mockResolvedValueOnce({
        object: 'intellect.session',
        session: {
          id: 'api_1785241916_xxx',
          title: '继续任务待定',
          started_at: 1785241917.0,
          ended_at: 1785249148.0,
          message_count: 25,
        },
      });
      const res = await adapter.getSession(ctx, 'chat', 'api_1785241916_xxx');
      expect(res.id).toBe('api_1785241916_xxx');
      expect(res.title).toBe('继续任务待定');
      // 1785241917 秒 (Unix) → 2026-07-28T12:31:57.000Z
      expect(res.createdAt).toBe('2026-07-28T12:31:57.000Z');
      // 1785249148 秒 (Unix) → 2026-07-28T14:32:28.000Z
      expect(res.updatedAt).toBe('2026-07-28T14:32:28.000Z');
    });

    it('T4.1a TC-T41A-06:prompt_config/kb_ids 经 metadata 透传', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        object: 'intellect.session',
        session: {
          id: 'sess-pc',
          title: 'with-pc',
          started_at: 1785241917.0,
          ended_at: 1785241917.0,
          prompt_config: {
            web_search_provider: 'anysearch',
            tavily_api_key: 'keep-me',
          },
          web_search_configured_providers: ['anysearch', 'tavily'],
          kb_ids: ['kb-a'],
        },
      });
      const res = await adapter.getSession(ctx, 'chat', 'sess-pc');
      expect(res.metadata?.prompt_config).toEqual({
        web_search_provider: 'anysearch',
        tavily_api_key: 'keep-me',
      });
      expect(res.metadata?.web_search_configured_providers).toEqual([
        'anysearch',
        'tavily',
      ]);
      expect(res.metadata?.kb_ids).toEqual(['kb-a']);
    });

    it('评审加固:跨用户/不存在 session → 404 且不泄漏 prompt_config', async () => {
      httpClientMock.request.mockRejectedValueOnce(
        new IntellectNotFoundError('/api/sessions/other-user'),
      );
      await expect(
        adapter.getSession(ctx, 'chat', 'other-user'),
      ).rejects.toThrow(IntellectNotFoundError);
    });

    it('404 抛 IntellectNotFoundError(不降级,与 listMessages 不同)', async () => {
      httpClientMock.request.mockRejectedValueOnce(
        new IntellectNotFoundError('/api/sessions/x'),
      );
      await expect(
        adapter.getSession(ctx, 'agent-1', 'nonexistent'),
      ).rejects.toThrow(IntellectNotFoundError);
    });
  });

  describe('deleteSession', () => {
    it('DELETE /api/sessions/{id} → void', async () => {
      httpClientMock.request.mockResolvedValueOnce(undefined);
      await adapter.deleteSession(ctx, 'agent-1', 'sess-1');
      expect(httpClientMock.request).toHaveBeenCalledWith(
        'DELETE',
        '/api/sessions/sess-1',
        ctx,
      );
    });
  });

  it('T4.2/M3 getWebSearchSecretStatus 只读 provider 元数据', async () => {
    httpClientMock.request.mockResolvedValueOnce({
      items: [
        { provider: 'tavily', configured: true, key_version: 1 },
        { provider: 'exa', configured: true, key_version: 2 },
        { provider: 42 },
      ],
    });
    const providers = await adapter.getWebSearchSecretStatus(
      ctx,
      'chat',
      'sess-m3',
    );
    expect(providers).toEqual(['tavily', 'exa']);
    expect(httpClientMock.request).toHaveBeenCalledWith(
      'GET',
      '/api/sessions/sess-m3/web-search-secrets',
      ctx,
    );
  });

  // X-T1 P1-2: updateSession 调用 normalizeSession,需覆盖嵌套格式
  describe('updateSession', () => {
    it('PATCH /api/sessions/{id} 扁平响应 → 返回 Session', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        id: 'sess-1',
        title: '新标题',
        updated_at: '2026-07-29T10:00:00Z',
      });
      const res = await adapter.updateSession(ctx, 'agent-1', 'sess-1', {
        title: '新标题',
      });
      expect(httpClientMock.request).toHaveBeenCalledWith(
        'PATCH',
        '/api/sessions/sess-1',
        ctx,
        { title: '新标题' },
      );
      expect(res.id).toBe('sess-1');
      expect(res.title).toBe('新标题');
      expect(res.agentId).toBe('agent-1');
    });

    it('X-T1: PATCH 响应 {session:{...}} 嵌套格式 → 解包并归一化', async () => {
      // Gateway PATCH /api/sessions/{id} 实际返回 {object, session:{id, title, started_at, ended_at}}
      httpClientMock.request.mockResolvedValueOnce({
        object: 'intellect.session',
        session: {
          id: 'sess-nested-patch',
          title: 'PATCH 嵌套标题',
          started_at: 1785241917.0,
          ended_at: 1785249148.0,
        },
      });
      const res = await adapter.updateSession(
        ctx,
        'agent-1',
        'sess-nested-patch',
        { title: 'PATCH 嵌套标题' },
      );
      expect(res.id).toBe('sess-nested-patch');
      expect(res.title).toBe('PATCH 嵌套标题');
      // 1785241917 秒 → 2026-07-28T12:31:57.000Z
      expect(res.createdAt).toBe('2026-07-28T12:31:57.000Z');
      expect(res.updatedAt).toBe('2026-07-28T14:32:28.000Z');
    });

    it('title 为 undefined 时 body 不含 title 字段', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        id: 'sess-1',
        title: 't',
      });
      await adapter.updateSession(ctx, 'agent-1', 'sess-1', {});
      const [, , , body] = httpClientMock.request.mock.calls[0];
      expect(body).toEqual({});
    });

    it('T2.10:kbIds/promptConfig → 透传为 snake_case kb_ids/prompt_config', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        id: 'sess-1',
        title: 't',
      });
      await adapter.updateSession(ctx, 'agent-1', 'sess-1', {
        kbIds: ['kb-1'],
        promptConfig: { system: 'sys', web_search: { provider: 'tavily' } },
      });
      expect(httpClientMock.request).toHaveBeenCalledWith(
        'PATCH',
        '/api/sessions/sess-1',
        ctx,
        {
          kb_ids: ['kb-1'],
          prompt_config: { system: 'sys', web_search: { provider: 'tavily' } },
        },
      );
    });

    it('T4.2: 只发一次 PATCH,空白 key 去掉,非空 key 留给 Gateway', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        id: 'sess-1',
        title: 't',
      });
      await adapter.updateSession(ctx, 'agent-1', 'sess-1', {
        promptConfig: {
          web_search_provider: 'tavily',
          tavily_api_key: 'tvly-secret',
          exa_api_key: '   ',
          prologue: 'hi',
        },
      });
      expect(httpClientMock.request).toHaveBeenCalledTimes(1);
      expect(httpClientMock.request).toHaveBeenCalledWith(
        'PATCH',
        '/api/sessions/sess-1',
        ctx,
        {
          prompt_config: {
            web_search_provider: 'tavily',
            tavily_api_key: 'tvly-secret',
            prologue: 'hi',
          },
        },
      );
    });

    it('T4.2: 仅空白 key 时 PATCH 不含该字段,也不另发 PUT', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        id: 'sess-1',
        title: 't',
      });
      await adapter.updateSession(ctx, 'agent-1', 'sess-1', {
        promptConfig: {
          web_search_provider: 'tavily',
          tavily_api_key: '',
        },
      });
      expect(httpClientMock.request).toHaveBeenCalledTimes(1);
      expect(httpClientMock.request).toHaveBeenCalledWith(
        'PATCH',
        '/api/sessions/sess-1',
        ctx,
        {
          prompt_config: { web_search_provider: 'tavily' },
        },
      );
    });
  });

  describe('listSessions', () => {
    it('GET /api/sessions → 返回 Session[]', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        data: [
          { id: 's1', title: 't1', created_at: '2026-01-01T00:00:00Z' },
          { id: 's2', title: 't2', created_at: '2026-01-02T00:00:00Z' },
        ],
      });
      const res = await adapter.listSessions(ctx, 'agent-1');
      expect(res).toHaveLength(2);
      expect(res[0].id).toBe('s1');
      expect(res[0].agentId).toBe('agent-1');
    });

    // X-T1 P1-3: Rust gateway 实际返回 {sessions:[...]} 格式
    it('X-T1: Rust gateway 响应 {sessions:[...]} 格式 → 正确提取', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        sessions: [
          { id: 'gw-1', title: 'gateway 会话 1', started_at: 1785241917.0 },
          { id: 'gw-2', title: 'gateway 会话 2', started_at: 1785249148.0 },
        ],
      });
      const res = await adapter.listSessions(ctx, 'agent-1');
      expect(res).toHaveLength(2);
      expect(res[0].id).toBe('gw-1');
      expect(res[0].title).toBe('gateway 会话 1');
      // 1785241917 秒 → 2026-07-28T12:31:57.000Z
      expect(res[0].createdAt).toBe('2026-07-28T12:31:57.000Z');
      expect(res[1].id).toBe('gw-2');
    });

    it('响应为数组格式也兼容', async () => {
      httpClientMock.request.mockResolvedValueOnce([{ id: 's1', title: 't1' }]);
      const res = await adapter.listSessions(ctx, 'agent-1');
      expect(res).toHaveLength(1);
      expect(res[0].id).toBe('s1');
    });

    it('评审加固:listSessions 脱敏 *_api_key,保留 provider', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        sessions: [
          {
            id: 's1',
            title: 't1',
            started_at: 1785241917.0,
            prompt_config: {
              web_search_provider: 'exa',
              exa_api_key: 'secret-exa',
              system: 'keep-me',
            },
          },
        ],
      });
      const res = await adapter.listSessions(ctx, 'chat');
      expect(res[0].metadata?.prompt_config).toEqual({
        web_search_provider: 'exa',
        system: 'keep-me',
      });
      expect(JSON.stringify(res)).not.toContain('secret');
    });
  });

  // -----------------------------------------------------------------------
  // US3: sendMessage (v1.3.0 /v1/runs 流式对话)
  // -----------------------------------------------------------------------

  describe('sendMessage', () => {
    it('v1.3.0 /v1/runs 流程:POST /v1/runs + GET /v1/runs/{run_id}/events', async () => {
      // Step 1: mock POST /v1/runs 返回 run_id
      httpClientMock.request.mockResolvedValueOnce({
        run_id: 'run-abc',
        status: 'started',
        session_id: 'sess-1',
      });
      // Step 2: mock GET /v1/runs/{run_id}/events 返回 SSE 流(run.completed 终态)
      const sseBytes = new TextEncoder().encode(
        `data: ${JSON.stringify({
          event: 'run.completed',
          run_id: 'run-abc',
          timestamp: 2.0,
          usage: { prompt_tokens: 1, completion_tokens: 1 },
        })}\n\n`,
      );
      const mockStream = new ReadableStream({
        start(controller) {
          controller.enqueue(sseBytes);
          controller.close();
        },
      });
      httpClientMock.requestGetStream.mockResolvedValueOnce(mockStream);

      const iterable = await adapter.sendMessage(ctx, {
        sessionId: 'sess-1',
        content: '你好',
        agentId: 'agent-1',
      });

      // 验证 POST /v1/runs 调用参数
      expect(httpClientMock.request).toHaveBeenCalledWith(
        'POST',
        '/v1/runs',
        ctx,
        expect.objectContaining({
          input: '你好',
          session_id: 'sess-1',
        }),
      );

      // 验证 GET /v1/runs/{run_id}/events 调用参数
      expect(httpClientMock.requestGetStream).toHaveBeenCalledWith(
        '/v1/runs/run-abc/events',
        ctx,
      );

      // 消费迭代器:run_started(v1.5.0) + usage + done chunks
      const chunks: unknown[] = [];
      for await (const c of iterable) chunks.push(c);
      expect(chunks).toHaveLength(3);
      expect(chunks[0]).toMatchObject({
        type: 'run_started',
        runId: 'run-abc',
        sessionId: 'sess-1',
      });
      expect((chunks[1] as { type: string }).type).toBe('usage');
      expect((chunks[2] as { type: string }).type).toBe('done');
    });

    it('F-CSI-02: sendMessage 首 chunk 为 run_started(含 runId/sessionId)', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        run_id: 'run-head',
        status: 'started',
        session_id: 'sess-head',
      });
      const sseBytes = new TextEncoder().encode(
        `data: ${JSON.stringify({
          event: 'run.completed',
          run_id: 'run-head',
          timestamp: 2.0,
        })}\n\n`,
      );
      httpClientMock.requestGetStream.mockResolvedValueOnce(
        new ReadableStream({
          start(controller) {
            controller.enqueue(sseBytes);
            controller.close();
          },
        }),
      );
      const iterable = await adapter.sendMessage(ctx, {
        sessionId: 'sess-head',
        content: 'hi',
      });
      const iterator = (iterable as AsyncIterable<unknown>)[
        Symbol.asyncIterator
      ]();
      const first = (await iterator.next()).value;
      expect(first).toEqual({
        type: 'run_started',
        runId: 'run-head',
        sessionId: 'sess-head',
      });
    });

    it('POST /v1/runs 响应缺 run_id → 抛 IntellectBackendError', async () => {
      httpClientMock.request.mockResolvedValueOnce({ status: 'started' });

      await expect(
        adapter.sendMessage(ctx, {
          sessionId: 'sess-1',
          content: 'hi',
        }),
      ).rejects.toThrow(IntellectBackendError);
    });

    // 深链一致性:网关改发 session_id 时必须告警(前端 URL 仍持旧 id,后续 GET 404)
    it('网关返回 session_id 与请求不一致 → console.warn 含双方 id', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      httpClientMock.request.mockResolvedValueOnce({
        run_id: 'run-drift',
        status: 'started',
        session_id: 'api_new_session',
      });
      const sseBytes = new TextEncoder().encode(
        `data: ${JSON.stringify({
          event: 'run.completed',
          run_id: 'run-drift',
          timestamp: 2.0,
        })}\n\n`,
      );
      const mockStream = new ReadableStream({
        start(controller) {
          controller.enqueue(sseBytes);
          controller.close();
        },
      });
      httpClientMock.requestGetStream.mockResolvedValueOnce(mockStream);

      const iterable = await adapter.sendMessage(ctx, {
        sessionId: 'api_old_session',
        content: 'hi',
      });
      for await (const _c of iterable) {
        // 消费流
      }

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('api_old_session'),
      );
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('api_new_session'),
      );
      warnSpy.mockRestore();
    });

    // 日志注入防护:请求体可控的 session_id 含换行时,日志不得出现未转义换行
    it('session_id 含控制字符 → 日志经 JSON 转义,无裸换行', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      httpClientMock.request.mockResolvedValueOnce({
        run_id: 'run-inject',
        session_id: 'api_clean',
      });
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode(
              `data: ${JSON.stringify({
                event: 'run.completed',
                run_id: 'run-inject',
                timestamp: 2.0,
              })}\n\n`,
            ),
          );
          controller.close();
        },
      });
      httpClientMock.requestGetStream.mockResolvedValueOnce(stream);

      const iterable = await adapter.sendMessage(ctx, {
        sessionId: 'evil\nFAKE LOG LINE\n',
        content: 'hi',
      });
      for await (const _c of iterable) {
        // 消费流
      }

      expect(warnSpy).toHaveBeenCalledTimes(1);
      const logged = warnSpy.mock.calls[0][0] as string;
      // 注入串被转义为字面 \n,不产生真实换行
      expect(logged).not.toContain('\nFAKE');
      expect(logged).toContain('FAKE LOG LINE');
      warnSpy.mockRestore();
    });

    it('网关返回 session_id 与请求一致 / 响应无 session_id → 不告警', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      // 场景 1:一致
      httpClientMock.request.mockResolvedValueOnce({
        run_id: 'run-ok',
        session_id: 'sess-1',
      });
      const stream1 = new ReadableStream({
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode(
              `data: ${JSON.stringify({
                event: 'run.completed',
                run_id: 'run-ok',
                timestamp: 2.0,
              })}\n\n`,
            ),
          );
          controller.close();
        },
      });
      httpClientMock.requestGetStream.mockResolvedValueOnce(stream1);
      const iterable1 = await adapter.sendMessage(ctx, {
        sessionId: 'sess-1',
        content: 'hi',
      });
      for await (const _c of iterable1) {
        // 消费流
      }

      // 场景 2:响应无 session_id 字段
      httpClientMock.request.mockResolvedValueOnce({ run_id: 'run-no-sid' });
      const stream2 = new ReadableStream({
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode(
              `data: ${JSON.stringify({
                event: 'run.completed',
                run_id: 'run-no-sid',
                timestamp: 2.0,
              })}\n\n`,
            ),
          );
          controller.close();
        },
      });
      httpClientMock.requestGetStream.mockResolvedValueOnce(stream2);
      const iterable2 = await adapter.sendMessage(ctx, {
        sessionId: 'sess-1',
        content: 'hi',
      });
      for await (const _c of iterable2) {
        // 消费流
      }

      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('Team/Project 组织隔离头通过 ctx 传入(Principle V)', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        run_id: 'run-ctx',
        status: 'started',
      });
      const sseBytes = new TextEncoder().encode(
        `data: ${JSON.stringify({
          event: 'run.completed',
          run_id: 'run-ctx',
          timestamp: 2.0,
          usage: { prompt_tokens: 1, completion_tokens: 1 },
        })}\n\n`,
      );
      const mockStream = new ReadableStream({
        start(controller) {
          controller.enqueue(sseBytes);
          controller.close();
        },
      });
      httpClientMock.requestGetStream.mockResolvedValueOnce(mockStream);

      await adapter.sendMessage(ctx, {
        sessionId: 'sess-1',
        content: 'hi',
      });

      // ctx 含 intellectTeamId/intellectProjectId,httpClient 内部注入头
      const [method, path, passedCtx] = httpClientMock.request.mock.calls[0];
      expect(method).toBe('POST');
      expect(path).toBe('/v1/runs');
      expect(passedCtx.intellectTeamId).toBe('team-abc');
      expect(passedCtx.intellectProjectId).toBe('project-xyz');
    });
  });

  // -----------------------------------------------------------------------
  // v1.3.0: submitApproval
  // -----------------------------------------------------------------------

  describe('submitApproval', () => {
    it('POST /v1/runs/{run_id}/approval → 返回审批响应', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        object: 'intellect.run.approval_response',
        run_id: 'run-3',
        choice: 'once',
        resolved: 1,
      });

      const res = await adapter.submitApproval(ctx, 'run-3', 'once');

      expect(httpClientMock.request).toHaveBeenCalledWith(
        'POST',
        '/v1/runs/run-3/approval',
        ctx,
        { choice: 'once' },
      );
      expect(res).toEqual({
        runId: 'run-3',
        choice: 'once',
        resolved: 1,
      });
    });

    it('响应缺 run_id → 用入参 runId 兜底', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        choice: 'deny',
        resolved: 0,
      });

      const res = await adapter.submitApproval(ctx, 'run-fallback', 'deny');
      expect(res.runId).toBe('run-fallback');
      expect(res.choice).toBe('deny');
      expect(res.resolved).toBe(0);
    });

    it('响应 choice 无效 → 抛 IntellectBackendError', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        run_id: 'run-bad',
        choice: 'invalid',
        resolved: 0,
      });

      await expect(
        adapter.submitApproval(ctx, 'run-bad', 'once'),
      ).rejects.toThrow(IntellectBackendError);
    });

    it('响应缺 resolved → 默认 0', async () => {
      httpClientMock.request.mockResolvedValueOnce({
        run_id: 'run-no-resolved',
        choice: 'session',
      });

      const res = await adapter.submitApproval(
        ctx,
        'run-no-resolved',
        'session',
      );
      expect(res.resolved).toBe(0);
    });
  });

  // -----------------------------------------------------------------------
  // v1.4.0: submitClarify
  // -----------------------------------------------------------------------

  describe('submitClarify', () => {
    it('POST /v1/chat/completions/{session_id}/clarify → 返回 {status:"ok"}', async () => {
      httpClientMock.request.mockResolvedValueOnce({ status: 'ok' });

      const res = await adapter.submitClarify(
        ctx,
        'sess-1',
        'sess-1:1700000000000',
        '使用 React 实现',
      );

      expect(httpClientMock.request).toHaveBeenCalledWith(
        'POST',
        '/v1/chat/completions/sess-1/clarify',
        ctx,
        { clarify_id: 'sess-1:1700000000000', answer: '使用 React 实现' },
      );
      expect(res).toEqual({ status: 'ok' });
    });

    it('响应缺 status → 兜底返回 "ok"', async () => {
      // Gateway 异常响应不含 status 字段时,adapter 兜底为 "ok"
      httpClientMock.request.mockResolvedValueOnce({});

      const res = await adapter.submitClarify(
        ctx,
        'sess-2',
        'sess-2:1700000000001',
        '自由文本答案',
      );
      expect(res.status).toBe('ok');
    });

    it('sessionId 含特殊字符 → URL 编码', async () => {
      httpClientMock.request.mockResolvedValueOnce({ status: 'ok' });

      await adapter.submitClarify(
        ctx,
        'sess/with:special',
        'sess/with:special:1',
        'answer',
      );

      const [, path] = httpClientMock.request.mock.calls[0];
      // encodeURIComponent 编码 / 和 :
      expect(path).toBe('/v1/chat/completions/sess%2Fwith%3Aspecial/clarify');
    });

    it('上游 404(无活跃 clarify)→ 抛 IntellectBackendError(由 http-client 转)', async () => {
      httpClientMock.request.mockRejectedValueOnce(
        new IntellectBackendError(
          'POST /v1/chat/completions/sess-1/clarify → 404',
          404,
        ),
      );

      await expect(
        adapter.submitClarify(ctx, 'sess-1', 'sess-1:1', 'answer'),
      ).rejects.toThrow(IntellectBackendError);
    });

    it('响应 status 为非 string 类型(如 null/object)→ 抛 IntellectBackendError(不掩盖上游错误)', async () => {
      // M9 修复:非 string status 表示上游异常,不应兜底为 "ok" 掩盖错误
      httpClientMock.request.mockResolvedValueOnce({
        status: { error: 'internal' },
      });

      await expect(
        adapter.submitClarify(ctx, 'sess-1', 'sess-1:1', 'answer'),
      ).rejects.toThrow(IntellectBackendError);
    });
  });
});

// ---------------------------------------------------------------------------
// P1-S1/S2/S5 加固:cancelMessage / submitClarify 租户作用域与路径自适应
// ---------------------------------------------------------------------------

describe('IntellectEnterpriseAdapter cancelMessage/submitClarify 加固', () => {
  let adapter: IntellectEnterpriseAdapter;
  const ctxB: BackendContext = { backendId: 'tenant-001', userId: 'user-001' };
  const ctxOther: BackendContext = {
    backendId: 'tenant-002',
    userId: 'user-002',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    adapter = new IntellectEnterpriseAdapter(backend);
  });

  /** 通过 sendMessage 预置 sessionRuns(POST /v1/runs → run-x;events 流为社区交互夹具) */
  async function sendMessageWithStream(): Promise<AsyncIterable<StreamChunk>> {
    httpClientMock.request.mockResolvedValueOnce({
      run_id: 'run-x',
      status: 'started',
    });
    httpClientMock.requestGetStream.mockResolvedValueOnce(
      toReadableStream(makeStream(runEventsCommunityInteractiveFrames)),
    );
    return adapter.sendMessage(ctxB, {
      sessionId: 'sess-1',
      content: 'hi',
    } as Parameters<typeof adapter.sendMessage>[1]);
  }

  it('cancelMessage 同租户命中:调用 /v1/runs/{run_id}/stop', async () => {
    await sendMessageWithStream();
    httpClientMock.request.mockClear();
    httpClientMock.request.mockResolvedValueOnce({});

    await adapter.cancelMessage(ctxB, 'sess-1');

    expect(httpClientMock.request).toHaveBeenCalledTimes(1);
    expect(httpClientMock.request).toHaveBeenCalledWith(
      'POST',
      '/v1/runs/run-x/stop',
      ctxB,
      {},
    );
  });

  it('cancelMessage 跨租户未命中:不发起 stop(S1 租户隔离)', async () => {
    await sendMessageWithStream();
    httpClientMock.request.mockClear();

    await adapter.cancelMessage(ctxOther, 'sess-1');

    expect(httpClientMock.request).not.toHaveBeenCalled();
  });

  it('cancelMessage 无映射(BFF 重启/降级路径):不发起请求且不抛异常', async () => {
    await expect(
      adapter.cancelMessage(ctxB, 'unknown-session'),
    ).resolves.toBeUndefined();
    expect(httpClientMock.request).not.toHaveBeenCalled();
  });

  it('cancelMessage 二次调用:映射一次性消费,第二次未命中', async () => {
    await sendMessageWithStream();
    httpClientMock.request.mockResolvedValue({});
    await adapter.cancelMessage(ctxB, 'sess-1');
    httpClientMock.request.mockClear();
    await adapter.cancelMessage(ctxB, 'sess-1');
    expect(httpClientMock.request).not.toHaveBeenCalled();
  });

  it('submitClarify 同租户且流内已记录:走社区分支 /v1/runs/{run_id}/clarify', async () => {
    const iter = await sendMessageWithStream();
    // 消费到 clarify_request(此时包装器已记录 clarifyId → runId + 归属)
    for await (const chunk of iter as AsyncIterable<{ type: string }>) {
      if (chunk.type === 'clarify_request') break;
    }
    httpClientMock.request.mockClear();
    httpClientMock.request.mockResolvedValueOnce({ status: 'ok' });

    const res = await adapter.submitClarify(
      ctxB,
      'sess-1',
      'abc123def0',
      '答案',
    );

    expect(res).toEqual({ status: 'ok' });
    expect(httpClientMock.request).toHaveBeenCalledTimes(1);
    expect(httpClientMock.request).toHaveBeenCalledWith(
      'POST',
      '/v1/runs/run-x/clarify',
      ctxB,
      { response: '答案', clarify_id: 'abc123def0' },
    );
  });

  it('submitClarify 跨租户:不走社区分支,落入企业版路径(S2)', async () => {
    const iter = await sendMessageWithStream();
    for await (const chunk of iter as AsyncIterable<{ type: string }>) {
      if (chunk.type === 'clarify_request') break;
    }
    httpClientMock.request.mockClear();
    httpClientMock.request.mockResolvedValueOnce({ status: 'ok' });

    await adapter.submitClarify(ctxOther, 'sess-1', 'abc123def0', '答案');

    expect(httpClientMock.request).toHaveBeenCalledTimes(1);
    expect(httpClientMock.request).toHaveBeenCalledWith(
      'POST',
      '/v1/chat/completions/sess-1/clarify',
      ctxOther,
      { clarify_id: 'abc123def0', answer: '答案' },
    );
  });

  it('submitClarify 未记录:走企业版路径', async () => {
    httpClientMock.request.mockResolvedValueOnce({ status: 'ok' });

    await adapter.submitClarify(ctxB, 'sess-9', 'no-such-id', '答案');

    expect(httpClientMock.request).toHaveBeenCalledWith(
      'POST',
      '/v1/chat/completions/sess-9/clarify',
      ctxB,
      { clarify_id: 'no-such-id', answer: '答案' },
    );
  });
});

// ---------------------------------------------------------------------------
// F-CSI-02: active run 恢复(getRunStatus/getActiveRun/resumeRunEvents)+ 消息窗口
// ---------------------------------------------------------------------------
describe('IntellectEnterpriseAdapter active-run recovery', () => {
  let adapter: IntellectEnterpriseAdapter;
  // SEC-CSI-01:企业版成员上下文(服务端解析的 intellectUserId)
  const ownerCtx: BackendContext = {
    ...ctx,
    intellectUserId: 'mem_owner',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    adapter = new IntellectEnterpriseAdapter(backend);
  });

  async function startRun(
    sessionId: string,
    runId: string,
    sendCtx: BackendContext = ownerCtx,
  ): Promise<void> {
    httpClientMock.request.mockResolvedValueOnce({
      run_id: runId,
      status: 'started',
      session_id: sessionId,
    });
    const sseBytes = new TextEncoder().encode(
      `data: ${JSON.stringify({
        event: 'run.completed',
        run_id: runId,
        timestamp: 2.0,
      })}\n\n`,
    );
    httpClientMock.requestGetStream.mockResolvedValueOnce(
      new ReadableStream({
        start(controller) {
          controller.enqueue(sseBytes);
          controller.close();
        },
      }),
    );
    const iterable = await adapter.sendMessage(sendCtx, {
      sessionId,
      content: 'hi',
    });
    for await (const _chunk of iterable) {
      // 消费完(同时注册 sessionRuns 映射)
    }
  }

  it('getRunStatus 归一化 Gateway RunStatus(小写 state)与 session_id', async () => {
    httpClientMock.request.mockResolvedValueOnce({
      object: 'intellect.run',
      run_id: 'run-1',
      status: 'waiting_for_approval',
      session_id: 'sess-1',
    });
    const res = await adapter.getRunStatus(ctx, 'run-1');
    expect(httpClientMock.request).toHaveBeenCalledWith(
      'GET',
      '/v1/runs/run-1',
      ctx,
    );
    expect(res).toEqual({
      runId: 'run-1',
      status: 'waiting_for_approval',
      sessionId: 'sess-1',
    });
  });

  it('getActiveRun:运行中 → active:true 带 runId;终态 → active:false 并清理映射(仅 owner)', async () => {
    await startRun('sess-active', 'run-active');
    httpClientMock.request.mockResolvedValueOnce({
      run_id: 'run-active',
      status: 'running',
      session_id: 'sess-active',
    });
    const running = await adapter.getActiveRun(ownerCtx, 'chat', 'sess-active');
    expect(running).toEqual({
      active: true,
      runId: 'run-active',
      status: 'running',
    });

    httpClientMock.request.mockResolvedValueOnce({
      run_id: 'run-active',
      status: 'completed',
      session_id: 'sess-active',
    });
    const done = await adapter.getActiveRun(ownerCtx, 'chat', 'sess-active');
    expect(done).toEqual({
      active: false,
      runId: 'run-active',
      status: 'completed',
    });

    // 映射已清理:再次查询不再发请求
    httpClientMock.request.mockClear();
    const again = await adapter.getActiveRun(ownerCtx, 'chat', 'sess-active');
    expect(again).toEqual({ active: false });
    expect(httpClientMock.request).not.toHaveBeenCalled();
  });

  it('getActiveRun:无映射 → active:false 且不发请求', async () => {
    const res = await adapter.getActiveRun(ownerCtx, 'chat', 'sess-unknown');
    expect(res).toEqual({ active: false });
    expect(httpClientMock.request).not.toHaveBeenCalled();
  });

  it('SEC-CSI-01: getActiveRun 网关 404 → active:false,不回传 runId 且不删除映射', async () => {
    await startRun('sess-gone', 'run-gone');
    httpClientMock.request.mockRejectedValueOnce(
      new IntellectNotFoundError('GET /v1/runs/run-gone → 404'),
    );
    const res = await adapter.getActiveRun(ownerCtx, 'chat', 'sess-gone');
    expect(res).toEqual({ active: false, status: 'not_found' });
    // runId 不得泄漏(即使 404 也不返回)
    expect(res.runId).toBeUndefined();
    // 映射保留:owner 可重试恢复(再次查询仍会请求网关状态)
    httpClientMock.request.mockClear();
    httpClientMock.request.mockResolvedValueOnce({
      run_id: 'run-gone',
      status: 'running',
      session_id: 'sess-gone',
    });
    const again = await adapter.getActiveRun(ownerCtx, 'chat', 'sess-gone');
    expect(again).toEqual({
      active: true,
      runId: 'run-gone',
      status: 'running',
    });
    expect(httpClientMock.request).toHaveBeenCalledWith(
      'GET',
      '/v1/runs/run-gone',
      ownerCtx,
    );
  });

  it('SEC-CSI-01: getActiveRun 跨成员(同租户不同 memberId)返回 inactive,不请求网关、不泄漏 runId、不删映射', async () => {
    await startRun('sess-owner', 'run-owner');
    const otherCtx: BackendContext = {
      ...ctx,
      intellectUserId: 'mem_other_member',
    };
    httpClientMock.request.mockClear();
    const res = await adapter.getActiveRun(otherCtx, 'chat', 'sess-owner');
    expect(res).toEqual({ active: false });
    expect(httpClientMock.request).not.toHaveBeenCalled();
    // 原 owner 的映射仍在:owner 查询仍正常
    httpClientMock.request.mockResolvedValueOnce({
      run_id: 'run-owner',
      status: 'running',
      session_id: 'sess-owner',
    });
    const ownerRes = await adapter.getActiveRun(ownerCtx, 'chat', 'sess-owner');
    expect(ownerRes).toEqual({
      active: true,
      runId: 'run-owner',
      status: 'running',
    });
  });

  it('SEC-CSI-01: cancelMessage 跨成员不代发 stop 且不删除 owner 映射', async () => {
    await startRun('sess-cancel', 'run-cancel');
    const otherCtx: BackendContext = {
      ...ctx,
      intellectUserId: 'mem_other_member',
    };
    httpClientMock.request.mockClear();
    await adapter.cancelMessage(otherCtx, 'sess-cancel');
    expect(httpClientMock.request).not.toHaveBeenCalled();
    // owner 映射仍在
    httpClientMock.request.mockResolvedValueOnce({
      run_id: 'run-cancel',
      status: 'running',
      session_id: 'sess-cancel',
    });
    const ownerRes = await adapter.getActiveRun(
      ownerCtx,
      'chat',
      'sess-cancel',
    );
    expect(ownerRes.active).toBe(true);
  });

  it('SEC-CSI-01: cancelMessage 仅在 stop 成功/404/409 后删除映射;5xx 保留映射可重试', async () => {
    await startRun('sess-stop', 'run-stop');
    httpClientMock.request.mockRejectedValueOnce(
      new IntellectBackendError('POST stop → 502', 502),
    );
    await adapter.cancelMessage(ownerCtx, 'sess-stop');
    // 5xx 保留映射
    httpClientMock.request.mockResolvedValueOnce({
      run_id: 'run-stop',
      status: 'stopping',
      session_id: 'sess-stop',
    });
    const still = await adapter.getActiveRun(ownerCtx, 'chat', 'sess-stop');
    expect(still).toEqual({
      active: true,
      runId: 'run-stop',
      status: 'stopping',
    });
    // stop 成功 → 删除映射
    httpClientMock.request.mockResolvedValueOnce({});
    await adapter.cancelMessage(ownerCtx, 'sess-stop');
    httpClientMock.request.mockClear();
    const after = await adapter.getActiveRun(ownerCtx, 'chat', 'sess-stop');
    expect(after).toEqual({ active: false });
    expect(httpClientMock.request).not.toHaveBeenCalled();
  });

  it('resumeRunEvents:GET /v1/runs/{id}/events,无 delta 时 run.completed.output 兜底为 delta', async () => {
    const sseBytes = new TextEncoder().encode(
      `data: ${JSON.stringify({
        event: 'run.completed',
        run_id: 'run-resume',
        timestamp: 2.0,
        output: '最终完整回答',
        usage: { input_tokens: 3, output_tokens: 4 },
      })}\n\n`,
    );
    httpClientMock.requestGetStream.mockResolvedValueOnce(
      new ReadableStream({
        start(controller) {
          controller.enqueue(sseBytes);
          controller.close();
        },
      }),
    );
    const iterable = await adapter.resumeRunEvents(ctx, 'run-resume');
    expect(httpClientMock.requestGetStream).toHaveBeenCalledWith(
      '/v1/runs/run-resume/events',
      ctx,
    );
    const chunks: StreamChunk[] = [];
    for await (const chunk of iterable) chunks.push(chunk);
    expect(chunks.map((c) => c.type)).toEqual(['delta', 'usage', 'done']);
    expect(chunks[0]).toMatchObject({ type: 'delta', content: '最终完整回答' });
    expect(chunks[1]).toMatchObject({
      type: 'usage',
      usage: { promptTokens: 3, completionTokens: 4 },
    });
  });

  it('getSessionMessages:limit/afterSeq 透传为 Gateway 查询参数', async () => {
    httpClientMock.request.mockResolvedValueOnce({
      messages: [{ id: 1, role: 'user', content: 'hi' }],
    });
    const msgs = await adapter.getSessionMessages(ctx, 'chat', 'sess-1', {
      limit: 10000,
      afterSeq: 5,
    });
    expect(httpClientMock.request).toHaveBeenCalledWith(
      'GET',
      '/api/sessions/sess-1/messages?limit=10000&after_seq=5',
      ctx,
    );
    expect(msgs).toHaveLength(1);
  });

  it('getSessionMessages:limit 超过 10000 时夹到上限;无选项时路径不带 query', async () => {
    httpClientMock.request.mockResolvedValueOnce({ messages: [] });
    await adapter.getSessionMessages(ctx, 'chat', 'sess-1', { limit: 99999 });
    expect(httpClientMock.request).toHaveBeenLastCalledWith(
      'GET',
      '/api/sessions/sess-1/messages?limit=10000',
      ctx,
    );
    httpClientMock.request.mockResolvedValueOnce({ messages: [] });
    await adapter.getSessionMessages(ctx, 'chat', 'sess-1');
    expect(httpClientMock.request).toHaveBeenLastCalledWith(
      'GET',
      '/api/sessions/sess-1/messages',
      ctx,
    );
  });
});
