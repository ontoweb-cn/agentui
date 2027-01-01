/**
 * gateway-chat-history — 把 Gateway 持久化的消息行归一化为「turn 级」前端消息(F-CSI-03)。
 *
 * 背景:
 * - 实时流式态下,一个用户提问始终对应 1 条 user + 1 条 assistant(正文 + 聚合
 *   toolCalls + reasoning + 审批状态,全部挂在同一条 assistant 消息上)。
 * - Gateway 持久化按 LLM step 落行:一个带工具调用的 turn 会产生
 *   `assistant(tool_calls) → tool(result) → assistant(final)` 多行;每个 assistant
 *   step 完成后立即落库,响应结束后落最终文本。
 * - 旧实现逐行映射并人为插入空 user 占位消息 → 刷新后出现多个「活动 1 个工具」
 *   卡片 + 空用户头像 + 正文被拆开 + 空 logo(见用户截图 2)。
 *
 * 本模块输出的结构与实时态同构:同一 user turn 下的 assistant 行合并成 1 条
 * assistant 消息,正文按序拼接、工具调用按 tool_call_id 绑定 tool 行结果、
 * reasoning 合并、clarify 工具调用转为 pendingClarify。
 */
import { MessageType } from '@/constants/chat';
import {
  IMessage,
  PendingClarify,
  ToolCallRecord,
} from '@/interfaces/database/chat';
import { toEpochMs } from './message-time';

export interface NormalizeGatewayHistoryOptions {
  /** 当前会话 id(clarifyId 与部分稳定 id 生成用) */
  sessionId?: string;
}

interface ToolResultInfo {
  content: unknown;
  toolName: string;
}

interface PendingAssistant {
  id?: string;
  contents: string[];
  toolCalls: ToolCallRecord[];
  reasoningParts: string[];
  pendingClarify: PendingClarify | null;
  createdAt?: number;
  finishReason?: string;
}

type RawRow = Record<string, unknown>;

/** 解析可能是 JSON 字符串的参数/结果(仅当以 { 或 [ 开头时尝试)。 */
export function parseMaybeJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed) return value;
  if (trimmed[0] !== '{' && trimmed[0] !== '[') return value;
  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}

/**
 * 归一化 Gateway 持久化的 content 字段:
 * - 多模态 row 可能带 `\u0001json:`(新) / `\u0000json:`(旧) 哨兵前缀,内容为
 *   JSON(如 `{"_parts":[...]}` 或 parts 数组);
 * - 数组 content(Anthropic 风格)抽取 text 片段;
 * - 其他原样转字符串。
 */
export function normalizeGatewayContent(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if (typeof record.text === 'string') return record.text;
    if (typeof record.content === 'string') return record.content;
  }
  if (Array.isArray(value)) {
    return value
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object') {
          const record = part as Record<string, unknown>;
          if (typeof record.text === 'string') return record.text;
          if (typeof record.content === 'string') return record.content;
        }
        return '';
      })
      .filter((text) => text.length > 0)
      .join('\n');
  }
  if (typeof value !== 'string') return String(value);
  const text = value;
  if (text.startsWith('\u0001json:') || text.startsWith('\u0000json:')) {
    try {
      const parsed = JSON.parse(text.slice(6)) as unknown;
      if (
        parsed &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as { _parts?: unknown })._parts)
      ) {
        return normalizeGatewayContent(
          (parsed as { _parts: unknown[] })._parts,
        );
      }
      return normalizeGatewayContent(parsed);
    } catch {
      return text;
    }
  }
  return text;
}

function isToolErrorResult(result: unknown): boolean {
  if (!result || typeof result !== 'object') return false;
  const record = result as Record<string, unknown>;
  return (
    record.error !== undefined && record.error !== null && record.error !== ''
  );
}

function extractClarifyAnswer(result: unknown): string | undefined {
  if (result == null) return undefined;
  let parsed: unknown = result;
  if (typeof parsed === 'string') {
    parsed = parseMaybeJson(parsed);
  }
  if (parsed && typeof parsed === 'object') {
    const response = (parsed as Record<string, unknown>).response;
    if (typeof response === 'string') return response;
  }
  return typeof result === 'string' ? result : undefined;
}

function toMs(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (value === undefined || value === null) continue;
    const ms = toEpochMs(value);
    if (typeof ms === 'number' && Number.isFinite(ms)) return ms;
  }
  return undefined;
}

function mergeAssistantRow(
  pending: PendingAssistant,
  row: RawRow,
  toolResultByCallId: Map<string, ToolResultInfo>,
  sessionId: string,
  rowIndex: number,
): void {
  if (pending.id === undefined) {
    const rawId = row.message_uid ?? row.id;
    if (rawId !== undefined && rawId !== null) pending.id = String(rawId);
  }
  const rowMs = toMs(row.createdAt, row.created_at, row.timestamp);
  if (rowMs !== undefined) {
    pending.createdAt =
      pending.createdAt === undefined
        ? rowMs
        : Math.min(pending.createdAt, rowMs);
  }
  if (typeof row.finish_reason === 'string') {
    pending.finishReason = row.finish_reason;
  }

  const content = normalizeGatewayContent(row.content);
  if (content.trim().length > 0) {
    pending.contents.push(content);
  }
  const reasoningRaw = row.reasoning_content ?? row.reasoning;
  if (typeof reasoningRaw === 'string' && reasoningRaw.trim().length > 0) {
    pending.reasoningParts.push(reasoningRaw);
  }

  if (!Array.isArray(row.tool_calls)) return;
  for (const rawTc of row.tool_calls) {
    if (!rawTc || typeof rawTc !== 'object') continue;
    const tc = rawTc as Record<string, unknown>;
    const callIdRaw = tc.id ?? tc.call_id ?? '';
    const callId = String(callIdRaw ?? '');
    const fn = (tc.function ?? tc) as Record<string, unknown>;
    const toolName = String(fn.name ?? tc.name ?? '');
    const args = parseMaybeJson(fn.arguments ?? tc.arguments ?? tc.input);
    const toolResult = callId ? toolResultByCallId.get(callId) : undefined;

    if (toolName === 'clarify' && args && typeof args === 'object') {
      const clarifyArgs = args as { question?: unknown; choices?: unknown };
      const hasResult = Boolean(toolResult);
      const submittedAnswer = hasResult
        ? extractClarifyAnswer(toolResult?.content)
        : undefined;
      const startedAt = rowMs ?? 0;
      // QA-CSI-07: 时间戳缺失时不得退化为 :0(多个 clarify 会撞同一 id);
      // 用行序号生成稳定非零 token。
      const clarifyToken = rowMs ?? rowIndex + 1;
      // 说明:历史消息模型单个 IMessage 仅承载一个 pendingClarify,同回合多次
      // clarify 时保留最后一次(last-wins,见评审 QA-CSI-07 记录)。
      pending.pendingClarify = {
        question: String(clarifyArgs.question ?? ''),
        choices: Array.isArray(clarifyArgs.choices)
          ? clarifyArgs.choices.map(String)
          : [],
        clarifyId: `${sessionId}:${clarifyToken}`,
        sessionId,
        status: hasResult ? 'submitted' : 'pending',
        ...(submittedAnswer !== undefined ? { submittedAnswer } : {}),
        ...(hasResult ? { submittedAt: startedAt } : {}),
      };
      continue;
    }

    // 同一 tool_call 可能因 Gateway 重放出现在多行:按 callId 去重
    if (callId && pending.toolCalls.some((x) => x.toolCallId === callId)) {
      continue;
    }
    const status: ToolCallRecord['status'] = toolResult
      ? isToolErrorResult(toolResult.content)
        ? 'failed'
        : 'completed'
      : 'completed';
    pending.toolCalls.push({
      toolCallId: callId || `history-call-${pending.toolCalls.length}`,
      toolName: toolName || toolResult?.toolName || '',
      args,
      ...(toolResult ? { result: toolResult.content } : {}),
      status,
      startedAt: rowMs ?? 0,
    });
  }
}

function buildAssistantMessage(pending: PendingAssistant): IMessage | null {
  const content = pending.contents
    .map((text) => text.trim())
    .filter((text) => text.length > 0)
    .join('\n\n');
  const reasoning = pending.reasoningParts.join('\n\n').trim();
  const hasTools = pending.toolCalls.length > 0;
  if (!content && !hasTools && !pending.pendingClarify && !reasoning) {
    return null;
  }
  const message: Record<string, unknown> = {
    role: MessageType.Assistant,
    content,
  };
  if (pending.id !== undefined) message.id = pending.id;
  if (hasTools) message.toolCalls = pending.toolCalls;
  if (reasoning) message.reasoning = reasoning;
  if (pending.pendingClarify) message.pendingClarify = pending.pendingClarify;
  if (pending.createdAt !== undefined) message.createdAt = pending.createdAt;
  return message as unknown as IMessage;
}

/**
 * 将 Gateway 历史消息行(混合 user/assistant/tool)归一化为 IMessage[]:
 * 每个 user turn → 1 条 user + 至多 1 条聚合后的 assistant。
 */
export function normalizeGatewayHistoryMessages(
  rawMessages: unknown,
  options: NormalizeGatewayHistoryOptions = {},
): IMessage[] {
  const rows = Array.isArray(rawMessages) ? (rawMessages as RawRow[]) : [];
  const sessionId = options.sessionId ?? '';

  // 1. 建立 tool 结果索引(tool 行不单独渲染,结果绑定到对应 toolCall)
  const toolResultByCallId = new Map<string, ToolResultInfo>();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    if (String(row.role ?? '') !== 'tool') continue;
    const callId = row.tool_call_id != null ? String(row.tool_call_id) : '';
    if (!callId) continue;
    const rawContent = normalizeGatewayContent(row.content);
    toolResultByCallId.set(callId, {
      content: parseMaybeJson(rawContent),
      toolName: String(row.tool_name ?? ''),
    });
  }

  // 2. 顺序遍历,按 turn 合并 assistant 行
  const result: IMessage[] = [];
  let pendingAssistant: PendingAssistant | null = null;
  let syntheticIndex = 0;

  const flushAssistant = () => {
    if (!pendingAssistant) return;
    const built = buildAssistantMessage(pendingAssistant);
    if (built) {
      if (!built.id) {
        built.id = `history-assistant-${sessionId || 'session'}-${syntheticIndex++}`;
      }
      result.push(built);
    }
    pendingAssistant = null;
  };

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex];
    if (!row || typeof row !== 'object') continue;
    const role = String(row.role ?? '');
    if (role === 'user') {
      flushAssistant();
      const content = normalizeGatewayContent(row.content);
      const createdAt = toMs(row.createdAt, row.created_at, row.timestamp);
      const rawId = row.message_uid ?? row.id;
      const user: Record<string, unknown> = {
        role: MessageType.User,
        content,
      };
      if (rawId !== undefined && rawId !== null) user.id = String(rawId);
      else
        user.id = `history-user-${sessionId || 'session'}-${syntheticIndex++}`;
      if (createdAt !== undefined) user.createdAt = createdAt;
      result.push(user as unknown as IMessage);
      continue;
    }
    if (role === 'assistant') {
      const rowHasToolCalls =
        Array.isArray(row.tool_calls) && row.tool_calls.length > 0;
      const rowHasContent =
        normalizeGatewayContent(row.content).trim().length > 0;
      if (pendingAssistant) {
        // 兼容 Gateway 未落 user 行的旧数据:上一个 assistant 回合已经终态
        // (finish_reason 非 tool_calls,如 stop/length)时,下一条 assistant 视为
        // 新回合,避免多轮 assistant 被合并成一条丢失边界。
        const terminalByFinishReason =
          Boolean(pendingAssistant.finishReason) &&
          pendingAssistant.finishReason !== 'tool_calls';
        // QA-CSI-07: 老数据缺 finish_reason 时的启发式:上一段已有纯文本回答
        // (无工具调用)且新行也是纯文本 → 视为新回合,避免两轮回答被拼在一起。
        const heuristicNewTurn =
          !pendingAssistant.finishReason &&
          pendingAssistant.contents.length > 0 &&
          pendingAssistant.toolCalls.length === 0 &&
          rowHasContent &&
          !rowHasToolCalls;
        if (terminalByFinishReason || heuristicNewTurn) {
          flushAssistant();
        }
      }
      if (!pendingAssistant) {
        pendingAssistant = {
          contents: [],
          toolCalls: [],
          reasoningParts: [],
          pendingClarify: null,
        };
      }
      mergeAssistantRow(
        pendingAssistant,
        row,
        toolResultByCallId,
        sessionId,
        rowIndex,
      );
      continue;
    }
    // role === 'tool' 已在上方索引;其他未知 role 忽略
  }
  flushAssistant();

  return result;
}
