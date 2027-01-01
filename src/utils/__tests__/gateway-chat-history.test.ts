/**
 * gateway-chat-history — turn 级历史归一化测试(F-CSI-03)
 * 夹具:tests/e2e-tests/fixtures/chat-session-improvements/*.json
 */
import { MessageType } from '@/constants/chat';
import edgeFixture from '../../../tests/e2e-tests/fixtures/chat-session-improvements/gateway-history-edge.json';
import multiToolFixture from '../../../tests/e2e-tests/fixtures/chat-session-improvements/gateway-history-multi-tool.json';
import {
  normalizeGatewayContent,
  normalizeGatewayHistoryMessages,
  parseMaybeJson,
} from '../gateway-chat-history';

describe('normalizeGatewayHistoryMessages — 多工具回合', () => {
  const messages = normalizeGatewayHistoryMessages(multiToolFixture.messages, {
    sessionId: 'sess-multi',
  });

  it('一个 user turn 归一化为 1 user + 1 assistant(无空 user 占位)', () => {
    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe(MessageType.User);
    expect(messages[0].content).toBe('检测RAG/DSL/MEM是否可以正常工作');
    expect(messages[1].role).toBe(MessageType.Assistant);
    // 不允许插入任何空 user 占位消息
    expect(
      messages.some((m) => m.role === MessageType.User && !m.content),
    ).toBe(false);
  });

  it('assistant 聚合全部 toolCalls(按 call_id 绑定结果,failed 状态识别)', () => {
    const assistant = messages[1];
    expect(assistant.toolCalls).toHaveLength(2);
    expect(assistant.toolCalls?.[0]).toMatchObject({
      toolCallId: 'call_rag_1',
      toolName: 'search_knowledge',
      status: 'completed',
      args: { query: 'RAG 服务 健康检查' },
    });
    expect(assistant.toolCalls?.[0].result).toEqual({
      code: 0,
      data: { chunks: [], total: 0 },
      success: true,
    });
    expect(assistant.toolCalls?.[1]).toMatchObject({
      toolCallId: 'call_mem_1',
      toolName: 'memory_search',
      status: 'failed',
    });
    // 工具结果的时间戳归一到毫秒(秒级 1767243301 >= 1e12 判毫秒)
    expect(assistant.toolCalls?.[0].startedAt).toBe(1767243301000);
  });

  it('assistant 正文合并为完整一段(含最终文本)', () => {
    expect(messages[1].content).toContain('# 检测结果（RAG / DSL / MEM）');
    expect(messages[1].content).toContain('Result unavailable');
    // 中间空内容 assistant 行不产生多余空 paragraph
    expect(messages[1].content.startsWith('\n')).toBe(false);
  });

  it('reasoning 合并到同一条 assistant', () => {
    expect(messages[1].reasoning).toBe(
      '先探测 RAG 检索入口。\n\n再探测 MEM 检索入口。',
    );
  });

  it('时间归一到毫秒', () => {
    expect(messages[0].createdAt).toBe(1767243300500);
    expect(messages[1].createdAt).toBe(1767243301000);
  });
});

describe('normalizeGatewayHistoryMessages — 边界夹具', () => {
  const messages = normalizeGatewayHistoryMessages(edgeFixture.messages, {
    sessionId: 'sess-edge',
  });

  it('首条即 assistant 时不伪造 user 提问;连续 assistant 合并', () => {
    expect(messages[0].role).toBe(MessageType.Assistant);
    expect(messages[0].content).toBe('开场白：你好，我是助手。');
    // 没有 title 兜底占位 user
    expect(messages.some((m) => m.id?.startsWith('placeholder-user'))).toBe(
      false,
    );
  });

  it('空 assistant 行被过滤,含工具调用但无文本的回合仍保留', () => {
    // 第二轮:user + 工具调用 assistant + 空 assistant + 文本 assistant → 合并 1 条
    const secondTurnAssistant = messages.filter(
      (m) => m.role === MessageType.Assistant,
    )[1];
    expect(secondTurnAssistant).toBeDefined();
    expect(secondTurnAssistant.content).toBe('请稍等，我先确认一下范围。');
    expect(secondTurnAssistant.toolCalls).toHaveLength(1);
    // 非 JSON 参数保留原始字符串
    expect(secondTurnAssistant.toolCalls?.[0].args).toBe('not-json');
    // 无 tool 结果的历史调用不置 running(避免历史页面转圈)
    expect(secondTurnAssistant.toolCalls?.[0].status).toBe('completed');
  });

  it('clarify 工具调用转为 pendingClarify,不进入 toolCalls', () => {
    const secondTurnAssistant = messages.filter(
      (m) => m.role === MessageType.Assistant,
    )[1];
    expect(secondTurnAssistant.pendingClarify).toMatchObject({
      question: '要查哪个知识库?',
      choices: ['A', 'B'],
      sessionId: 'sess-edge',
      status: 'pending',
    });
    expect(
      secondTurnAssistant.toolCalls?.some((tc) => tc.toolName === 'clarify'),
    ).toBe(false);
  });

  it('孤立的 tool 行(无对应 tool_call)被忽略', () => {
    expect(messages.some((m) => (m as { role: string }).role === 'tool')).toBe(
      false,
    );
  });

  it('两个 user turn 均保留且顺序正确', () => {
    expect(
      messages.filter((m) => m.role === MessageType.User).map((m) => m.content),
    ).toEqual(['帮我查一下知识库', '第二个']);
    expect(messages[messages.length - 1].content).toBe(
      '好的，已按 B 知识库查询。',
    );
  });
});

describe('normalizeGatewayHistoryMessages — 内容解码', () => {
  it('解码多模态 sentinel content(\\u0001json:{_parts})', () => {
    const raw =
      '\u0001json:' +
      JSON.stringify({
        _parts: [
          { type: 'text', text: '第一段' },
          { type: 'image', url: 'x' },
          { type: 'text', text: '第二段' },
        ],
      });
    expect(normalizeGatewayContent(raw)).toBe('第一段\n第二段');
  });

  it('兼容旧 NUL sentinel 与数组 content', () => {
    expect(
      normalizeGatewayContent('\u0000json:' + JSON.stringify({ text: 'ok' })),
    ).toBe('ok');
    expect(
      normalizeGatewayContent([{ type: 'text', text: 'a' }, { text: 'b' }]),
    ).toBe('a\nb');
  });

  it('parseMaybeJson 仅解析 JSON 形态字符串', () => {
    expect(parseMaybeJson('{"a":1}')).toEqual({ a: 1 });
    expect(parseMaybeJson('plain text')).toBe('plain text');
    expect(parseMaybeJson('{broken')).toBe('{broken');
  });

  it('非数组输入安全返回空数组', () => {
    expect(normalizeGatewayHistoryMessages(null)).toEqual([]);
    expect(normalizeGatewayHistoryMessages(undefined)).toEqual([]);
  });
});

describe('normalizeGatewayHistoryMessages — 无 user 行的旧数据多轮', () => {
  it('上一 assistant 回合 finish_reason=stop 时,下一条 assistant 视为新回合', () => {
    const messages = normalizeGatewayHistoryMessages([
      {
        id: 201,
        role: 'assistant',
        content: '第一轮回答',
        timestamp: 1767243500,
        finish_reason: 'stop',
      },
      {
        id: 202,
        role: 'assistant',
        content: '第二轮回答',
        timestamp: 1767243510,
        finish_reason: 'stop',
      },
    ]);
    expect(messages).toHaveLength(2);
    expect(messages.map((m) => m.content)).toEqual([
      '第一轮回答',
      '第二轮回答',
    ]);
  });

  it('同一回合的 finish_reason=tool_calls → stop 仍合并为一条', () => {
    const messages = normalizeGatewayHistoryMessages([
      {
        id: 301,
        role: 'assistant',
        content: '',
        tool_calls: [
          {
            id: 'call-1',
            function: { name: 'search', arguments: '{}' },
          },
        ],
        timestamp: 1767243600,
        finish_reason: 'tool_calls',
      },
      {
        id: 302,
        role: 'assistant',
        content: '最终答案',
        timestamp: 1767243601,
        finish_reason: 'stop',
      },
    ]);
    expect(messages).toHaveLength(1);
    expect(messages[0].toolCalls).toHaveLength(1);
    expect(messages[0].content).toBe('最终答案');
  });
});

describe('normalizeGatewayHistoryMessages — QA-CSI-07 边界', () => {
  it('clarify 行缺时间戳时 clarifyId 不退化为 :0', () => {
    const messages = normalizeGatewayHistoryMessages(
      [
        {
          id: 401,
          role: 'user',
          content: '帮我查',
        },
        {
          id: 402,
          role: 'assistant',
          content: '',
          tool_calls: [
            {
              id: 'call_clarify_no_ts',
              function: {
                name: 'clarify',
                arguments: '{"question":"查哪个?","choices":["A"]}',
              },
            },
          ],
        },
      ],
      { sessionId: 'sess-clarify' },
    );
    const assistant = messages.find((m) => m.role === MessageType.Assistant);
    expect(assistant?.pendingClarify?.clarifyId).toBe('sess-clarify:2');
    expect(assistant?.pendingClarify?.clarifyId).not.toBe('sess-clarify:0');
  });

  it('无 user 行且缺 finish_reason 的旧数据:两段纯文本 assistant 不被合并', () => {
    const messages = normalizeGatewayHistoryMessages([
      { id: 501, role: 'assistant', content: '第一轮回答' },
      { id: 502, role: 'assistant', content: '第二轮回答' },
    ]);
    expect(messages).toHaveLength(2);
    expect(messages.map((m) => m.content)).toEqual([
      '第一轮回答',
      '第二轮回答',
    ]);
  });

  it('带工具调用的同回合(text 后接最终文本)不被启发式误拆', () => {
    const messages = normalizeGatewayHistoryMessages([
      { id: 601, role: 'user', content: '查一下' },
      {
        id: 602,
        role: 'assistant',
        content: '我先查',
        tool_calls: [
          { id: 'call_1', function: { name: 'search', arguments: '{}' } },
        ],
      },
      { id: 603, role: 'assistant', content: '查到了' },
    ]);
    expect(messages).toHaveLength(2);
    expect(messages[1].content).toBe('我先查\n\n查到了');
    expect(messages[1].toolCalls).toHaveLength(1);
  });
});
