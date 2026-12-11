import { ConfirmDeleteDialog } from '@/components/confirm-delete-dialog';
import EmbedDialog from '@/components/embed-dialog';
import { useShowEmbedModal } from '@/components/embed-dialog/use-show-embed-dialog';
import { MoreButton } from '@/components/more-button';
import { IntellectAvatar } from '@/components/intellect-avatar';
import { useIsMobile } from '@/components/hooks/use-mobile';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { SearchInput } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { SharedFrom } from '@/constants/chat';
import {
  useFetchChat,
  useGetChatSearchParams,
  useRemoveSessions,
} from '@/hooks/use-chat-request';
import {
  LucideCopyX,
  LucideListChecks,
  LucidePanelLeftClose,
  LucidePlus,
  LucideSend,
  LucideTrash2,
  LucideUndo2,
} from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { useChatUrlParams } from '../hooks/use-chat-url';
import { useHandleClickConversationCard } from '../hooks/use-click-card';
import { useSelectDerivedConversationList } from '../hooks/use-select-conversation-list';
import { ConversationDropdown } from './conversation-dropdown';

type SessionProps = Pick<
  ReturnType<typeof useHandleClickConversationCard>,
  'handleConversationCardClick'
>;

type SessionPanelProps = SessionProps & {
  onVisibleChange: (visible: boolean) => void;
  /** 窄屏抽屉:选中或新建会话后自动关闭 */
  closeOnSelect?: boolean;
};

type SessionsProps = SessionPanelProps & {
  visible: boolean;
  /** 窄屏抽屉关闭后焦点落到的元素(卡片标题栏的「会话」按钮) */
  returnFocusRef?: React.RefObject<HTMLElement | null>;
};

/**
 * 会话栏。桌面端是左侧栏(可收起,收起后留一个头像按钮恢复);
 * 窄屏(768px 以下)是覆盖式抽屉,默认关闭,入口在聊天卡片标题栏的「会话」按钮。
 */
export function Sessions({
  visible,
  onVisibleChange,
  returnFocusRef,
  ...rest
}: SessionsProps) {
  const { t } = useTranslation();
  const { data } = useFetchChat();
  const isMobile = useIsMobile();

  // 窄屏:覆盖式抽屉。关闭时保持挂载,让 Radix 走完退场并把焦点还给入口按钮
  // (直接卸载的话焦点会掉到 body)
  if (isMobile) {
    return (
      <Sheet open={visible} onOpenChange={onVisibleChange}>
        <SheetContent
          side="left"
          closeIcon={false}
          aria-describedby={undefined}
          data-testid="chat-detail-sessions"
          className="flex w-[min(320px,85vw)] max-w-none flex-col gap-0 rounded-none p-0"
          style={{
            paddingTop: 'env(safe-area-inset-top)',
            paddingLeft: 'env(safe-area-inset-left)',
          }}
          onOpenAutoFocus={(event) => {
            // 缺省聚焦第一个可聚焦元素(带提示的「嵌入」按钮):提示会立刻弹出,
            // 并成为最上层,按 Esc 先被它吃掉。改为聚焦面板自己的关闭按钮。
            event.preventDefault();
            (event.target as HTMLElement | null)
              ?.querySelector<HTMLElement>(
                '[data-testid="chat-detail-sessions-close"]',
              )
              ?.focus();
          }}
          onCloseAutoFocus={(event) => {
            // 抽屉由卡片标题栏的按钮打开(不是 SheetTrigger),关闭时手动回焦
            event.preventDefault();
            returnFocusRef?.current?.focus();
          }}
        >
          <SheetTitle className="sr-only">
            {t('chat.conversations')}
          </SheetTitle>
          <SessionPanel
            {...rest}
            onVisibleChange={onVisibleChange}
            closeOnSelect
          />
        </SheetContent>
      </Sheet>
    );
  }

  // 桌面收起后只留一个头像按钮,点它恢复侧栏
  if (!visible) {
    return (
      <div className="p-5">
        <Button
          variant="transparent"
          size="icon-sm"
          className="border-0"
          onClick={() => onVisibleChange(true)}
          data-testid="chat-detail-sessions-open"
        >
          <IntellectAvatar
            avatar={data.icon}
            name={data.name}
            className="size-8 cursor-pointer"
          />
        </Button>
      </div>
    );
  }

  return (
    <aside
      /* 顶部内边距 2px(pt-0.5):与 CardHeader 对齐,使头像行文字与卡片标题文字同高
          (两侧文字行盒均距各自容器顶 6px:2px padding + 4px flex 居中) */
      className="pt-0.5 pb-5 pl-5 pr-2.5 w-[296px] flex flex-col"
      role="complementary"
      data-testid="chat-detail-sessions"
    >
      <SessionPanel {...rest} onVisibleChange={onVisibleChange} />
    </aside>
  );
}

function SessionPanel({
  handleConversationCardClick,
  onVisibleChange,
  closeOnSelect = false,
}: SessionPanelProps) {
  const { t } = useTranslation();
  const {
    list: conversationList,
    addTemporaryConversation,
    removeTemporaryConversation,
    handleInputChange,
    searchString,
  } = useSelectDerivedConversationList();
  const { data } = useFetchChat();
  const { removeSessions } = useRemoveSessions();
  const { setConversationBoth } = useChatUrlParams();
  const { conversationId } = useGetChatSearchParams();

  // Selection mode state
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Toggle selection mode (click batch delete icon)
  const toggleSelectionMode = useCallback(() => {
    setSelectionMode(true);
    setSelectedIds(new Set());
  }, []);

  // Exit selection mode (click return icon)
  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }, []);

  // Toggle single item selection
  const toggleSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        newSet.add(id);
      }
      return newSet;
    });
  }, []);

  // Toggle select all
  const toggleSelectAll = useCallback(() => {
    setSelectedIds((prev) => {
      if (prev.size === conversationList.length) {
        return new Set();
      }
      return new Set(conversationList.map((x) => x.id));
    });
  }, [conversationList]);

  // Batch delete
  const handleBatchDelete = useCallback(async () => {
    if (selectedIds.size === 0) {
      return;
    }

    const selectedIdList = Array.from(selectedIds);
    const currentConversationDeleted = conversationId
      ? selectedIdList.includes(conversationId)
      : false;
    const temporaryIdSet = new Set(
      conversationList.filter((item) => item.is_new).map((item) => item.id),
    );
    const persistedIds: string[] = [];

    selectedIdList.forEach((id) => {
      if (temporaryIdSet.has(id)) {
        removeTemporaryConversation(id);
      } else {
        persistedIds.push(id);
      }
    });

    let removeCode = -1;
    if (persistedIds.length > 0) {
      removeCode = await removeSessions(persistedIds);
    }

    if (currentConversationDeleted && conversationId) {
      const currentIsTemporary = temporaryIdSet.has(conversationId);
      const currentPersistedDeleted =
        persistedIds.includes(conversationId) && removeCode === 0;
      if (currentIsTemporary || currentPersistedDeleted) {
        setConversationBoth('', '');
      }
    }
    exitSelectionMode();
  }, [
    selectedIds,
    conversationId,
    conversationList,
    setConversationBoth,
    removeTemporaryConversation,
    removeSessions,
    exitSelectionMode,
  ]);

  const selectedCount = useMemo(() => selectedIds.size, [selectedIds]);

  const { id } = useParams();
  const { showEmbedModal, hideEmbedModal, embedVisible, beta } =
    useShowEmbedModal();

  // 窄屏抽屉里选中会话即关闭;桌面侧栏保持展开
  const selectConversation = (conversationId: string, isNew: boolean) => {
    handleConversationCardClick(conversationId, isNew);
    if (closeOnSelect) onVisibleChange(false);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center text-base justify-between gap-4">
        <div className="flex gap-3 items-center min-w-0">
          <IntellectAvatar
            avatar={data.icon}
            name={data.name}
            className="size-8"
          />

          <span className="flex-1 truncate">{data.name || t('chat.newConversation')}</span>
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              onClick={showEmbedModal}
              size="icon-xs"
              aria-label={"嵌入到网站"}
              data-testid="chat-detail-embed-open"
            >
              <LucideSend />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('common.embedIntoSite')}</TooltipContent>
        </Tooltip>

        <EmbedDialog
          visible={embedVisible}
          hideModal={hideEmbedModal}
          token={id!}
          from={SharedFrom.Chat}
          beta={beta}
          isAgent={false}
        />

        <Button
          variant="transparent"
          size="icon-sm"
          className="border-0 ml-auto"
          onClick={() => onVisibleChange(false)}
          data-testid="chat-detail-sessions-close"
        >
          <LucidePanelLeftClose />
        </Button>
      </header>

      <div className="flex justify-between items-center mb-4 pt-10">
        <div className="flex items-center gap-3">
          <span className="text-base font-bold">{t('chat.conversations')}</span>
          <data
            className="text-text-secondary text-xs"
            value={conversationList.length}
          >
            {conversationList.length}
          </data>
        </div>

        <div className="flex items-center gap-2">
          {selectionMode ? (
            // Exit selection mode
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={exitSelectionMode}
              data-testid="chat-detail-session-selection-exit"
            >
              <LucideUndo2 size={16} />
            </Button>
          ) : (
            // New conversation
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => {
                addTemporaryConversation();
                if (closeOnSelect) onVisibleChange(false);
              }}
              data-testid="chat-detail-session-new"
            >
              <LucidePlus className="h-4 w-4" />
            </Button>
          )}

          {selectionMode && selectedCount > 0 ? (
            // Delete selected items
            <ConfirmDeleteDialog
              onOk={handleBatchDelete}
              title={t('chat.batchDeleteSessions')}
              content={{
                title: t('chat.deleteSelectedConfirm', {
                  count: selectedCount,
                }),
              }}
              testId="chat-detail-session-batch-delete-dialog"
              confirmButtonTestId="chat-detail-session-batch-delete-confirm"
              cancelButtonTestId="chat-detail-session-batch-delete-cancel"
            >
              <Button
                variant="delete"
                size="icon-xs"
                data-testid="chat-detail-session-batch-delete"
              >
                <LucideTrash2 />
              </Button>
            </ConfirmDeleteDialog>
          ) : (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={selectionMode ? toggleSelectAll : toggleSelectionMode}
              data-testid={
                selectionMode
                  ? 'chat-detail-session-select-all'
                  : 'chat-detail-session-selection-enable'
              }
            >
              {selectionMode ? <LucideListChecks /> : <LucideCopyX />}
            </Button>
          )}
        </div>
      </div>

      <div className="pb-4" role="search">
        <SearchInput
          onChange={handleInputChange}
          value={searchString}
          data-testid="chat-detail-session-search"
        ></SearchInput>
      </div>

      <div className="flex-1 overflow-auto">
        {selectionMode ? (
          <ul className="space-y-2" role="listbox" aria-multiselectable>
            {conversationList.map((x) => (
              <li
                key={x.id}
                className="py-2"
                role="option"
                aria-selected={selectedIds.has(x.id)}
                data-session-id={x.id}
              >
                <label className="flex items-center gap-2">
                  <Checkbox
                    checked={selectedIds.has(x.id)}
                    onCheckedChange={() => toggleSelection(x.id)}
                    data-testid="chat-detail-session-checkbox"
                    data-session-id={x.id}
                  />

                  <span className="truncate">{x.name}</span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <nav aria-label={t('chat.conversations')}>
            <ul className="space-y-2">
              {conversationList.map((x) => (
                <li
                  key={x.id}
                  className="
                      group pr-3 flex items-center gap-1 rounded-lg
                      aria-selected:bg-bg-card has-[>button:focus-visible]:bg-bg-card
                    "
                  aria-selected={conversationId === x.id}
                >
                  <button
                    type="button"
                    className="focus-visible:outline-hidden px-3 py-2 text-left flex-1 truncate"
                    onClick={() => selectConversation(x.id, x.is_new)}
                    data-testid="chat-detail-session-item"
                    data-session-id={x.id}
                  >
                    {x.name || t('chat.newConversation')}
                  </button>

                  <ConversationDropdown
                    conversation={x}
                    removeTemporaryConversation={removeTemporaryConversation}
                  >
                    <MoreButton
                      data-testid="chat-detail-session-actions"
                      data-session-id={x.id}
                    ></MoreButton>
                  </ConversationDropdown>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </div>
  );
}
