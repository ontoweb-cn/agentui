// Canvas plugin types — re-exports from shared interfaces
// Incrementally migrate canvas-specific types here as the plugin becomes self-contained.
// Current: delegates to @/interfaces/database/agent (shared source of truth).

export type {
  BaseNode,
  BaseNodeData,
  DSL,
  DSLComponents,
  GlobalVariableType,
  IAgentLogMessage,
  IAgentLogResponse,
  IAgentLogsRequest,
  IAgentLogsResponse,
  IFlow,
  IFlowTemplate,
  IGraph,
  IOperator,
  IOperatorNode,
  IRagNode,
  ITraceData,
  IWebhookTrace,
  IntellectNodeType,
} from '@/interfaces/database/agent';

export type {
  IAgentWebhookTraceRequest,
  IDebugSingleRequestBody,
} from '@/interfaces/request/agent';
