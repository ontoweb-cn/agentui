/**
 * 模块级流式 store + live overlay 合并测试(F-CSI-02)
 */
import { MessageType } from '@/constants/chat';
import { IMessage } from '@/interfaces/database/chat';
import {
  applyGatewayLiveState,
  hasGatewayLiveActivity,
  reconcileGatewayStreamWithHistory,
} from '../message-merge';
import {
  __resetGatewayStreamStoreForTest,
  abortGatewayStream,
  beginGatewayStreamController,
  clearActiveRunId,
  clearFinishedGatewayStream,
  createIdleGatewayStreamState,
  getGatewayStreamController,
  getGatewayStreamState,
  loadActiveRunId,
  resetGatewayStreamState,
  saveActiveRunId,
  subscribeGatewayStream,
  updateGatewayStreamState,
  type GatewayStreamState,
} from '../store';

function streamingState(
  patch: Partial<GatewayStreamState> = {},
): GatewayStreamState {
  return {
    ...createIdleGatewayStreamState('sess-1'),
    status: 'streaming',
    startedAt: 1000,
    ...patch,
  };
}

describe('gateway stream store', () => {
  beforeEach(() => {
    __resetGatewayStreamStoreForTest();
    sessionStorage.clear();
  });

  it('absent 时返回稳定 idle 快照,不触发订阅回调', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeGatewayStream(listener);
    const a = getGatewayStreamState('s-new');
    const b = getGatewayStreamState('s-new');
    expect(a).toBe(b);
    expect(a.status).toBe('idle');
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('update 通知订阅者且快照引用变化', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeGatewayStream(listener);
    updateGatewayStreamState('s-1', (s) => ({ ...s, answer: 'a' }));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getGatewayStreamState('s-1').answer).toBe('a');
    // updater 返回原对象时不通知
    updateGatewayStreamState('s-1', (s) => s);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('reset 带入 streaming 初始态;clearFinished 不清理 streaming', () => {
    resetGatewayStreamState('s-1', { status: 'streaming', agentId: 'chat' });
    expect(getGatewayStreamState('s-1').status).toBe('streaming');
    clearFinishedGatewayStream('s-1');
    expect(getGatewayStreamState('s-1').status).toBe('streaming');
    updateGatewayStreamState('s-1', (s) => ({ ...s, status: 'completed' }));
    clearFinishedGatewayStream('s-1');
    expect(getGatewayStreamState('s-1').status).toBe('idle');
  });

  it('abortGatewayStream 中止 controller、清 runId 存储并标记 stopped', () => {
    const controller = beginGatewayStreamController('s-1');
    resetGatewayStreamState('s-1', { status: 'streaming' });
    saveActiveRunId('s-1', 'run-1');
    const abortSpy = jest.spyOn(controller, 'abort');
    abortGatewayStream('s-1');
    expect(abortSpy).toHaveBeenCalledTimes(1);
    expect(getGatewayStreamController('s-1')).toBeUndefined();
    expect(getGatewayStreamState('s-1').status).toBe('stopped');
    expect(loadActiveRunId('s-1')).toBeNull();
  });

  it('beginGatewayStreamController 新流中止旧 controller', () => {
    const first = beginGatewayStreamController('s-1');
    const firstAbort = jest.spyOn(first, 'abort');
    const second = beginGatewayStreamController('s-1');
    expect(firstAbort).toHaveBeenCalledTimes(1);
    expect(getGatewayStreamController('s-1')).toBe(second);
  });

  it('active run id 存取清理', () => {
    saveActiveRunId('s-1', 'run-9');
    expect(loadActiveRunId('s-1')).toBe('run-9');
    clearActiveRunId('s-1');
    expect(loadActiveRunId('s-1')).toBeNull();
    // 空参数安全
    saveActiveRunId('', 'run');
    expect(loadActiveRunId('')).toBeNull();
  });
});

describe('applyGatewayLiveState', () => {
  it('无活动状态时原样返回(引用不变)', () => {
    const messages: IMessage[] = [
      { id: 'u1', role: MessageType.User, content: 'hi' } as IMessage,
    ];
    expect(
      applyGatewayLiveState(messages, createIdleGatewayStreamState('s'), 's'),
    ).toBe(messages);
    expect(hasGatewayLiveActivity(createIdleGatewayStreamState('s'))).toBe(
      false,
    );
  });

  it('最后一条为 assistant 占位:answer 增长原地更新且不重复拼接', () => {
    const messages: IMessage[] = [
      { id: 'u1', role: MessageType.User, content: '问题' } as IMessage,
      {
        id: 'a1',
        role: MessageType.Assistant,
        content: '',
        createdAt: 1000,
      } as IMessage,
    ];
    let next = applyGatewayLiveState(
      messages,
      streamingState({ answer: '你' }),
      'sess-1',
    );
    expect(next[1].content).toBe('你');
    expect(next[1]._live).toBe(true);
    next = applyGatewayLiveState(
      next,
      streamingState({ answer: '你好' }),
      'sess-1',
    );
    expect(next[1].content).toBe('你好');
    expect(next[1].id).toBe('a1');
  });

  it('最后一条为 user(刷新/重挂后历史只到 user):追加 live assistant', () => {
    const messages: IMessage[] = [
      { id: 'u1', role: MessageType.User, content: '问题' } as IMessage,
    ];
    const state = streamingState({
      answer: '正在回答',
      reasoning: '思考中',
      runId: 'run-1',
    });
    const next = applyGatewayLiveState(messages, state, 'sess-1');
    expect(next).toHaveLength(2);
    expect(next[1]).toMatchObject({
      id: 'gateway-live-sess-1',
      role: MessageType.Assistant,
      content: '正在回答',
      reasoning: '思考中',
      _live: true,
      createdAt: 1000,
    });
  });

  it('toolCalls 按 toolCallId 合并:历史已有 + live 覆盖状态与结果', () => {
    const messages: IMessage[] = [
      { id: 'u1', role: MessageType.User, content: '问题' } as IMessage,
      {
        id: 'a1',
        role: MessageType.Assistant,
        content: '',
        toolCalls: [
          {
            toolCallId: 'call-1',
            toolName: 'search',
            args: { q: 'x' },
            status: 'running',
            startedAt: 1000,
          },
          {
            toolCallId: 'call-0',
            toolName: 'old',
            result: 'done',
            status: 'completed',
            startedAt: 900,
          },
        ],
      } as IMessage,
    ];
    const state = streamingState({
      toolCalls: [
        {
          toolCallId: 'call-1',
          toolName: 'search',
          result: '{"ok":true}',
          status: 'completed',
          startedAt: 1100,
          durationMs: 5,
        },
        {
          toolCallId: 'call-2',
          toolName: 'second',
          status: 'running',
          startedAt: 1200,
        },
      ],
    });
    const next = applyGatewayLiveState(messages, state, 'sess-1');
    const toolCalls = next[1].toolCalls ?? [];
    // 历史已有顺序保留(call-1 在前),新工具追加到尾部
    expect(toolCalls.map((t) => t.toolCallId)).toEqual([
      'call-1',
      'call-0',
      'call-2',
    ]);
    expect(toolCalls[0]).toMatchObject({
      status: 'completed',
      result: '{"ok":true}',
      startedAt: 1000,
    });
    expect(toolCalls[2].status).toBe('running');
  });

  it('pendingApproval 在流结束清空时从消息上移除', () => {
    const messages: IMessage[] = [
      { id: 'u1', role: MessageType.User, content: '问题' } as IMessage,
      {
        id: 'a1',
        role: MessageType.Assistant,
        content: '',
        pendingApproval: {
          toolName: 'bash',
          arguments: '{}',
          choices: ['once', 'deny'],
          runId: 'run-1',
          status: 'pending',
        },
      } as IMessage,
    ];
    const state = streamingState({
      answer: '继续',
      pendingApproval: null,
      status: 'streaming',
    });
    const next = applyGatewayLiveState(messages, state, 'sess-1');
    expect(next[1].pendingApproval).toBeUndefined();
  });

  it('错误正文覆盖本回合 streaming 占位的 answer(不拼接)', () => {
    const messages: IMessage[] = [
      { id: 'u1', role: MessageType.User, content: '问题' } as IMessage,
      {
        id: 'a1',
        role: MessageType.Assistant,
        content: '部分回答',
        _live: true,
      } as IMessage,
    ];
    const state = streamingState({
      status: 'error',
      error: 'boom',
      answer: '**ERROR**: boom',
    });
    const next = applyGatewayLiveState(messages, state, 'sess-1');
    expect(next[1].content).toBe('**ERROR**: boom');
    expect(next[1]._live).toBeUndefined();
  });

  it('QA-CSI-06: 错误不覆盖上一回合历史 assistant,追加独立 error 消息', () => {
    const messages: IMessage[] = [
      { id: 'u1', role: MessageType.User, content: '上一问' } as IMessage,
      {
        id: 'a1',
        role: MessageType.Assistant,
        content: '上一轮完整回答',
      } as IMessage,
    ];
    const state = streamingState({
      status: 'error',
      error: 'Run failed',
      answer: '**ERROR**: Run failed',
    });
    const next = applyGatewayLiveState(messages, state, 'sess-1');
    expect(next).toHaveLength(3);
    expect(next[1].content).toBe('上一轮完整回答');
    expect(next[2]).toMatchObject({
      id: 'gateway-error-sess-1',
      role: MessageType.Assistant,
      content: '**ERROR**: Run failed',
    });
  });
});

describe('reconcileGatewayStreamWithHistory', () => {
  beforeEach(() => {
    __resetGatewayStreamStoreForTest();
  });

  it('completed 且历史已含最终正文 → 清理 store 返回 true', () => {
    resetGatewayStreamState('s-1', {
      status: 'completed',
      answer: '最终回答',
    });
    const history: IMessage[] = [
      { id: 'u1', role: MessageType.User, content: 'q' } as IMessage,
      {
        id: 'a1',
        role: MessageType.Assistant,
        content: '最终回答',
      } as IMessage,
    ];
    expect(reconcileGatewayStreamWithHistory('s-1', history)).toBe(true);
    expect(getGatewayStreamState('s-1').status).toBe('idle');
  });

  it('completed 但历史尚不含正文(刷新竞态) → 返回 false 保留 overlay', () => {
    resetGatewayStreamState('s-1', {
      status: 'completed',
      answer: '最终回答',
    });
    const history: IMessage[] = [
      { id: 'u1', role: MessageType.User, content: 'q' } as IMessage,
    ];
    expect(reconcileGatewayStreamWithHistory('s-1', history)).toBe(false);
    expect(getGatewayStreamState('s-1').status).toBe('completed');
  });

  it('streaming 时永不清理', () => {
    resetGatewayStreamState('s-1', {
      status: 'streaming',
      answer: '最终回答',
    });
    expect(reconcileGatewayStreamWithHistory('s-1', [])).toBe(false);
  });
});

describe('reconcileGatewayStreamWithHistory — 末尾消息归属(P2 评审)', () => {
  beforeEach(() => {
    __resetGatewayStreamStoreForTest();
  });

  it('历史末尾仍是 user(新回合 assistant 未落库)→ 不误匹配上一回合 assistant,保留 overlay', () => {
    resetGatewayStreamState('s-1', {
      status: 'completed',
      answer: 'OK',
    });
    const history: IMessage[] = [
      { id: 'u0', role: MessageType.User, content: 'q0' } as IMessage,
      { id: 'a0', role: MessageType.Assistant, content: 'OK' } as IMessage,
      { id: 'u1', role: MessageType.User, content: 'q1' } as IMessage,
    ];
    expect(reconcileGatewayStreamWithHistory('s-1', history)).toBe(false);
    expect(getGatewayStreamState('s-1').status).toBe('completed');
  });

  it('历史末尾 assistant 包含本次正文 → 清理 store 返回 true', () => {
    resetGatewayStreamState('s-1', {
      status: 'completed',
      answer: '最终回答',
    });
    const history: IMessage[] = [
      { id: 'u1', role: MessageType.User, content: 'q' } as IMessage,
      {
        id: 'a1',
        role: MessageType.Assistant,
        content: '最终回答',
      } as IMessage,
    ];
    expect(reconcileGatewayStreamWithHistory('s-1', history)).toBe(true);
    expect(getGatewayStreamState('s-1').status).toBe('idle');
  });
});

describe('gateway stream store — QA-CSI-09 回收与空 key', () => {
  beforeEach(() => {
    __resetGatewayStreamStoreForTest();
  });

  it('空 sessionId 返回共享 idle 快照且不进入缓存', () => {
    const a = getGatewayStreamState('');
    const b = getGatewayStreamState('');
    expect(a).toBe(b);
    expect(a.status).toBe('idle');
    // 空 key 更新不产生状态副作用
    expect(updateGatewayStreamState('', (s) => ({ ...s, answer: 'x' }))).toBe(
      a,
    );
    const c = getGatewayStreamState('');
    expect(c).toBe(a);
  });

  it('超过 64 个非流式会话时淘汰最久未更新条目;streaming 会话不被淘汰', () => {
    resetGatewayStreamState('sess-streaming', { status: 'streaming' });
    beginGatewayStreamController('sess-streaming');
    for (let i = 0; i < 64; i += 1) {
      resetGatewayStreamState(`sess-${i}`, { status: 'completed' });
    }
    // 再触发一个新会话创建 → 触发淘汰(非 streaming 的最旧条目)
    expect(getGatewayStreamState('sess-new').status).toBe('idle');
    // streaming 会话仍在
    expect(getGatewayStreamState('sess-streaming').status).toBe('streaming');
    // 总缓存(不含空 key)不超过 64
    // 通过逐个查询验证早期条目被淘汰(会话 0 应已不在缓存 → 重新创建为 idle)
    // 这里直接断言某一条最旧条目已重置为 idle
    const oldest = getGatewayStreamState('sess-0');
    expect(oldest.status).toBe('idle');
  });
});
