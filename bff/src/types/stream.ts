// @see specs/001-multi-harness-p0/contracts/stream-chunk.ts (authority source)
// @see specs/002-multi-harness-p1/contracts/canvas-workflow-sse-mapping.ts (P1 Canvas Workflow 映射)
/**
 * Contract: StreamChunk — BFF Unified Streaming Output
 *
 * Authority source: specs/001-multi-harness-p0/contracts/stream-chunk.ts
 * Runtime copy: bff/src/types/stream.ts
 *
 * Constitution references (v1.2.0):
 * - Principle IV (SSE Dual-Protocol Parsing, NON-NEGOTIABLE):
 *   type enum is LOCKED to 8 values, covers both backends' events.
 *   - Intellect RAG Canvas Workflow SSE (/api/v1/agents/chat/completions, frontend primary):
 *     produces delta / reasoning / done / error (P1 实现 parseCanvasWorkflowSSE)
 *   - Intellect RAG OpenAI 兼容 SSE (/openai/{chat_id}/chat/completions, external):
 *     produces delta / reasoning / usage / done / error (P3 实现 parseOpenAISSE)
 *   - Intellect Enterprise /api/sessions/{id}/chat/stream (custom events):
 *     produces delta / reasoning / tool_start / tool_complete / tool_progress /
 *     usage / done / error (P3 实现 parseIntellectEnterpriseSSE)
 *   - Intellect Enterprise /v1/chat/completions: NOT used by BFF (Principle VIII)
 *
 * Event → StreamChunk mapping (source-confirmed, do NOT invent):
 *   Intellect RAG Canvas Workflow SSE (from agent/canvas.py:419-592, P1 主通道):
 *     workflow_started                        → (internal, not emitted)
 *     node_started / node_finished            → (internal, not emitted; P3+ 可选 tool_*)
 *     message + data.content                  → StreamDelta
 *     message + data.start_to_think/end_to_think → StreamReasoning
 *     message_end + data.reference            → StreamDelta (empty content) + metadata.reference (Layer 3)
 *     workflow_finished                       → StreamDone (no [DONE] sentinel)
 *     non-200 response / parse failure        → StreamError
 *   Intellect RAG OpenAI SSE (external integration, P3):
 *     data: {"choices":[{"delta":{"content":"..."}}]} → StreamDelta
 *     data: {"choices":[{"delta":{"reasoning_content":"..."}}]} → StreamReasoning
 *     data: {"choices":[{"delta":{},"finish_reason":"stop"}]} → (internal)
 *     data: [DONE]           → StreamDone
 *     usage field in final chunk → StreamUsage
 *     non-200 response / parse failure → StreamError
 *   Intellect Enterprise custom SSE (from adapter.py _handle_session_chat_stream, P3):
 *     run.started             → (internal, not emitted)
 *     message.started         → (internal, not emitted)
 *     assistant.delta         → StreamDelta
 *     tool.progress + tool_name="_thinking" → StreamReasoning
 *     tool.progress + other tool_name       → StreamToolProgress
 *     tool.started            → StreamToolStart
 *     tool.completed          → StreamToolComplete
 *     tool.failed             → StreamError (with toolCallId)
 *     run.completed (data.usage) → StreamUsage, then StreamDone
 *     error                   → StreamError
 *     done                    → StreamDone (terminal signal)
 *
 * Parsers (implemented in P1/P3, NOT in P0):
 * - parseCanvasWorkflowSSE: bff/src/services/adapters/intellect-rag/parse-canvas-workflow-sse.ts (P1)
 * - parseOpenAISSE: bff/src/services/adapters/shared/sse-parser.ts (P3)
 * - parseIntellectEnterpriseSSE: bff/src/services/adapters/shared/intellect-enterprise-sse.ts (P3)
 */

// ---------------------------------------------------------------------------
// Token Usage
// ---------------------------------------------------------------------------

/**
 * Token 用量,来自 Intellect RAG `usage` 字段或企业版 `run.completed` 的 `data.usage`。
 */
export interface TokenUsage {
  /** 输入 token 数 */
  promptTokens: number;
  /** 输出 token 数 */
  completionTokens: number;
  /**
   * 模型上下文窗口长度(P1-4 防御性字段)。
   * /v1/runs 契约 v1.4.0 无此字段(仅 prompt/completion/total tokens);
   * 网关若将来在 run.completed usage 中提供 context_length 则自动透传,
   * 缺失时前端维持默认 128000。
   */
  contextLength?: number;
}

// ---------------------------------------------------------------------------
// StreamChunk (Discriminated Union)
// ---------------------------------------------------------------------------

/**
 * BFF 统一流式输出格式。
 *
 * type 枚举 v1.2.0 锁定为 8 个值(Constitution Principle IV v1.1.0 NON-NEGOTIABLE)。
 * v1.3.0 扩展为 10 值,新增 `approval_request`/`approval_responded`(Constitution Principle IV v1.3.0,
 * maintainer 显式批准 NON-NEGOTIABLE 例外)。仅 IntellectEnterpriseAdapter /v1/runs 主通道产出,
 * IntellectRagAdapter 不产出 approval 事件。
 * v1.4.0 扩展为 11 值,新增 `clarify_request`(Gateway /v1/chat/completions 流式端点发射,
 * BFF 解析后透传到前端 ClarifyCard 组件)。
 */
export type StreamChunk =
  | StreamRunStarted
  | StreamDelta
  | StreamReasoning
  | StreamToolStart
  | StreamToolComplete
  | StreamToolProgress
  | StreamUsage
  | StreamDone
  | StreamError
  | StreamApprovalRequest
  | StreamApprovalResponded
  | StreamClarifyRequest;

/**
 * run 已创建(v1.5.0 扩展,仅 IntellectEnterpriseAdapter /v1/runs 主通道产出)。
 *
 * adapter 在 POST /v1/runs 拿到 run_id 后、开始转发事件流之前立即产出本 chunk,
 * 让前端持久化 runId(sessionStorage),用于页面刷新/重新挂载后的 active-run 恢复。
 * Gateway 的 run.started 事件在本地广播路径可能早于 SSE 订阅而丢失,不能作为唯一来源。
 */
export interface StreamRunStarted {
  readonly type: 'run_started';
  /** Gateway run id(POST /v1/runs 响应 run_id) */
  runId: string;
  /** 关联 session id(请求 session_id 或网关返回的 session_id) */
  sessionId?: string;
}

export interface StreamDelta {
  /** 增量内容(模型输出文本) */
  readonly type: 'delta';
  /** 增量文本内容 */
  content: string;
}

export interface StreamReasoning {
  /** 思考链内容(企业版 reasoning,Intellect RAG 无此事件) */
  readonly type: 'reasoning';
  /** 思考链文本内容 */
  content: string;
}

export interface StreamToolStart {
  /** 工具调用开始(P3 企业版编码 Agent) */
  readonly type: 'tool_start';
  /** 工具名称 */
  toolName: string;
  /** 工具调用 ID(用于关联 tool_complete) */
  toolCallId: string;
  /** 工具参数(可选,后端可能流式分批) */
  args?: unknown;
}

export interface StreamToolComplete {
  /** 工具调用完成(P3) */
  readonly type: 'tool_complete';
  /** 工具调用 ID(关联 tool_start) */
  toolCallId: string;
  /** 工具返回结果(可选,后端可能不返回) */
  result?: unknown;
}

export interface StreamToolProgress {
  /** 工具进度增量(企业版 tool.progress 事件,非 _thinking) */
  readonly type: 'tool_progress';
  /** 工具名称 */
  toolName: string;
  /** 工具调用 ID(可选,后端可能不提供) */
  toolCallId?: string;
  /** 进度增量内容(preview / delta) */
  content: string;
}

export interface StreamUsage {
  /** Token 用量(企业版 run.completed.data.usage;Intellect RAG usage 字段) */
  readonly type: 'usage';
  /** Token 用量 */
  usage: TokenUsage;
}

export interface StreamDone {
  /** 流结束(Intellect RAG data: [DONE];企业版 done 事件 / run.completed 终止) */
  readonly type: 'done';
}

export interface StreamError {
  /** 流错误(任意后端错误) */
  readonly type: 'error';
  /** 错误消息 */
  message: string;
  /** 错误码(可选,后端特定) */
  code?: string;
  /** 关联的工具调用 ID(企业版 tool.failed 时填充) */
  toolCallId?: string;
  /**
   * Provider 错误详情(P3 启用)。
   * 上游 provider 返回的原始 JSON,用于前端 ProviderErrorDetails 组件渲染折叠区块。
   * BFF 序列化时用 safeJsonSerialize 过滤不可序列化类型(function/symbol/circular)。
   */
  details?: unknown;
}

// ---------------------------------------------------------------------------
// Approval events (v1.3.0 扩展,仅 IntellectEnterpriseAdapter /v1/runs 主通道产出)
// ---------------------------------------------------------------------------

/**
 * 工具审批请求(intellect-team /v1/runs events `approval.request` 事件)。
 *
 * Constitution Principle IV v1.3.0 + Principle VIII:
 * - 当工具需人工审批时,intellect-team 发射 `approval.request` SSE 事件
 * - BFF 解析为 StreamApprovalRequest,透传到前端 ApprovalCard 组件
 * - `arguments` 是原始 JSON 字符串(非对象),前端按需 parse
 * - `runId` 用于关联 run,前端提交审批时回传
 *
 * 注:无 toolCallId 字段(intellect-team approval.request payload 不含 tool_id),
 * 前端按 toolName 匹配 tool_* 事件(BFF serializeChunk 过滤 tool_* 事件避免重复 UI)。
 */
export interface StreamApprovalRequest {
  readonly type: 'approval_request';
  /** 工具名称 */
  toolName: string;
  /** 原始 JSON 字符串(intellect-team 透传,前端按需 parse) */
  arguments: string;
  /** 可选审批选项(intellect-team 默认提供 4 个) */
  choices: Array<'once' | 'session' | 'always' | 'deny'>;
  /** 关联的 run ID(前端提交审批时回传) */
  runId: string;
}

/**
 * 工具审批已提交(intellect-team /v1/runs events `approval.responded` 事件)。
 *
 * Constitution Principle IV v1.3.0 + Principle VIII:
 * - 用户提交审批后,intellect-team 发射 `approval.responded` SSE 事件
 * - BFF 解析为 StreamApprovalResponded,透传到前端更新 ApprovalCard 状态
 * - `resolved` 表示已解决的审批请求数量
 */
export interface StreamApprovalResponded {
  readonly type: 'approval_responded';
  /** 用户选择的审批选项 */
  choice: 'once' | 'session' | 'always' | 'deny';
  /** 已解决的审批请求数量 */
  resolved: number;
  /** 关联的 run ID */
  runId: string;
}

// ---------------------------------------------------------------------------
// Clarify events (v1.4.0 扩展,Gateway /v1/chat/completions 流式端点产出)
// ---------------------------------------------------------------------------

/**
 * 澄清请求(Gateway `clarify` SSE 事件)。
 *
 * 来源:intellect-team api_server.rs `set_clarify_fn` 注入的 clarify 工具。
 * - 当 LLM 调用 clarify 工具时,Gateway 在 /v1/chat/completions 流式端点发射 `clarify` SSE 事件
 * - BFF 解析为 StreamClarifyRequest,透传到前端 ClarifyCard 组件
 * - 用户提交答案后,BFF 调用 `POST /v1/chat/completions/{session_id}/clarify` 回调端点
 * - `clarifyId` 格式为 `session_id:timestamp_ms`,前端提交时回传
 * - `sessionId` 用于构造回调路径,前端也可用于关联会话上下文
 *
 * 注:clarify 是非阻塞 UI(用户可边回答边看其它事件),与 approval 的阻塞模型不同,
 * 因此 streamChunksAsSSE 不在 clarify_request 后过滤 tool_* 事件。
 */
export interface StreamClarifyRequest {
  readonly type: 'clarify_request';
  /** 澄清问题文本 */
  question: string;
  /** 可选答案选项(可能为空数组,表示自由文本输入) */
  choices: string[];
  /** clarify ID,格式 `session_id:timestamp_ms`,提交答案时回传 */
  clarifyId: string;
  /** 关联的 session ID,用于构造回调路径 */
  sessionId: string;
}

// ---------------------------------------------------------------------------
// Stream Helpers
// ---------------------------------------------------------------------------

/**
 * 流式方法的返回类型。
 * Adapter 的 sendMessage 返回 AsyncIterable<StreamChunk>,
 * BFF 路由层用 for-await-of 消费并透传给前端 SSE。
 */
export type StreamIterable = AsyncIterable<StreamChunk>;

/**
 * 类型守卫:是否为终止 chunk(done / error)。
 * BFF 路由层据此关闭 SSE 连接。
 */
export function isTerminalChunk(chunk: StreamChunk): boolean {
  return chunk.type === 'done' || chunk.type === 'error';
}
