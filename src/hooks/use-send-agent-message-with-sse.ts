/**
 * useSendAgentMessageWithSse — Gateway 路径专用 SSE hook(F-CSI-02 重构)。
 *
 * 仅服务 gateway 路径（BFF `/agents/chat/completions` → IntellectEnterpriseAdapter /
 * IntellectRagAdapter），按 `val.event` 路由到不同处理器，避免 tool/usage 事件污染 answer 状态。
 *
 * 重构要点(2026-01-02):
 * - 流式状态与 reader 循环迁到模块级 store/runner(`pages/next-chats/chat-stream/`),
 *   组件卸载(切菜单)不中断流,重挂后读回同一份快照;
 * - 本 hook 变薄壳:用 useSyncExternalStore 订阅当前 session 流状态,
 *   `send()` 委托 `runGatewayStream`(内部产出 run_started 供刷新恢复);
 * - `submitApproval`/`submitClarify` 保持原有校验与提示逻辑,读写 store 快照。
 *
 * 关键设计:
 * - `answer` 字段语义与 `useSendMessageWithSse` 保持一致，便于 use-send-chat-message.ts 无缝切换
 * - `send()` 返回值结构 `{ data, response }` 与 `useSendMessageWithSse` 一致
 * - 复用 `useSetDoneRecord` 逻辑（多 chat box 场景的 done 状态管理）
 */

import { Authorization } from '@/constants/authorization';
import { ResponseType } from '@/interfaces/database/base';
import { IAnswer, IReference } from '@/interfaces/database/chat';
import {
  resumeGatewayStream,
  runGatewayStream,
} from '@/pages/next-chats/chat-stream/runner';
import {
  abortGatewayStream,
  getGatewayStreamState,
  updateGatewayStreamState,
  useGatewayStreamState,
  type GatewayStreamState,
} from '@/pages/next-chats/chat-stream/store';
import api from '@/utils/api';
import { getAuthorization } from '@/utils/authorization-util';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

// ---------------------------------------------------------------------------
// Hook 主逻辑
// ---------------------------------------------------------------------------
// QA-CSI-08: 移除已无消费者的多 chat box 兼容面(doneRecord/setDone/resetAnswer/
// reset/clearDoneRecord);Gateway 路径单一消费者为 useSendMessage,状态由模块级
// store 承载。

export const useSendAgentMessageWithSse = (sessionKey?: string) => {
  const { t } = useTranslation();
  const state: GatewayStreamState = useGatewayStreamState(sessionKey);

  const send = useCallback(
    async (
      url: string,
      body: {
        session_id?: string;
        conversation_id?: string;
      } & Record<string, unknown>,
      controller?: AbortController,
    ): Promise<
      { response: Response; data: ResponseType | null } | undefined
    > => {
      const sessionId = String(
        body?.session_id ?? body?.conversation_id ?? sessionKey ?? 'default',
      );
      return runGatewayStream({
        url,
        body,
        sessionId,
        controller,
      });
    },
    [sessionKey],
  );

  const stopOutputMessage = useCallback(() => {
    if (sessionKey) abortGatewayStream(sessionKey);
  }, [sessionKey]);

  /**
   * v1.3.0 提交工具审批。
   *
   * 调用 BFF POST /api/bff/agents/:agentId/runs/:runId/approval 路由,
   * 携带 { choice: 'once' | 'session' | 'always' | 'deny' } body。
   */
  const submitApproval = useCallback(
    async (
      choice: 'once' | 'session' | 'always' | 'deny',
    ): Promise<boolean> => {
      if (!sessionKey) return false;
      const current = getGatewayStreamState(sessionKey);
      const pending = current.pendingApproval;
      if (!pending || pending.status !== 'pending') {
        return false;
      }
      const agentId = current.agentId;
      if (!agentId) {
        console.warn(
          '[useSendAgentMessageWithSse] submitApproval: agentId missing, cannot construct BFF URL',
        );
        toast.error(t('approval.notSupported'));
        return false;
      }

      const url = api.agentRunApproval(agentId, pending.runId);
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            [Authorization]: getAuthorization(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ choice }),
        });

        if (!response.ok) {
          const errorText = await response.text().catch(() => '');
          let errorBody: {
            code?: number;
            message?: string;
            errorCode?: string;
          } | null = null;
          try {
            errorBody = JSON.parse(errorText) as {
              code?: number;
              message?: string;
              errorCode?: string;
            };
          } catch {
            // 非 JSON 错误响应,保持 null 走通用提示
          }
          console.warn(
            '[useSendAgentMessageWithSse] submitApproval failed:',
            response.status,
            errorText,
          );
          if (response.status === 403) {
            toast.error(t('approval.forbidden'));
          } else if (response.status === 409) {
            toast.error(t('approval.alreadyResolved'));
          } else if (
            errorBody?.errorCode === 'always_not_allowed_in_shared_session'
          ) {
            toast.error(t('approval.sharedAlwaysNotAllowed'));
          } else if (
            typeof errorBody?.message === 'string' &&
            errorBody.message &&
            errorBody.message !== 'Adapter error'
          ) {
            toast.error(errorBody.message);
          } else {
            toast.error(t('approval.submitFailed'));
          }
          return false;
        }

        const data = (await response.json().catch(() => null)) as {
          runId?: string;
          choice?: string;
          resolved?: number;
        } | null;

        if (!data || typeof data.resolved !== 'number' || data.resolved < 1) {
          console.warn(
            '[useSendAgentMessageWithSse] submitApproval: invalid response, resolved<1',
            data,
          );
          toast.error(t('approval.submitFailed'));
          return false;
        }

        if (
          data?.choice &&
          data.choice !== choice &&
          (data.choice === 'once' ||
            data.choice === 'session' ||
            data.choice === 'always' ||
            data.choice === 'deny')
        ) {
          console.warn(
            '[useSendAgentMessageWithSse] submitApproval: BFF returned different choice:',
            data.choice,
            'expected:',
            choice,
          );
        }

        // 引用相等校验:期间被 reset/新 turn 覆盖则不再更新
        const after = getGatewayStreamState(sessionKey);
        if (after.pendingApproval !== pending) {
          console.warn(
            '[useSendAgentMessageWithSse] submitApproval: pendingApproval ref changed during fetch, skip update',
          );
          return true;
        }

        updateGatewayStreamState(sessionKey, (s) =>
          s.pendingApproval === pending
            ? {
                ...s,
                pendingApproval: {
                  ...pending,
                  status: 'submitted',
                  submittedChoice: choice,
                  submittedAt: Date.now(),
                },
              }
            : s,
        );
        return true;
      } catch (err) {
        console.warn(
          '[useSendAgentMessageWithSse] submitApproval network error:',
          err,
        );
        toast.error(t('approval.submitFailed'));
        return false;
      }
    },
    [sessionKey, t],
  );

  /**
   * 提交 clarify 澄清回答。
   */
  const submitClarify = useCallback(
    async (answer: string): Promise<boolean> => {
      if (!sessionKey) return false;
      const current = getGatewayStreamState(sessionKey);
      const pending = current.pendingClarify;
      if (!pending || pending.status !== 'pending') {
        return false;
      }
      const agentId = current.agentId;
      if (!agentId) {
        console.warn(
          '[useSendAgentMessageWithSse] submitClarify: agentId missing, cannot construct BFF URL',
        );
        toast.error(t('clarify.notSupported'));
        return false;
      }

      const url = api.agentSessionClarify(agentId, pending.sessionId);
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            [Authorization]: getAuthorization(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            clarify_id: pending.clarifyId,
            answer,
          }),
        });

        if (!response.ok) {
          console.warn(
            '[useSendAgentMessageWithSse] submitClarify failed:',
            response.status,
            await response.text().catch(() => ''),
          );
          toast.error(t('clarify.submitFailed'));
          return false;
        }

        const data = (await response.json().catch(() => null)) as {
          code?: number;
          message?: string;
          data?: { status?: string };
        } | null;

        if (!data || data.code !== 0) {
          console.warn(
            '[useSendAgentMessageWithSse] submitClarify: invalid response, code!=0',
            data,
          );
          toast.error(data?.message || t('clarify.submitFailed'));
          return false;
        }

        const after = getGatewayStreamState(sessionKey);
        if (after.pendingClarify !== pending) {
          console.warn(
            '[useSendAgentMessageWithSse] submitClarify: pendingClarify ref changed during fetch, skip update',
          );
          return true;
        }

        updateGatewayStreamState(sessionKey, (s) =>
          s.pendingClarify === pending
            ? {
                ...s,
                pendingClarify: {
                  ...pending,
                  status: 'submitted',
                  submittedAnswer: answer,
                  submittedAt: Date.now(),
                },
              }
            : s,
        );
        return true;
      } catch (err) {
        console.warn(
          '[useSendAgentMessageWithSse] submitClarify network error:',
          err,
        );
        toast.error(t('clarify.submitFailed'));
        return false;
      }
    },
    [sessionKey, t],
  );

  const answer: IAnswer = useMemo(
    () => ({
      answer: state.answer,
      conversationId: state.sessionId,
      ...(state.reference ? { reference: state.reference as IReference } : {}),
    }),
    [state.answer, state.sessionId, state.reference],
  );

  return {
    send,
    answer,
    done: state.status !== 'streaming',
    stopOutputMessage,
    // 实时渲染字段(store 快照)
    reasoning: state.reasoning,
    liveReasoning: state.liveReasoning,
    toolCalls: state.toolCalls,
    usage: state.usage,
    error: state.error,
    errorDetails: state.errorDetails,
    pendingApproval: state.pendingApproval,
    pendingClarify: state.pendingClarify,
    // v1.5.0: runId(刷新恢复)与完整状态快照(供 overlay 合并)
    runId: state.runId,
    liveState: state,
    submitApproval,
    submitClarify,
    isStreaming: state.status === 'streaming',
    resume: resumeGatewayStream,
  };
};
