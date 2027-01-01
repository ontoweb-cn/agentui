/**
 * chat-stream/store — Gateway 流式输出模块级 store(F-CSI-02)。
 *
 * 背景:流式状态原先全部保存在 `SingleChatBox` 的 Hook 内(useState/useRef/reader
 * 循环),路由切走(菜单切换)即随组件卸载丢失;刷新后也无 runId 可恢复。
 * 本 store 用模块级 Map + useSyncExternalStore 实现「零新依赖」的跨组件存活状态:
 * - reader 循环在模块层写 store(见 ./runner.ts),不依赖 React 挂载;
 * - 组件通过 `useGatewayStreamState(sessionId)` 订阅渲染,重新挂载即读回快照;
 * - runId 同步写 sessionStorage(`agentui_active_run_<sessionId>`),刷新后可恢复。
 *
 * 与 ragflow chat-stream/store.ts(模块级 zustand)思路一致;agentui 用
 * useSyncExternalStore 避免新增依赖。
 */
import {
  IReference,
  PendingApproval,
  PendingClarify,
  TokenUsage,
  ToolCallRecord,
} from '@/interfaces/database/chat';
import { useSyncExternalStore } from 'react';

export type GatewayStreamStatus =
  | 'idle'
  | 'streaming'
  | 'completed'
  | 'error'
  | 'stopped';

export interface GatewayStreamState {
  sessionId: string;
  runId: string | null;
  /** 当前 turn 的 agent id(submitApproval/submitClarify 构造 BFF URL 用) */
  agentId: string;
  status: GatewayStreamStatus;
  answer: string;
  reasoning: string;
  liveReasoning: string;
  toolCalls: ToolCallRecord[];
  usage: TokenUsage | null;
  reference?: IReference;
  error: string | null;
  errorDetails?: unknown;
  pendingApproval: PendingApproval | null;
  pendingClarify: PendingClarify | null;
  startedAt: number;
  updatedAt: number;
  finishedAt?: number;
}

export function createIdleGatewayStreamState(
  sessionId: string,
): GatewayStreamState {
  return {
    sessionId,
    runId: null,
    agentId: '',
    status: 'idle',
    answer: '',
    reasoning: '',
    liveReasoning: '',
    toolCalls: [],
    usage: null,
    error: null,
    errorDetails: undefined,
    pendingApproval: null,
    pendingClarify: null,
    startedAt: 0,
    updatedAt: 0,
  };
}

const sessions = new Map<string, GatewayStreamState>();
const controllers = new Map<string, AbortController>();
const listeners = new Set<() => void>();

/** QA-CSI-09: 模块级状态上限(超出时淘汰最久未更新的非流式会话),防长会话内存增长。 */
const MAX_STREAM_SESSIONS = 64;
/** 空 sessionId 共享只读 idle 快照(不进入缓存 Map)。 */
const sharedIdleState = createIdleGatewayStreamState('');

function evictIdleSessions(): void {
  if (sessions.size < MAX_STREAM_SESSIONS) return;
  const evictable = Array.from(sessions.entries())
    .filter(
      ([id, state]) =>
        !controllers.has(id) && state.status !== 'streaming' && id !== '',
    )
    .sort(
      (a, b) =>
        (a[1].updatedAt || a[1].startedAt) - (b[1].updatedAt || b[1].startedAt),
    );
  const removeCount = sessions.size - MAX_STREAM_SESSIONS + 1;
  for (let i = 0; i < removeCount && i < evictable.length; i += 1) {
    sessions.delete(evictable[i][0]);
  }
}

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeGatewayStream(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 取当前快照(引用稳定,absent 时惰性创建 idle 快照并缓存;空 key 不缓存)。 */
export function getGatewayStreamState(sessionId: string): GatewayStreamState {
  if (!sessionId) return sharedIdleState;
  let state = sessions.get(sessionId);
  if (!state) {
    evictIdleSessions();
    state = createIdleGatewayStreamState(sessionId);
    sessions.set(sessionId, state);
  }
  return state;
}

export function updateGatewayStreamState(
  sessionId: string,
  updater: (prev: GatewayStreamState) => GatewayStreamState,
): GatewayStreamState {
  if (!sessionId) return sharedIdleState;
  const prev = getGatewayStreamState(sessionId);
  const next = updater(prev);
  if (next === prev) return prev;
  sessions.set(sessionId, next);
  emit();
  return next;
}

/** 重置为指定状态(默认 idle),常用于开始新流 / 清理已同步的旧流。 */
export function resetGatewayStreamState(
  sessionId: string,
  patch: Partial<GatewayStreamState> = {},
): void {
  if (!sessionId) return;
  const now = Date.now();
  const next: GatewayStreamState = {
    ...createIdleGatewayStreamState(sessionId),
    startedAt: now,
    updatedAt: now,
    ...patch,
  };
  sessions.set(sessionId, next);
  emit();
}

/** 流结束后清理已完成态(历史已同步时调用,避免 overlay 残留)。 */
export function clearFinishedGatewayStream(sessionId: string): void {
  if (!sessionId) return;
  const state = sessions.get(sessionId);
  if (!state || state.status === 'streaming') return;
  if (state.status === 'idle') return;
  sessions.set(sessionId, createIdleGatewayStreamState(sessionId));
  emit();
}

export function beginGatewayStreamController(
  sessionId: string,
  controller?: AbortController,
): AbortController {
  const previous = controllers.get(sessionId);
  const next = controller ?? new AbortController();
  if (previous && previous !== next) {
    // M3 修复延续:新流开始前中止前一个流,避免旧 reader 污染新流。
    previous.abort();
  }
  controllers.set(sessionId, next);
  return next;
}

export function getGatewayStreamController(
  sessionId: string,
): AbortController | undefined {
  return controllers.get(sessionId);
}

export function endGatewayStreamController(
  sessionId: string,
  controller: AbortController,
): void {
  if (controllers.get(sessionId) === controller) {
    controllers.delete(sessionId);
  }
}

/** 显式停止/清理当前会话流(停止生成按钮、卸载清理等)。 */
export function abortGatewayStream(sessionId: string): void {
  const controller = controllers.get(sessionId);
  controllers.delete(sessionId);
  controller?.abort();
  clearActiveRunId(sessionId);
  const state = getGatewayStreamState(sessionId);
  if (state.status === 'streaming') {
    const now = Date.now();
    updateGatewayStreamState(sessionId, (prev) => ({
      ...prev,
      status: 'stopped',
      updatedAt: now,
      finishedAt: now,
    }));
  }
}

// ---------------------------------------------------------------------------
// 活跃 run 持久化(刷新/重挂恢复)
// ---------------------------------------------------------------------------

const ACTIVE_RUN_PREFIX = 'agentui_active_run_';

export function saveActiveRunId(sessionId: string, runId: string): void {
  if (!sessionId || !runId) return;
  try {
    sessionStorage.setItem(`${ACTIVE_RUN_PREFIX}${sessionId}`, runId);
  } catch {
    // sessionStorage 不可用:仅内存态,刷新即丢失(降级)
  }
}

export function loadActiveRunId(sessionId: string): string | null {
  if (!sessionId) return null;
  try {
    return sessionStorage.getItem(`${ACTIVE_RUN_PREFIX}${sessionId}`) || null;
  } catch {
    return null;
  }
}

export function clearActiveRunId(sessionId: string): void {
  if (!sessionId) return;
  try {
    sessionStorage.removeItem(`${ACTIVE_RUN_PREFIX}${sessionId}`);
  } catch {
    // ignore
  }
}

/** React 订阅 hook。 */
export function useGatewayStreamState(sessionId?: string): GatewayStreamState {
  const key = sessionId ?? '';
  return useSyncExternalStore(
    subscribeGatewayStream,
    () => getGatewayStreamState(key),
    () => getGatewayStreamState(key),
  );
}

/** 测试隔离:清空内存层(保留 listeners 以免破坏已挂载订阅)。 */
export function __resetGatewayStreamStoreForTest(): void {
  sessions.clear();
  controllers.clear();
}
