import { NextMessageInputOnPressEnterParameter } from '@/components/message-input/next';
import { MessageType } from '@/constants/chat';
import {
  useHandleMessageInputChange,
  useRegenerateMessage,
  useSelectDerivedMessages,
  useSendMessageWithSse,
} from '@/hooks/logic-hooks';
import {
  ChatApiAction,
  useDeleteMessage,
  useFetchChat,
  useGetChatSearchParams,
  usePatchChat,
} from '@/hooks/use-chat-request';
import {
  clearInflight,
  loadInflight,
  mergeInflightTailMessages,
  saveInflight,
} from '@/hooks/use-inflight-state';
import { useFetchAllAddedModels } from '@/hooks/use-llm-request';
import { useSendAgentMessageWithSse } from '@/hooks/use-send-agent-message-with-sse';
import { ICommandContext, isSlashCommandVisible } from '@/interfaces/command';
import { IMessage } from '@/interfaces/database/chat';
import gatewayChatService, {
  GATEWAY_CHAT_AGENT_ID,
} from '@/services/gateway-chat-service';
import api from '@/utils/api';
import { useQueryClient } from '@tanstack/react-query';
import { trim } from 'lodash';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { toast } from 'sonner';
import { v4 as uuid } from 'uuid';
import {
  applyGatewayLiveState,
  hasGatewayLiveActivity,
} from '../chat-stream/message-merge';
import { recoverGatewayRun } from '../chat-stream/runner';
import { useCreateConversationBeforeSendMessage } from './use-chat-url';
import { useIsGatewayChat } from './use-is-gateway-chat';
import { useFindPrologueFromDialogList } from './use-select-conversation-list';
import { useUploadFile } from './use-upload-file';

export const useSelectNextMessages = () => {
  const {
    scrollRef,
    messageContainerRef,
    setDerivedMessages,
    derivedMessages,
    addNewestAnswer,
    addNewestQuestion,
    removeLatestMessage,
    removeMessageById,
    removeMessagesAfterCurrentMessage,
  } = useSelectDerivedMessages();
  const { isNew, conversationId } = useGetChatSearchParams();
  const { id: dialogId } = useParams();
  const prologue = useFindPrologueFromDialogList();
  const isGatewayChat = useIsGatewayChat();

  const addPrologue = useCallback(() => {
    // Gateway chat: conversationId === dialogId, prologue 恒为空,跳过。
    // isNew=true 是 intellect-rag 延迟创建语义,对 Gateway chat 无效,
    // 且会覆盖正在加载的服务端消息,导致 chat 内容不显示(F-CSI-01 统一判定)。
    if (dialogId !== '' && isNew === 'true' && !isGatewayChat) {
      const nextMessage = {
        role: MessageType.Assistant,
        content: prologue,
        id: uuid(),
        conversationId: conversationId,
      } as IMessage;

      setDerivedMessages([nextMessage]);
    }
  }, [
    conversationId,
    dialogId,
    isNew,
    isGatewayChat,
    prologue,
    setDerivedMessages,
  ]);

  useEffect(() => {
    addPrologue();
  }, [addPrologue]);

  return {
    scrollRef,
    messageContainerRef,
    derivedMessages,
    addNewestAnswer,
    addNewestQuestion,
    removeLatestMessage,
    removeMessageById,
    removeMessagesAfterCurrentMessage,
    setDerivedMessages,
  };
};

export const useSendMessage = (
  controller: AbortController,
  options?: { onStreamFinished?: () => void },
) => {
  const { conversationId, isNew } = useGetChatSearchParams();
  const { handleInputChange, value, setValue } = useHandleMessageInputChange();

  const { handleUploadFile, isUploading, removeFile, files, clearFiles } =
    useUploadFile();

  const { id: chatId } = useParams();
  const queryClient = useQueryClient();
  // P0 评审 §3.1/§4-step4：同时调用两个 hook，根据 isGatewayChat 选择使用哪个的 send/answer/done。
  // useSendMessageWithSse 保持原样服务 RAG 增强路径（envelope-wrapped 格式），零回归。
  // useSendAgentMessageWithSse 服务 gateway 路径（BFF {event, data} 格式），按 event 路由避免 answer 被污染。
  const ragSse = useSendMessageWithSse();
  const isGatewayChat = useIsGatewayChat();
  // F-CSI-02: 订阅当前会话的模块级流状态(卸载后 reader 仍在模块层继续消费)
  const gatewaySse = useSendAgentMessageWithSse(
    isGatewayChat ? chatId : conversationId || chatId,
  );
  const {
    scrollRef,
    messageContainerRef,
    derivedMessages,
    addNewestAnswer,
    addNewestQuestion,
    removeLatestMessage,
    removeMessageById,
    removeMessagesAfterCurrentMessage,
    setDerivedMessages,
  } = useSelectNextMessages();

  const gatewayLive = gatewaySse.liveState;
  const onStreamFinishedRef = useRef(options?.onStreamFinished);
  onStreamFinishedRef.current = options?.onStreamFinished;

  // P0-3: gateway 会话级模型选择。
  // 网关侧无 user-model 持久化字段(PATCH 仅 title),与 chat_app_name_<id> 同款
  // localStorage 兜底;空串 = 跟随网关默认模型。发送时经 body.model_id 透传
  // (BFF completions 路由 → /v1/runs body.model)。
  const [selectedModel, setSelectedModel] = useState('');
  useEffect(() => {
    if (!chatId) {
      setSelectedModel('');
      return;
    }
    try {
      setSelectedModel(localStorage.getItem(`chat_model_${chatId}`) ?? '');
    } catch {
      setSelectedModel('');
    }
  }, [chatId]);

  // workspace-wire: 会话工作区状态。
  // 初始值来自 Gateway session(FetchChat → IDialog.workspace);芯片保存后本地
  // 同步 + 失效缓存。发送时每轮透传给 /v1/runs(网关 fail-closed 校验)。
  const { data: chatData } = useFetchChat();
  const [workspace, setWorkspace] = useState<string | undefined>(undefined);
  useEffect(() => {
    setWorkspace(chatData?.workspace || undefined);
  }, [chatData?.workspace]);
  const handleSelectedModelChange = useCallback(
    (model: string) => {
      setSelectedModel(model);
      try {
        if (chatId) localStorage.setItem(`chat_model_${chatId}`, model);
      } catch {
        // localStorage 不可用(隐私模式等):仅内存态,本轮会话内仍生效
      }
    },
    [chatId],
  );

  // 根据当前 chat 来源选择对应 hook 的状态（answer/done/send）
  const activeSse = isGatewayChat ? gatewaySse : ragSse;
  const { answer, done } = activeSse;

  const sendMessage = useCallback(
    async ({
      message,
      currentConversationId,
      messages,
      enableInternet,
      enableThinking,
    }: {
      message: IMessage;
      currentConversationId?: string;
      messages?: IMessage[];
    } & NextMessageInputOnPressEnterParameter) => {
      const sessionId = currentConversationId || conversationId || chatId || '';

      // QA-CSI-05: optimistic INFLIGHT 在发送前落盘(含 user 向量消息)。
      // 原实现在 await send 之后保存:若流快速完成并触发 clearInflight,
      // 过期闭包会把旧快照写回,导致下次挂载复活陈旧/重复消息。
      if (sessionId) {
        saveInflight({
          sessionId,
          messages: [...(derivedMessages ?? []), message],
          toolCalls: [],
          reasoning: '',
          uploadedFiles: [],
          updatedAt: Date.now(),
        });
      }

      const send = isGatewayChat ? gatewaySse.send : ragSse.send;

      const res = isGatewayChat
        ? await send(
            api.agentChatCompletion,
            {
              session_id: sessionId,
              content: message.content,
              agent_id: GATEWAY_CHAT_AGENT_ID,
              // P0-3: 会话级模型选择(localStorage 兜底,空串=跟随网关默认)。
              // 网关 /v1/runs body.model;社区版网关必须显式 model 否则空模型名 400。
              ...(isGatewayChat && selectedModel
                ? { model_id: selectedModel }
                : {}),
              // workspace-wire: 每轮透传会话工作区(未设置时不带,网关回落
              // session 行/项目工作区/config 基线)。
              ...(isGatewayChat && workspace ? { workspace } : {}),
            },
            // F-CSI-02: Gateway 流由模块级 store 管理生命周期,不受共享
            // controller 影响(切会话/切菜单不中断后台流;显式停止走 store abort)。
            undefined,
          )
        : await send(
            api.completionUrl,
            {
              chat_id: chatId,
              session_id: sessionId,
              messages: [
                ...(Array.isArray(messages) && messages?.length > 0
                  ? messages
                  : (derivedMessages ?? [])),
                message,
              ],
              pass_all_history_messages: true,
              reasoning: enableThinking,
              internet: enableInternet,
            },
            controller,
          );

      // P0 评审 §3.2：gateway 路径 BFF 流式成功时 res.data 是流响应的克隆 JSON（可能解析失败/空对象），
      // code 字段 undefined 不应触发 removeLatestMessage；仅当 code 显式为非 0 时才算错误。
      if (
        res &&
        (res?.response.status !== 200 ||
          (res?.data?.code !== undefined && res?.data?.code !== 0))
      ) {
        // cancel loading
        setValue(message.content);
        removeLatestMessage();
        if (sessionId) clearInflight(sessionId);
      }
    },
    [
      derivedMessages,
      conversationId,
      chatId,
      removeLatestMessage,
      setValue,
      ragSse.send,
      gatewaySse.send,
      isGatewayChat,
      selectedModel,
      workspace,
      controller,
    ],
  );

  const { regenerateMessage } = useRegenerateMessage({
    removeMessagesAfterCurrentMessage,
    sendMessage,
    messages: derivedMessages,
  });

  const { createConversationBeforeSendMessage } =
    useCreateConversationBeforeSendMessage();

  const handlePressEnter = useCallback(
    async ({
      enableThinking,
      enableInternet,
    }: NextMessageInputOnPressEnterParameter) => {
      if (trim(value) === '') return;

      const data = await createConversationBeforeSendMessage(value);

      if (data === undefined) {
        return;
      }

      const { targetConversationId, currentMessages } = data;

      const id = uuid();

      addNewestQuestion({
        content: value,
        files: files as any,
        id,
        role: MessageType.User,
        conversationId: targetConversationId,
      });

      if (done) {
        setValue('');
        sendMessage({
          currentConversationId: targetConversationId,
          messages: currentMessages,
          message: {
            id,
            content: value.trim(),
            role: MessageType.User,
            files: files as any,
            conversationId: targetConversationId,
          },
          enableInternet,
          enableThinking,
        });
      }

      clearFiles();

      // Auto scroll to bottom when sending new message
      if (messageContainerRef.current) {
        const el = messageContainerRef.current;

        requestAnimationFrame(() => {
          el.scrollTo({
            top: el.scrollHeight,
          });
        });
      }
    },
    [
      value,
      createConversationBeforeSendMessage,
      addNewestQuestion,
      files,
      done,
      clearFiles,
      setValue,
      sendMessage,
      messageContainerRef,
    ],
  );

  useEffect(() => {
    // RAG 兼容路径(answer 驱动 replace 最后一条);Gateway 改用下面的
    // 模块级 store 快照 + applyGatewayLiveState 统一合并(F-CSI-02)。
    if (isGatewayChat) return;
    const skipNew = isNew === 'true';
    if (answer.answer && conversationId && !skipNew) {
      addNewestAnswer(answer);
    }
  }, [answer, addNewestAnswer, conversationId, isNew, isGatewayChat]);

  // F-CSI-02: Gateway 路径实时合并 answer/reasoning/toolCalls/usage/审批状态到
  // derivedMessages 尾部。状态源为模块级 store(卸载后仍持续更新,重挂后读回),
  // 合并逻辑由纯函数 applyGatewayLiveState 处理(占位/历史部分消息/新追加)。
  useEffect(() => {
    if (!isGatewayChat) return;
    const sid = chatId || conversationId;
    if (!sid) return;
    if (!hasGatewayLiveActivity(gatewayLive)) return;
    setDerivedMessages((prev) => applyGatewayLiveState(prev, gatewayLive, sid));
  }, [isGatewayChat, chatId, conversationId, gatewayLive, setDerivedMessages]);

  // F-CSI-02: 页面挂载/刷新后恢复活跃 run(runId → status → 重连 events SSE)。
  // 若已在流式(菜单切换返回,模块 store 仍 streaming)则由 store 直接续上,
  // recoverGatewayRun 内部会立即返回 true。
  useEffect(() => {
    if (!isGatewayChat || !chatId) return;
    let cancelled = false;
    void recoverGatewayRun(chatId, undefined, {
      // P1 评审修复:恢复探测到终态(completed/failed/cancelled/404)时
      // store 不经历 streaming,不会触发 done 过渡;显式重拉历史。
      onTerminal: () => {
        if (!cancelled) onStreamFinishedRef.current?.();
      },
    }).then((resumed) => {
      if (cancelled || !resumed) return;
      // 恢复中的流在 done 从 false→true 时由下方过渡 effect 统一刷新历史
    });
    return () => {
      cancelled = true;
    };
  }, [isGatewayChat, chatId]);

  // P2：流式进行中节流保存 INFLIGHT 状态（2s 节流，token 增量场景）
  // 作为模块级 store 失忆(整页刷新后 store 为空且 run 已结束/不可恢复)时的兜底。
  useEffect(() => {
    const sid = chatId || conversationId;
    if (!isGatewayChat || !sid) return;
    if (!gatewaySse.isStreaming) return;
    if (!derivedMessages || derivedMessages.length === 0) return;
    saveInflight(
      {
        sessionId: sid,
        messages: derivedMessages,
        toolCalls: gatewaySse.toolCalls,
        reasoning: gatewaySse.reasoning,
        uploadedFiles: [],
        updatedAt: Date.now(),
      },
      true, // throttle=true
    );
  }, [
    isGatewayChat,
    chatId,
    conversationId,
    gatewaySse.isStreaming,
    gatewaySse.toolCalls,
    gatewaySse.reasoning,
    derivedMessages,
  ]);

  // P2：流完成时立即清除 INFLIGHT 状态（server 已持久化，避免重复显示）
  // 同时兼容 RAG 路径（done 转为 true 时清除）
  // 并触发 chat list / chat 详情缓存刷新,让 Gateway 自动生成的 session title
  // 同步到左侧 Sessions 列表和顶部标题(useFetchSessionList 依赖 useFetchChat 缓存)。
  // F-CSI-02: 额外回调 onStreamFinished,由父级重新拉取会话历史(归一化后替换
  // 本地流式 overlay,实时态与历史态一致)。
  const prevDoneRef = useRef(done);
  useEffect(() => {
    const prevDone = prevDoneRef.current;
    prevDoneRef.current = done;
    // done 从 false → true 表示流完成
    if (prevDone === false && done === true) {
      const sid = chatId || conversationId;
      if (sid) clearInflight(sid);
      if (isGatewayChat && chatId) {
        queryClient.invalidateQueries({
          queryKey: [ChatApiAction.FetchChatList],
        });
        queryClient.invalidateQueries({
          queryKey: [ChatApiAction.FetchChat, chatId],
        });
        onStreamFinishedRef.current?.();
      }
    }
  }, [done, conversationId, chatId, isGatewayChat, queryClient]);

  // P2：会话切换时加载 INFLIGHT 状态并合并到 derivedMessages
  // 合并时序参考方案 §4.1.3：server-side messages 加载完成后，append inflight tail
  // Q1 修复 + F-CSI-02:加入 derivedMessages 作为依赖,配合 mergedRef 避免重复合并;
  // Gateway 会话不再因 isNew=true 跳过恢复。
  const inflightMergedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    // 切换会话时清空 mergedRef 中本会话的标记，允许新会话的 inflight 合并
    inflightMergedRef.current.delete(conversationId);
  }, [conversationId]);
  useEffect(() => {
    if (!conversationId) return;
    if (isNew === 'true' && !isGatewayChat) return; // 仅旧 RAG 新会话无 inflight
    if (inflightMergedRef.current.has(conversationId)) return;
    const inflight = loadInflight(conversationId);
    if (!inflight || inflight.messages.length === 0) {
      inflightMergedRef.current.add(conversationId);
      return;
    }
    if (!derivedMessages || derivedMessages.length === 0) {
      // 历史尚未到达/为空:先用 inflight 快照上屏,待历史到达后覆盖合并
      inflightMergedRef.current.add(conversationId);
      setDerivedMessages(inflight.messages);
      return;
    }
    inflightMergedRef.current.add(conversationId);
    setDerivedMessages((prev) => {
      if (!prev || prev.length === 0) return prev;
      return mergeInflightTailMessages(prev, inflight.messages);
    });
  }, [
    conversationId,
    isNew,
    isGatewayChat,
    derivedMessages,
    setDerivedMessages,
  ]);

  // P3: 提前计算 isStreaming / contextPromptTokens 等，供 Slash 命令上下文使用
  const isStreaming = isGatewayChat ? gatewaySse.isStreaming : !done;
  const contextPromptTokens = isGatewayChat
    ? (gatewaySse.usage?.promptTokens ?? 0)
    : 0;
  const contextCompletionTokens = isGatewayChat
    ? gatewaySse.usage?.completionTokens
    : undefined;
  const contextLength = isGatewayChat
    ? gatewaySse.usage?.contextLength
    : undefined;

  // P3: Slash 命令面板可见性（Q2: 复用公共函数 isSlashCommandVisible）
  const slashCommandVisible = useMemo(
    () => isSlashCommandVisible(value),
    [value],
  );

  // P3: 命令执行后清空 textarea value
  const handleSlashCommandExecuted = useCallback(() => {
    setValue('');
  }, [setValue]);

  // S3 修复：Esc 关闭面板时不清空 value，仅设置独立的面板关闭状态
  // 用户可能输入了 "/retry 请重新生成" 后想取消面板但保留文本，不应丢失输入
  const [slashPaletteForceHidden, setSlashPaletteForceHidden] = useState(false);
  // 当 value 变化时重置 forceHidden，允许面板重新显示
  useEffect(() => {
    setSlashPaletteForceHidden(false);
  }, [value]);
  const handleSlashCommandClose = useCallback(() => {
    setSlashPaletteForceHidden(true);
  }, []);
  // 实际可见性 = slashCommandVisible && !forceHidden
  const slashPaletteVisible = slashCommandVisible && !slashPaletteForceHidden;

  // Q6 + Batch 1-B: /undo 实现 - 删除最后一条 user 消息及其后所有消息
  // 设计决策（PU1 评审）：
  // - 乐观删除：先 setDerivedMessages 本地删除，再异步调用 useDeleteMessage 同步 server
  // - 部分失败处理：循环调用单条删除，失败时 toast 提示但不回滚（与 message-item 删除按钮行为一致）
  // - 不新增批量删除 API（YAGNI，避免 BFF 改动）
  //
  // L5 修复:改用函数式 setDerivedMessages(prev => ...)，
  // 避免 handleSlashUndo 创建后、执行前有新消息到达（如流式 token）时丢失新消息。
  const { deleteMessage } = useDeleteMessage();
  const handleSlashUndo = useCallback(async () => {
    // 在 setDerivedMessages updater 内计算 toDelete，确保基于最新 state
    let toDelete: IMessage[] = [];
    setDerivedMessages((prev) => {
      if (!prev || prev.length === 0) return prev;
      // 找到最后一条 user 消息
      let lastUserIdx = -1;
      for (let i = prev.length - 1; i >= 0; i--) {
        if (prev[i].role === MessageType.User) {
          lastUserIdx = i;
          break;
        }
      }
      if (lastUserIdx === -1) return prev; // 无 user 消息，不变
      toDelete = prev.slice(lastUserIdx);
      return prev.slice(0, lastUserIdx);
    });

    // setDerivedMessages updater 同步执行，此处已拿到 toDelete
    if (toDelete.length === 0) {
      // 无可删除消息（列表为空或无 user 消息）
      // 重新读取 derivedMessages 用于 toast 提示
      if (!derivedMessages || derivedMessages.length === 0) {
        toast('No message to undo');
      } else {
        toast('No user message to undo');
      }
      return;
    }

    // 异步同步 server（循环调用单条删除）
    let failedCount = 0;
    for (const msg of toDelete) {
      if (!msg.id) continue;
      try {
        await deleteMessage(msg.id);
      } catch {
        failedCount++;
      }
    }
    if (failedCount > 0) {
      toast(
        `Undid locally, ${failedCount} message(s) failed to sync to server`,
      );
    } else {
      toast('Undid last user message');
    }
  }, [derivedMessages, setDerivedMessages, deleteMessage]);

  // P3: /status 实现 - toast 显示会话状态
  const handleSlashStatus = useCallback(() => {
    toast(
      `Session: ${conversationId ?? 'N/A'}\nStreaming: ${String(isStreaming)}`,
    );
  }, [conversationId, isStreaming]);

  // P3: /usage 实现 - toast 显示上一 turn token 用量
  const handleSlashUsage = useCallback(() => {
    const prompt = contextPromptTokens;
    const completion = contextCompletionTokens ?? 0;
    toast(
      `Prompt: ${prompt}\nCompletion: ${completion}\nTotal: ${prompt + completion}`,
    );
  }, [contextPromptTokens, contextCompletionTokens]);

  // Batch 1-C: /model 实现 - 实际切换模型
  // 设计决策（PM1 评审 + 2026-10-16 二轮修订）：
  // - gateway 路径:网关无 user-model 持久化字段(PATCH 仅 title,原 patchChat({llm_id})
  //   恒 400 失效)→ 改为 localStorage 会话级模型(handleSelectedModelChange),
  //   自由文本兼容社区版 provider 模型名(deepseek-flash 等,/v1/models 不暴露);
  //   空参数 = 恢复网关默认。发送时经 body.model_id 透传。
  // - RAG 路径:维持 patchChat 持久化 llm_id 到 server(格式 name@instance@provider)。
  const { patchChat } = usePatchChat();
  const { data: allAddedModels } = useFetchAllAddedModels();
  const handleSlashSwitchModel = useCallback(
    async (modelName: string) => {
      const trimmed = modelName.trim();
      if (isGatewayChat) {
        handleSelectedModelChange(trimmed);
        toast(
          trimmed
            ? `Model switched (applies to next message): ${trimmed}`
            : 'Model reset to gateway default',
        );
        return;
      }
      if (!chatId) {
        toast('Chat ID not available');
        return;
      }
      // 从 allAddedModels 中查找匹配的模型(Q3:与 gateway 分支统一 trim)
      const target = allAddedModels.find((m) => m.name === trimmed);
      if (!target) {
        toast(`Model not found: ${trimmed}`);
        return;
      }
      // 构造完整 llm_id 格式
      const llmId = `${target.name}@${target.instance_name}@${target.provider_name}`;
      try {
        await patchChat({
          chatId,
          params: { llm_id: llmId },
        });
        toast(`Switched to model: ${modelName}`);
      } catch {
        toast(`Failed to switch model: ${modelName}`);
      }
    },
    [
      isGatewayChat,
      handleSelectedModelChange,
      chatId,
      allAddedModels,
      patchChat,
    ],
  );

  // P3: ICommandContext 实例化
  const slashCommandContext: ICommandContext = useMemo(
    () => ({
      retry: () => {
        // 复用 regenerateMessage：取最后一条 assistant 消息
        const lastAssistant = [...(derivedMessages ?? [])]
          .reverse()
          .find((m) => m.role === MessageType.Assistant);
        if (lastAssistant) {
          regenerateMessage(lastAssistant);
        } else {
          toast('No assistant message to retry');
        }
      },
      undo: handleSlashUndo,
      status: handleSlashStatus,
      usage: handleSlashUsage,
      switchModel: handleSlashSwitchModel,
    }),
    [
      derivedMessages,
      regenerateMessage,
      handleSlashUndo,
      handleSlashStatus,
      handleSlashUsage,
      handleSlashSwitchModel,
    ],
  );

  // workspace-wire: 保存工作区(PATCH 网关会话)+ 可选设为新会话默认。
  // 返回 true=网关接受(芯片关闭 Popover);false/抛错=网关拒绝(芯片展示失败)。
  const handleWorkspaceSave = useCallback(
    async (path: string, setAsDefault: boolean): Promise<boolean> => {
      if (!chatId || !isGatewayChat) return false;
      try {
        const { data } = await gatewayChatService.patchGatewayChat(
          {
            url: api.patchAgentSession(GATEWAY_CHAT_AGENT_ID, chatId),
            data: { workspace: path },
          },
          true,
        );
        // BFF PATCH 返回 Session 域对象(非 {code} 信封);失败由 axios 抛错走 catch
        if (!data?.id) {
          return false;
        }
        if (setAsDefault) {
          try {
            localStorage.setItem('chat_workspace_default', path);
          } catch {
            // localStorage 不可用(隐私模式):仅当前会话生效
          }
        }
        setWorkspace(path);
        queryClient.invalidateQueries({
          queryKey: [ChatApiAction.FetchChat, chatId],
        });
        return true;
      } catch {
        return false;
      }
    },
    [chatId, isGatewayChat, queryClient],
  );

  return {
    handlePressEnter,
    handleInputChange,
    value,
    setValue,
    regenerateMessage,
    sendLoading: !done,
    scrollRef,
    messageContainerRef,
    derivedMessages,
    removeMessageById,
    handleUploadFile,
    isUploading,
    removeFile,
    setDerivedMessages,
    // workspace-wire: 当前会话工作区 + 保存回调(仅 gateway 路径)
    workspace,
    onWorkspaceSave: isGatewayChat ? handleWorkspaceSave : undefined,
    // P1：暴露 gateway 路径的实时流式状态（供 message-item 渲染 ToolCallCard / ReasoningPanel）
    isStreaming,
    liveReasoning: isGatewayChat ? gatewaySse.liveReasoning : '',
    // P2：Context ring 数据（上一 turn 的 token 用量，仅 gateway 路径暴露）
    // Q4: contextLength 从 usage.contextLength 读取（BFF 后续扩展透传，当前 undefined 走默认 128000）
    contextPromptTokens,
    contextCompletionTokens,
    contextLength,
    // P3: Slash 命令面板
    // 注：暴露 slashPaletteVisible（含 forceHidden 逻辑），外层直接使用
    slashCommandVisible: slashPaletteVisible,
    slashCommandContext,
    onSlashCommandExecuted: handleSlashCommandExecuted,
    onSlashCommandClose: handleSlashCommandClose,
    // P0-3: gateway 会话级模型选择(芯片 UI 与 /model 共用;空串=网关默认)
    selectedModel,
    onSelectedModelChange: handleSelectedModelChange,
    isGatewayChat,
    // Route B: 双路径终态错误,供 StreamStatus 区分 done/failed。
    streamError: isGatewayChat ? gatewaySse.error : ragSse.error,
    // v1.3.0: 工具审批提交方法(仅 gateway 路径有效,RAG 路径为 noop)
    // ApprovalCard 按钮组 onClick 调用此方法,提交后 BFF 转发到 intellect-team
    submitApproval: isGatewayChat
      ? gatewaySse.submitApproval
      : // RAG 路径不支持审批,返回 noop(永不 resolve,因 RAG 不产出 approval_request)
        async () => false,
    // clarify: 澄清回答提交方法(仅 gateway 路径有效,RAG 路径为 noop)
    // ClarifyCard 输入框/choice 按钮 onClick 调用此方法
    submitClarify: isGatewayChat ? gatewaySse.submitClarify : async () => false,
  };
};
