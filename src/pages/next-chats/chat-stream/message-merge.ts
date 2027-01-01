/**
 * chat-stream/message-merge — 把模块级流式状态合入 derivedMessages(F-CSI-02)。
 *
 * 实时流与渲染消息分离后,组件任何时候(包括卸载后重新挂载)读 store 快照
 * 并调用本纯函数,即可把当前 turn 的 answer/reasoning/toolCalls/审批状态
 * 合并到消息列表尾部,效果与流式期间逐 token 更新一致。
 */
import { MessageType } from '@/constants/chat';
import { IMessage, ToolCallRecord } from '@/interfaces/database/chat';
import {
  clearFinishedGatewayStream,
  getGatewayStreamState,
  type GatewayStreamState,
} from './store';

export function hasGatewayLiveActivity(state: GatewayStreamState): boolean {
  return (
    state.status === 'streaming' ||
    state.answer.length > 0 ||
    state.error !== null ||
    state.toolCalls.length > 0 ||
    state.reasoning.length > 0 ||
    state.pendingApproval !== null ||
    state.pendingClarify !== null
  );
}

function mergeText(existing: string | undefined, live: string): string {
  const base = existing ?? '';
  if (!live) return base;
  if (!base) return live;
  if (base === live) return base;
  // 流式增量增长:新值以旧值为前缀 → 直接替换(避免重复拼接)。
  if (live.startsWith(base) || base.startsWith(live)) {
    return live.length >= base.length ? live : base;
  }
  // 已有历史内容(如重挂后归一化出的前置步骤文本)与续传文本拼接。
  return `${base}\n\n${live}`;
}

function mergeToolCalls(
  existing: ToolCallRecord[] | undefined,
  live: ToolCallRecord[],
): ToolCallRecord[] | undefined {
  if (!live || live.length === 0) return existing;
  const byId = new Map<string, ToolCallRecord>();
  for (const tc of existing ?? []) {
    byId.set(tc.toolCallId, tc);
  }
  for (const tc of live) {
    const prev = byId.get(tc.toolCallId);
    byId.set(
      tc.toolCallId,
      prev
        ? {
            ...prev,
            ...tc,
            // 空字符串/0 不覆盖已有有效值
            toolName: tc.toolName || prev.toolName,
            args: tc.args ?? prev.args,
            result: tc.result ?? prev.result,
            startedAt: prev.startedAt || tc.startedAt,
          }
        : tc,
    );
  }
  return Array.from(byId.values());
}

/**
 * 将流式状态合并到消息列表:
 * - 最后一条是 assistant(占位或历史归一化结果)→ 原地更新;
 * - 最后一条是 user(刷新/重挂后历史只到 user)→ 追加一条 assistant;
 * - 无活动 → 原样返回(引用不变,避免无谓重渲染)。
 */
export function applyGatewayLiveState(
  messages: IMessage[],
  state: GatewayStreamState,
  sessionId: string,
): IMessage[] {
  if (!hasGatewayLiveActivity(state)) return messages;

  // onError 语义与旧实现一致:错误正文覆盖本次 answer(而非拼接)。
  const errorOverwritesAnswer =
    state.error !== null && state.answer.startsWith('**ERROR**');
  const liveContent = state.answer;

  const last = messages[messages.length - 1];
  if (last && last.role === MessageType.Assistant) {
    // QA-CSI-06: 错误正文仅可覆盖「本回合」的 streaming 占位(_live);
    // 若末尾 assistant 是上一回合历史(例如 run 在持久化 user 前失败/历史滞后),
    // 追加一条独立 error assistant,保留原有问答。
    if (errorOverwritesAnswer && !last._live) {
      const errorAssistant: IMessage = {
        id: `gateway-error-${sessionId}`,
        role: MessageType.Assistant,
        content: liveContent,
        errorDetails: state.errorDetails,
        ...(state.startedAt > 0 ? { createdAt: state.startedAt } : {}),
      };
      return [...messages, errorAssistant];
    }
    const content = errorOverwritesAnswer
      ? liveContent
      : mergeText(last.content, liveContent);
    const reasoning = mergeText(last.reasoning, state.reasoning);
    const toolCalls = mergeToolCalls(last.toolCalls, state.toolCalls);
    const untouched =
      content === (last.content ?? '') &&
      reasoning === (last.reasoning ?? '') &&
      toolCalls === last.toolCalls &&
      !state.usage &&
      state.errorDetails === undefined &&
      state.pendingApproval === last.pendingApproval &&
      state.pendingClarify === last.pendingClarify &&
      state.reference === last.reference &&
      Boolean(last._live) === (state.status === 'streaming');
    if (untouched) return messages;
    const next: IMessage = {
      ...last,
      content,
      ...(reasoning ? { reasoning } : {}),
      ...(toolCalls && toolCalls.length > 0 ? { toolCalls } : {}),
      ...(state.usage ? { usage: state.usage } : {}),
      ...(state.reference ? { reference: state.reference } : {}),
      errorDetails: state.errorDetails,
      pendingApproval: state.pendingApproval ?? undefined,
      pendingClarify: state.pendingClarify ?? undefined,
      _live: state.status === 'streaming' ? true : undefined,
      createdAt:
        last.createdAt || (state.startedAt > 0 ? state.startedAt : undefined),
    };
    return [...messages.slice(0, -1), next];
  }

  const assistant: IMessage = {
    id: `gateway-live-${sessionId}`,
    role: MessageType.Assistant,
    content: liveContent,
    ...(state.reasoning ? { reasoning: state.reasoning } : {}),
    ...(state.toolCalls.length > 0 ? { toolCalls: state.toolCalls } : {}),
    ...(state.usage ? { usage: state.usage } : {}),
    ...(state.reference ? { reference: state.reference } : {}),
    ...(state.errorDetails !== undefined
      ? { errorDetails: state.errorDetails }
      : {}),
    ...(state.pendingApproval
      ? { pendingApproval: state.pendingApproval }
      : {}),
    ...(state.pendingClarify ? { pendingClarify: state.pendingClarify } : {}),
    ...(state.startedAt > 0 ? { createdAt: state.startedAt } : {}),
    _live: state.status === 'streaming' ? true : undefined,
  };
  return [...messages, assistant];
}

function compactText(value: string | undefined): string {
  return String(value ?? '').replace(/\s+/g, '');
}

/**
 * 历史归一化后的消息已包含本次流式回合的最终正文时,清理 store 中已完成的
 * 瞬时状态(避免 overlay 长期残留/与历史重复)。返回 true 表示已清理,
 * 调用方应直接使用历史消息。
 */
export function reconcileGatewayStreamWithHistory(
  sessionId: string,
  messages: IMessage[],
): boolean {
  const state = getGatewayStreamState(sessionId);
  if (state.status !== 'completed') return false;
  const liveText = compactText(state.answer);
  // 只与「历史最后一条消息」对账:若末尾仍是 user(本回合 assistant 尚未落库/
  // 历史滞后)或空,直接保留 overlay,避免误匹配上一回合的 assistant 正文。
  const last = messages[messages.length - 1];
  if (!last || last.role !== MessageType.Assistant) return false;
  if (!liveText) {
    clearFinishedGatewayStream(sessionId);
    return true;
  }
  const historyText = compactText(last.content);
  const synced =
    historyText.length > 0 &&
    (historyText === liveText ||
      historyText.includes(liveText) ||
      liveText.includes(historyText));
  if (synced) {
    clearFinishedGatewayStream(sessionId);
    return true;
  }
  return false;
}
