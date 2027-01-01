import { NextMessageInput } from '@/components/message-input/next';
import MessageItem from '@/components/message-item';
import { StreamStatus } from '@/components/message-item/stream-status';
import PdfSheet from '@/components/pdf-drawer';
import { useClickDrawer } from '@/components/pdf-drawer/hooks';
import { SelectedTextReply } from '@/components/selected-text-reply';
import { Authorization } from '@/constants/authorization';
import { MessageType } from '@/constants/chat';
import { useFetchChat, useGetChatSearchParams } from '@/hooks/use-chat-request';
import {
  clearInflight,
  loadInflight,
  mergeInflightTailMessages,
} from '@/hooks/use-inflight-state';
import { useFetchUserInfo } from '@/hooks/use-user-setting-request';
import { IClientConversation, IMessage } from '@/interfaces/database/chat';
import api from '@/utils/api';
import { getAuthorization } from '@/utils/authorization-util';
import { buildMessageUuidWithRole } from '@/utils/chat';
import { getMessageCreatedAt } from '@/utils/message-time';
import { useQuery } from '@tanstack/react-query';
import { useDebounceEffect } from 'ahooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import {
  applyGatewayLiveState,
  reconcileGatewayStreamWithHistory,
} from '../../chat-stream/message-merge';
import { getGatewayStreamState } from '../../chat-stream/store';
import {
  useGetSendButtonDisabled,
  useSendButtonDisabled,
} from '../../hooks/use-button-disabled';
import { useCreateConversationBeforeUploadDocument } from '../../hooks/use-create-conversation';
import { useSendMessage } from '../../hooks/use-send-chat-message';
import { buildMessageItemReference } from '../../utils';
import { useShowInternet } from '../use-show-internet';
import styles from './single-chat-box.module.less';

interface IProps {
  controller: AbortController;
  stopOutputMessage(): void;
  conversation: IClientConversation;
  /** 工作区是否打开;打开时才把实时消息回传给父级,避免逐 token 触发父渲染 */
  workspaceOpen?: boolean;
  onMessagesChange?: (messages: IMessage[]) => void;
  /** F-CSI-02: 流式结束(含恢复结束)后回调父级重新拉取服务端权威历史 */
  onRefreshConversation?: () => void;
}

/** Chat 相关 query key 工厂(遵循项目 Query Key Factory 约定) */
const ChatKeys = {
  gatewayModels: () => ['gatewayModels'] as const,
} as const;

export function SingleChatBox({
  controller,
  stopOutputMessage,
  conversation,
  workspaceOpen = false,
  onMessagesChange,
  onRefreshConversation,
}: IProps) {
  const { t } = useTranslation();
  const { id: chatId } = useParams();
  // P3: 选中文本回复按钮的根节点 ref
  const chatRootRef = useRef<HTMLElement>(null);
  const {
    value,
    setValue,
    scrollRef,
    messageContainerRef,
    sendLoading,
    derivedMessages,
    isUploading,
    handleInputChange,
    handlePressEnter,
    regenerateMessage,
    removeMessageById,
    handleUploadFile,
    removeFile,
    setDerivedMessages,
    isStreaming,
    liveReasoning,
    contextPromptTokens,
    contextCompletionTokens,
    contextLength,
    // P3: Slash 命令面板
    slashCommandVisible,
    slashCommandContext,
    onSlashCommandExecuted,
    onSlashCommandClose,
    // v1.3.0: 工具审批提交方法(仅 gateway 路径有效,RAG 路径为 noop)
    submitApproval,
    // clarify: 澄清回答提交方法(仅 gateway 路径有效,RAG 路径为 noop)
    submitClarify,
    // P0-3: gateway 会话级模型选择
    selectedModel,
    onSelectedModelChange,
    // workspace-wire: 会话工作区(芯片展示/保存;仅 gateway 路径)
    workspace,
    onWorkspaceSave,
    isGatewayChat,
    // Route B: 流式终态(当前仅 gateway 路径暴露 error)
    streamError,
  } = useSendMessage(controller, {
    onStreamFinished: onRefreshConversation,
  });
  const { data: userInfo } = useFetchUserInfo();
  const { data: currentDialog } = useFetchChat();
  const { createConversationBeforeUploadDocument } =
    useCreateConversationBeforeUploadDocument();
  const { conversationId } = useGetChatSearchParams();
  const disabled = useGetSendButtonDisabled();
  const sendDisabled = useSendButtonDisabled(value);
  const { visible, hideModal, documentId, selectedChunk, clickDocumentButton } =
    useClickDrawer();

  const showInternet = useShowInternet();

  // Route B: 流式状态行展示当前 turn 的工具数量。
  // 流式中最后一条消息就是当前 assistant 占位消息;O(1) 取末条,避免逐 token 扫全量消息。
  const lastMessage = derivedMessages[derivedMessages.length - 1];
  const streamToolCount =
    lastMessage?.role === MessageType.Assistant
      ? (lastMessage.toolCalls?.length ?? 0)
      : 0;

  // Route B: 手动停止标记;新一轮开始(sendLoading=true)时重置。
  const [stopped, setStopped] = useState(false);
  useEffect(() => {
    if (sendLoading) setStopped(false);
  }, [sendLoading]);
  const streamTerminalState = streamError
    ? 'failed'
    : stopped
      ? 'stopped'
      : 'done';

  // 工作区打开时把实时消息回传父级:
  // - 打开瞬间同步一次(用 ref 取最新值,不订阅逐 token 变化)
  // - 流式期间 500ms 合并一次,避免每个 token 都触发 Chat 页整树重渲染
  const derivedMessagesRef = useRef(derivedMessages);
  derivedMessagesRef.current = derivedMessages;
  useEffect(() => {
    if (!workspaceOpen) return;
    onMessagesChange?.(derivedMessagesRef.current);
  }, [workspaceOpen, onMessagesChange]);

  useDebounceEffect(
    () => {
      if (!workspaceOpen) return;
      onMessagesChange?.(derivedMessages);
    },
    [derivedMessages, workspaceOpen, onMessagesChange],
    { wait: 500 },
  );

  // P0-3: gateway 路径拉取可选模型列表(BFF GET /api/bff/agents → 网关 /v1/models)。
  // 社区版网关可能仅返回占位名(如 intellect-agent),芯片仍提供"网关默认"兜底,
  // 精确 provider 模型名可用 /model <name> 自由文本设置。
  const { data: gatewayModels } = useQuery({
    queryKey: ChatKeys.gatewayModels(),
    queryFn: async () => {
      const resp = await fetch(api.gatewayModels, {
        headers: { [Authorization]: getAuthorization() },
      });
      if (!resp.ok) return [] as string[];
      const list = (await resp.json()) as Array<{ id?: string; name?: string }>;
      return Array.isArray(list)
        ? list.map((m) => m.name || m.id || '').filter(Boolean)
        : [];
    },
    enabled: isGatewayChat,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  // 停止生成:先请求 BFF 网关侧取消 run(fire-and-forget,失败不影响本地断流),
  // 再沿用原有 AbortController 断开 SSE。BFF 无活跃 run 记录时幂等返回 204。
  const handleStopOutput = useCallback(() => {
    setStopped(true);
    // F-CSI-02:刷新/直链时 URL 可能没有 ?conversationId=,路由 :id 即 session id
    const sessionId = chatId || conversationId;
    if (sessionId) {
      void fetch(api.agentSessionStop('chat', sessionId), {
        method: 'POST',
        headers: { [Authorization]: getAuthorization() },
      }).catch(() => {});
    }
    stopOutputMessage();
  }, [chatId, conversationId, stopOutputMessage]);

  useEffect(() => {
    const messages = conversation?.messages;
    if (!Array.isArray(messages)) return;
    const sessionId = chatId || conversationId;
    // F-CSI-02:历史到达时若模块 store 仍有流式/待同步状态:
    // - 历史已含最终正文(completed 且文本一致)→ 清理瞬时态,直接用历史;
    // - 否则(流式中/恢复中/历史滞后)→ 把 store 快照叠加到历史尾部,
    //   刷新/重挂后依然能看到正在生成的内容,不出现「只有提问」。
    // 注意:reconcile/清理 store 必须在 setDerivedMessages updater 之外执行
    // (updater 内触发外部 store 订阅会造成渲染期跨组件更新)。
    const withCreatedAt = messages.map((m) => ({
      ...m,
      createdAt: m.createdAt ?? getMessageCreatedAt(m),
    }));
    // QA-CSI-05: 先用「纯服务端历史」对账模块 store(历史已含最终正文 →
    // 清理陈旧 inflight,直接用历史,避免 full-turn inflight 合并出重复);
    // 历史滞后于本地流式输出时,再把 INFLIGHT 尾部合并进历史基线,
    // 避免历史快照覆盖掉本地已收到的回答。
    const reconciled = sessionId
      ? reconcileGatewayStreamWithHistory(sessionId, withCreatedAt)
      : false;
    if (reconciled && sessionId) clearInflight(sessionId);
    const inflight = sessionId && !reconciled ? loadInflight(sessionId) : null;
    const historyWithTail =
      inflight && inflight.messages.length > 0
        ? mergeInflightTailMessages(withCreatedAt, inflight.messages)
        : withCreatedAt;
    const liveState =
      sessionId && !reconciled ? getGatewayStreamState(sessionId) : null;
    setDerivedMessages((prevMessages) => {
      // Preserve uploaded file objects from local state that the server doesn't
      // persist (e.g. File instances). Build a map of message id → files from
      // the current local state so they survive when server data is applied.
      const filesMap = new Map(
        prevMessages.filter((m) => m.files?.length).map((m) => [m.id, m.files]),
      );
      const base =
        filesMap.size === 0
          ? historyWithTail
          : historyWithTail.map((m) => ({
              ...m,
              files: filesMap.get(m.id) ?? m.files,
            }));
      if (!liveState || !sessionId) return base;
      return applyGatewayLiveState(base, liveState, sessionId);
    });
  }, [conversation?.messages, chatId, conversationId, setDerivedMessages]);

  useEffect(() => {
    // Clear the message list after deleting the conversation.
    if (conversationId === '') {
      setDerivedMessages([]);
    }
  }, [conversationId, setDerivedMessages]);

  return (
    <section ref={chatRootRef} className="flex flex-col h-full gap-4">
      {/* P3: 选中文本回复浮动按钮（仅单 chat box 模式渲染）。
          必须留在 container-type 包装层之外:container-type 会建立 fixed 定位
          包含块,放在里面会让选区浮动按钮坐标错位。 */}
      <SelectedTextReply
        chatRootRef={chatRootRef}
        onQuote={(quote) => {
          // 追加引用文本到 textarea value
          setValue((prev) => (prev ? `${prev}\n${quote}` : quote));
        }}
      />
      <div className={`flex flex-1 min-h-0 flex-col gap-4 ${styles.chatBox}`}>
        <div
          ref={messageContainerRef}
          className="p-5 flex-1 overflow-auto min-h-0 scrollbar-auto"
        >
          {/* F-CSI-04: 宽屏(≥1024px 聊天区)内容列占 80% 居中;窄屏突破 80%
            但保留容器 p-5 的左右安全留白;输入框共用同一列宽 */}
          <div className={styles.contentColumn}>
            {derivedMessages?.length === 0 && !isStreaming && (
              <div
                className="flex items-center justify-center py-16 text-sm text-muted-foreground"
                data-testid="chat-empty-state"
              >
                {t('chat.noMessages')}
              </div>
            )}
            {derivedMessages?.map((message, i) => (
              <MessageItem
                loading={
                  message.role === MessageType.Assistant &&
                  sendLoading &&
                  derivedMessages.length - 1 === i
                }
                // F-CSI-04:聊天主页面去掉左右头像(用户品牌 logo / 助手图标);
                // 分享页/widget 保持默认值不变。
                visibleAvatar={false}
                key={buildMessageUuidWithRole(message)}
                item={message}
                nickname={userInfo.nickname}
                avatar={userInfo.avatar}
                avatarDialog={currentDialog.icon}
                reference={buildMessageItemReference(
                  {
                    messages: derivedMessages,
                    reference: conversation.reference,
                  },
                  message,
                )}
                clickDocumentButton={clickDocumentButton}
                index={i}
                removeMessageById={removeMessageById}
                regenerateMessage={regenerateMessage}
                sendLoading={sendLoading}
                // 连续同类消息的非首条:隐藏头像 + 缩小间距
                isContinuation={
                  i > 0 && derivedMessages[i - 1].role === message.role
                }
                // P1：仅最后一条 assistant 消息传递流式状态
                isStreaming={
                  message.role === MessageType.Assistant &&
                  isStreaming &&
                  derivedMessages.length - 1 === i
                }
                liveReasoning={
                  message.role === MessageType.Assistant &&
                  isStreaming &&
                  derivedMessages.length - 1 === i
                    ? liveReasoning
                    : undefined
                }
                // v1.3.0: 透传审批提交方法(ApprovalCard 按钮组 onClick 调用)
                // 仅 gateway 路径有效;RAG 路径为 noop(item.pendingApproval 永远 undefined,不会渲染)
                onSubmitApproval={submitApproval}
                // clarify: 透传澄清回答提交方法(ClarifyCard 输入框/choice 按钮 onClick 调用)
                // 仅 gateway 路径有效;RAG 路径为 noop(item.pendingClarify 永远 undefined,不会渲染)
                onSubmitClarify={submitClarify}
              />
            ))}
            <StreamStatus
              isStreaming={sendLoading}
              terminalState={streamTerminalState}
              toolCount={streamToolCount}
            />
          </div>
          <div ref={scrollRef} />
        </div>

        <div className="p-5 pt-0 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className={styles.contentColumn}>
            <NextMessageInput
              disabled={disabled}
              sendDisabled={sendDisabled}
              sendLoading={sendLoading}
              value={value}
              resize="vertical"
              onInputChange={handleInputChange}
              onPressEnter={handlePressEnter}
              conversationId={conversationId}
              createConversationBeforeUploadDocument={
                createConversationBeforeUploadDocument
              }
              stopOutputMessage={handleStopOutput}
              onUpload={handleUploadFile}
              isUploading={isUploading}
              removeFile={removeFile}
              showReasoning
              showInternet={showInternet}
              contextPromptTokens={contextPromptTokens}
              contextCompletionTokens={contextCompletionTokens}
              contextLength={contextLength}
              slashCommandVisible={slashCommandVisible}
              slashCommandContext={slashCommandContext}
              onSlashCommandExecuted={onSlashCommandExecuted}
              onSlashCommandClose={onSlashCommandClose}
              {...(isGatewayChat && onSelectedModelChange
                ? {
                    modelValue: selectedModel,
                    modelOptions: gatewayModels,
                    onModelChange: onSelectedModelChange,
                  }
                : {})}
              {...(isGatewayChat && onWorkspaceSave
                ? {
                    workspaceValue: workspace,
                    onWorkspaceSave,
                  }
                : {})}
            />
          </div>
          {visible && (
            <PdfSheet
              visible={visible}
              hideModal={hideModal}
              documentId={documentId}
              chunk={selectedChunk}
            ></PdfSheet>
          )}
        </div>
      </div>
    </section>
  );
}
