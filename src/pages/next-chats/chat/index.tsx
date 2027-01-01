import { useIsMobile } from '@/components/hooks/use-mobile';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useNavigatePage } from '@/hooks/logic-hooks/navigate-hooks';
import {
  useFetchChat,
  useFetchSessionManually,
  useGetChatSearchParams,
} from '@/hooks/use-chat-request';
import { IClientConversation, IMessage } from '@/interfaces/database/chat';
import { RootLayoutContainer } from '@/layouts/root-layout';
import { cn } from '@/lib/utils';
import { isEmpty } from 'lodash';
import {
  LucideArrowBigLeft,
  LucideArrowUpRight,
  LucideFolderOpen,
  LucidePanelLeftOpen,
  LucideSettings,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { useHandleClickConversationCard } from '../hooks/use-click-card';
import { ChatSettings } from './app-settings/chat-settings';
import { MultipleChatBox } from './chat-box/next-multiple-chat-box';
import { SingleChatBox } from './chat-box/single-chat-box';
import { Sessions } from './sessions';
import { useAddChatBox } from './use-add-box';
import { useSwitchDebugMode } from './use-switch-debug-mode';
import { WorkspacePanel } from './workspace/workspace-panel';

// BFF 对「会话不存在/无权访问」统一返回 HTTP 404({code:404})。
// 404 重试无意义,应给明确文案并引导回列表;其余错误(网络/后端故障)保留重试。
const isSessionNotFoundError = (err: unknown): boolean => {
  return (
    (err as { response?: { status?: number } } | null)?.response?.status === 404
  );
};

export default function Chat() {
  const { t } = useTranslation();
  const [currentConversation, setCurrentConversation] =
    useState<IClientConversation>({} as IClientConversation);

  const { fetchSessionManually } = useFetchSessionManually();
  const { navigateToChatList } = useNavigatePage();
  // 会话加载失败类别:null=加载中/成功;'notFound'=HTTP 404(会话不存在);
  // 'generic'=其余错误(网络/后端故障)。404 与 generic 的文案和操作引导不同。
  const [loadError, setLoadError] = useState<'generic' | 'notFound' | null>(
    null,
  );

  const { handleConversationCardClick, controller, stopOutputMessage } =
    useHandleClickConversationCard();

  const { isDebugMode, switchDebugMode } = useSwitchDebugMode();
  const { removeChatBox, addChatBox, chatBoxIds, hasSingleChatBox } =
    useAddChatBox(isDebugMode);
  // 右侧槽位:设置/工作区共用,同时只能打开一个
  const [rightPanel, setRightPanel] = useState<
    'none' | 'settings' | 'workspace'
  >('none');
  const settingsOpen = rightPanel === 'settings';
  const workspaceOpen = rightPanel === 'workspace';

  // 会话栏:桌面默认展开、可收起;窄屏(768px 以下)默认收起,由卡片标题栏的「会话」按钮打开
  const isMobile = useIsMobile();
  const [sessionsVisible, setSessionsVisible] = useState(!isMobile);
  // 窄屏抽屉关闭后焦点回到这里
  const sessionsToggleRef = useRef<HTMLButtonElement>(null);
  // 从宽屏调到窄屏时收起,否则抽屉会在切到窄屏的那一刻盖住聊天区
  useEffect(() => {
    if (isMobile) setSessionsVisible(false);
  }, [isMobile]);
  const toggleRightPanel = useCallback((panel: 'settings' | 'workspace') => {
    setRightPanel((previous) => (previous === panel ? 'none' : panel));
  }, []);

  // 工作区优先使用聊天页实时消息(仅在打开时由 SingleChatBox 回传)
  const [workspaceMessages, setWorkspaceMessages] = useState<IMessage[]>([]);

  const { conversationId, isNew } = useGetChatSearchParams();
  const { id: chatId } = useParams();

  // 切换会话时清空工作区消息,避免展示上一个会话的文件/引用
  useEffect(() => {
    setWorkspaceMessages([]);
  }, [conversationId]);

  // 顶部标题直接使用 useFetchChat 的 name（与 sessions.tsx 共享缓存）。
  // 不从 useFetchSessionList 间接读取，因为 useFetchSessionList 的 queryFn
  // 从 useFetchChat 缓存读取 title，但页面首次加载时缓存可能还没准备好，
  // 导致返回空 name。useFetchChat 自身完成请求后 React Query 会自动触发重渲染。
  const { data: chatData } = useFetchChat();

  const currentConversationName = useMemo(() => {
    return chatData?.name || t('chat.newConversation');
  }, [chatData, t]);

  // QA-CSI-01: 历史加载请求序号。快速切换会话(A→B)或旧回调(流结束刷新)
  // 晚到时,仅最新请求的响应允许写入状态,避免旧会话内容覆盖当前会话。
  const conversationRequestRef = useRef(0);
  const fetchConversation: typeof handleConversationCardClick = useCallback(
    async (conversationId) => {
      // Gateway chat: route :id 即 session id,URL 残留 isNew=true 是旧 RAG 语义,
      // 对 Gateway 无效;刷新时 query conversationId 可能缺失,直接用 chatId 加载。
      const effectiveConversationId = conversationId || chatId;
      if (!effectiveConversationId) return;
      const requestId = ++conversationRequestRef.current;
      setLoadError(null);
      try {
        const conversation = await fetchSessionManually(
          effectiveConversationId,
        );
        if (requestId !== conversationRequestRef.current) return;
        if (!isEmpty(conversation)) {
          setCurrentConversation(conversation);
        }
      } catch (err) {
        if (requestId !== conversationRequestRef.current) return;
        console.debug('[chat] fetchSessionManually failed:', err);
        setLoadError(isSessionNotFoundError(err) ? 'notFound' : 'generic');
      }
    },
    [fetchSessionManually, chatId],
  );

  const handleSessionClick: typeof handleConversationCardClick = useCallback(
    (conversationId, isNew) => {
      handleConversationCardClick(conversationId, isNew);
      fetchConversation(conversationId, isNew);
    },
    [fetchConversation, handleConversationCardClick],
  );

  // F-CSI-01/03:按 chatId 重新加载会话(替换 useMount):
  // - 从列表/新会话按钮导航到另一 /chat/:id 时组件复用,必须重置并拉新会话;
  // - 旧实现 useMount 只跑一次,切换 id 后残留上一个会话的消息。
  useEffect(() => {
    if (!chatId) return;
    setCurrentConversation({} as IClientConversation);
    setLoadError(null);
    void fetchConversation(chatId, false);
    return () => {
      // 卸载/切换会话时使在途请求失效
      conversationRequestRef.current += 1;
    };
  }, [chatId, fetchConversation]);

  // F-CSI-02:流式结束(含恢复结束)后由子组件回调,重拉服务端权威历史
  // (归一化后替换流式 overlay)。
  const refreshConversation = useCallback(() => {
    if (!chatId) return;
    void fetchConversation(chatId, false);
  }, [chatId, fetchConversation]);

  if (isDebugMode) {
    return (
      <section
        className="pt-5 pb-14 h-[100vh] flex flex-col"
        data-testid="chat-detail-multimodel-root"
      >
        <header className="px-10 pb-5 max-md:px-3">
          <div className="mb-5">
            <Button
              variant="outline"
              onClick={switchDebugMode}
              data-testid="chat-detail-multimodel-back"
            >
              <LucideArrowBigLeft />
              <span>{t('common.back')}</span>
            </Button>
          </div>

          <span className="text-2xl">
            {t('chat.multipleModels')} ({chatBoxIds.length}/3)
          </span>
        </header>

        <MultipleChatBox
          chatBoxIds={chatBoxIds}
          controller={controller}
          removeChatBox={removeChatBox}
          addChatBox={addChatBox}
          stopOutputMessage={stopOutputMessage}
          conversation={currentConversation}
        ></MultipleChatBox>
      </section>
    );
  }

  const chatContent = (
    <section className="h-full flex flex-col" data-testid="chat-detail">
      {/* 卡片四周统一 10px(p-2.5)边距:右(pr) 下(pb);顶部按需求压缩为 2px(pt-0.5),
          使 Sessions 与卡片顶部边缘 Y=76px(导航栏 74 + 2) */}
      <article className="flex flex-1 min-h-0 pt-0.5 pr-2.5 pb-2.5">
        <Sessions
          handleConversationCardClick={handleSessionClick}
          visible={sessionsVisible}
          onVisibleChange={setSessionsVisible}
          returnFocusRef={sessionsToggleRef}
        ></Sessions>

        <Card
          className="flex-1 min-w-0 bg-transparent border-none shadow-none h-full"
          data-testid="chat-detail-card"
        >
          <CardContent className="flex p-0 h-full">
            {/* 聊天区着色:--bg-list 实色微抬升表面,light #f6f6f7 / dark #38383a,
                与页面底色(--bg-base)形成分区;气泡/输入框的 --bg-card 叠加在其上形成二层对比 */}
            {/* 头部垂直内边距 2px(py-0.5):标题字形距卡片上下边框约 10px
                (2px padding + 按钮行居中 4px + 行高半行距 4px) */}
            <Card className="flex flex-col flex-1 bg-bg-list min-w-0">
              <CardHeader
                className={cn('px-5 py-0.5', {
                  'border-b-0.5 border-border-button': hasSingleChatBox,
                })}
              >
                <CardTitle className="flex justify-between items-center text-base gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-1">
                    {/* 窄屏:会话列表是抽屉,入口放在标题栏左侧 */}
                    {isMobile && (
                      <Button
                        ref={sessionsToggleRef}
                        variant="ghost"
                        size="icon"
                        className="-ms-2 size-9 shrink-0"
                        aria-label={t('chat.conversations')}
                        aria-expanded={sessionsVisible}
                        data-testid="chat-detail-sessions-toggle"
                        onClick={() =>
                          setSessionsVisible((previous) => !previous)
                        }
                      >
                        <LucidePanelLeftOpen />
                      </Button>
                    )}
                    <div className="truncate">
                      {loadError
                        ? loadError === 'notFound'
                          ? t('chat.sessionNotFound')
                          : t('chat.loadFailed')
                        : currentConversationName}
                    </div>
                  </div>

                  {/* 按钮组:justify-between 下若直接追加第三个子元素,
                    "多模型"会被挤到行中间而非最右 */}
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant="ghost"
                      onClick={switchDebugMode}
                      aria-label={t('chat.multipleModels')}
                      data-testid="chat-detail-multimodel-toggle"
                    >
                      <LucideArrowUpRight />
                      {/* 窄屏只留图标,把宽度让给标题 */}
                      <span className="max-md:hidden">
                        {t('chat.multipleModels')}
                      </span>
                    </Button>

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={!hasSingleChatBox}
                          onClick={() => toggleRightPanel('settings')}
                          aria-pressed={settingsOpen}
                          aria-label={t('chat.chatSetting')}
                          className={cn(
                            settingsOpen && 'text-accent-primary-text',
                          )}
                          data-testid="chat-settings"
                        >
                          <LucideSettings />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{t('chat.chatSetting')}</TooltipContent>
                    </Tooltip>

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={!hasSingleChatBox}
                          onClick={() => toggleRightPanel('workspace')}
                          aria-pressed={workspaceOpen}
                          aria-label={t('workspace.title')}
                          className={cn(
                            workspaceOpen && 'text-accent-primary-text',
                          )}
                          data-testid="chat-workspace-toggle"
                        >
                          <LucideFolderOpen />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{t('workspace.title')}</TooltipContent>
                    </Tooltip>
                  </div>
                </CardTitle>
              </CardHeader>
              <CardContent className="flex-1 p-0 min-h-0">
                {loadError ? (
                  <div
                    role="alert"
                    className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center"
                  >
                    <p className="text-base font-semibold text-trae-ink">
                      {loadError === 'notFound'
                        ? t('chat.sessionNotFound')
                        : t('chat.loadFailed')}
                    </p>
                    <p className="max-w-md text-sm text-text-secondary">
                      {loadError === 'notFound'
                        ? t('chat.sessionNotFoundDescription')
                        : t('chat.loadFailedDescription')}
                    </p>
                    <div className="flex gap-2 pt-2">
                      {/* 404(会话不存在)重试无意义,只给回列表引导;其余错误保留重试 */}
                      {loadError === 'generic' && (
                        <Button
                          onClick={() =>
                            fetchConversation(conversationId, isNew === 'true')
                          }
                        >
                          {t('chat.retryLoad')}
                        </Button>
                      )}
                      <Button
                        variant={
                          loadError === 'notFound' ? 'default' : 'outline'
                        }
                        onClick={navigateToChatList}
                      >
                        {t('chat.backToChats')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <SingleChatBox
                    key={chatId ?? 'chat'}
                    controller={controller}
                    stopOutputMessage={stopOutputMessage}
                    conversation={currentConversation}
                    workspaceOpen={workspaceOpen}
                    onMessagesChange={setWorkspaceMessages}
                    onRefreshConversation={refreshConversation}
                  />
                )}
              </CardContent>
            </Card>

            <ChatSettings
              visible={settingsOpen}
              switchVisible={() => toggleRightPanel('settings')}
            ></ChatSettings>

            <WorkspacePanel
              visible={workspaceOpen}
              onClose={() => setRightPanel('none')}
              messages={
                workspaceMessages.length > 0
                  ? workspaceMessages
                  : (currentConversation.messages ?? [])
              }
            />
          </CardContent>
        </Card>
      </article>
    </section>
  );

  return <RootLayoutContainer>{chatContent}</RootLayoutContainer>;
}
