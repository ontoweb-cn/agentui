import { FileUploadProps } from '@/components/file-upload';
import message from '@/components/ui/message';
import { ChatSearchParams, SharedFrom } from '@/constants/chat';
import {
  IClientConversation,
  IConversation,
  IDialog,
  IExternalChatInfo,
  IMessage,
} from '@/interfaces/database/chat';
import {
  IAskRequestBody,
  IFeedbackRequestBody,
} from '@/interfaces/request/chat';
import { useGetSharedChatSearchParams } from '@/pages/next-chats/hooks/use-send-shared-message';
import gatewayChatService, {
  GATEWAY_CHAT_AGENT_ID,
} from '@/services/gateway-chat-service';
import chatService from '@/services/next-chat-service';
import api from '@/utils/api';
import { buildMessageListWithUuid } from '@/utils/chat';
import { normalizeGatewayHistoryMessages } from '@/utils/gateway-chat-history';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDebounce } from 'ahooks';
import { has } from 'lodash';
import { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router';
import { buildUpdateChatPatch } from './build-update-chat-patch';
import {
  useGetPaginationWithRouter,
  useHandleSearchChange,
} from './logic-hooks';
import { useHandleSearchStrChange } from './logic-hooks/use-change-search';
import { mapGatewaySessionToDialog } from './map-gateway-session-to-dialog';

export const enum ChatApiAction {
  FetchChatList = 'fetchChatList',
  DeleteChat = 'deleteChat',
  CreateChat = 'createChat',
  UpdateChat = 'updateChat',
  PatchChat = 'patchChat',
  FetchChat = 'fetchChat',
  FetchSessionList = 'fetchSessionList',
  FetchSession = 'fetchSession',
  FetchSessionManually = 'fetchSessionManually',
  CreateSession = 'createSession',
  UpdateSession = 'updateSession',
  RemoveSession = 'removeSession',
  DeleteMessage = 'deleteMessage',
  FetchMindMap = 'fetchMindMap',
  FetchRelatedQuestions = 'fetchRelatedQuestions',
  UploadAndParse = 'upload_and_parse',
  FetchExternalChatInfo = 'fetchExternalChatInfo',
  Feedback = 'feedback',
  CreateSharedConversation = 'createSharedConversation',
}

export const useGetChatSearchParams = () => {
  const [currentQueryParameters] = useSearchParams();

  return {
    dialogId: currentQueryParameters.get(ChatSearchParams.DialogId) || '',
    conversationId:
      currentQueryParameters.get(ChatSearchParams.ConversationId) || '',
    isNew: currentQueryParameters.get(ChatSearchParams.isNew) || '',
  };
};

export const useFetchChatList = () => {
  const { searchString, handleInputChange } = useHandleSearchChange();
  const { pagination, setPagination } = useGetPaginationWithRouter();
  const debouncedSearchString = useDebounce(searchString, { wait: 500 });

  const {
    data,
    isFetching: loading,
    refetch,
  } = useQuery<{ chats: IDialog[]; total: number }>({
    queryKey: [
      ChatApiAction.FetchChatList,
      {
        debouncedSearchString,
        ...pagination,
      },
    ],
    initialData: { chats: [], total: 0 },
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      // intellect-rag chat 功能已全部迁移到 Gateway,
      // 仅调 gatewayChatService.listGatewayChats()。
      // BFF 返回 Session[] 数组(无 code/data 信封)。
      const { data: sessions } = await gatewayChatService.listGatewayChats();
      const sessionList = Array.isArray(sessions) ? sessions : [];
      // 插件会话(chat SDK,BFF 强制 plugin:<id>: 标题前缀)默认不在主聊天
      // 列表展示——对齐 QwenPaw include_app_owned=false 的主面 opt-out 模式
      // (docs/chat-sse-sdk-design.md §五);经 API/深链仍可访问。
      let chats: IDialog[] = sessionList
        .filter((s) => !s.title?.startsWith('plugin:'))
        .map((s) => {
          const dialog = mapGatewaySessionToDialog(s);
          // 前端侧临时方案:优先使用 localStorage 中保存的用户自定义 name,
          // 避免列表显示被 Gateway 自动生成的 title 覆盖。
          const storedName = dialog.id
            ? localStorage.getItem(`chat_app_name_${dialog.id}`)
            : null;
          if (storedName) {
            dialog.name = storedName;
          }
          return dialog;
        });

      // 客户端关键词过滤(Gateway 不支持服务端搜索)
      if (debouncedSearchString) {
        chats = chats.filter((c) =>
          c.name.toLowerCase().includes(debouncedSearchString.toLowerCase()),
        );
      }

      // 客户端分页(Gateway 返回全量,前端切片)
      const start = (pagination.current - 1) * pagination.pageSize;
      const paged = chats.slice(start, start + pagination.pageSize);

      return {
        chats: paged,
        total: chats.length,
      };
    },
  });

  const onInputChange: React.ChangeEventHandler<HTMLInputElement> = useCallback(
    (e) => {
      handleInputChange(e);
    },
    [handleInputChange],
  );

  return {
    data,
    loading,
    refetch,
    searchString,
    handleInputChange: onInputChange,
    pagination: { ...pagination, total: data?.total },
    setPagination,
  };
};

export const useDeleteChat = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [ChatApiAction.DeleteChat],
    mutationFn: async (chatId: string) => {
      // Gateway session 删除:BFF 返回 { code:0, message:'ok' }
      const { data } = await gatewayChatService.deleteGatewayChat(
        {
          url: api.deleteAgentSession(GATEWAY_CHAT_AGENT_ID, chatId),
        },
        true,
      );
      if (data?.code === 0) {
        // 清理 localStorage 中保存的用户自定义 name(前端临时方案的兜底数据)
        localStorage.removeItem(`chat_app_name_${chatId}`);
        queryClient.invalidateQueries({
          queryKey: [ChatApiAction.FetchChatList],
        });
        message.success(t('message.deleted'));
      }
      return data?.code;
    },
  });

  return { data, loading, deleteChat: mutateAsync };
};

export const useCreateChat = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [ChatApiAction.CreateChat],
    mutationFn: async (params: Record<string, any>) => {
      // workspace-wire: 新会话缺省工作区继承链——显式 params.workspace 优先,
      // 否则取 localStorage 用户默认(chat_workspace_default)。
      let defaultWorkspace =
        typeof params.workspace === 'string' && params.workspace.trim()
          ? params.workspace.trim()
          : undefined;
      if (!defaultWorkspace) {
        defaultWorkspace = (() => {
          try {
            const stored = localStorage.getItem('chat_workspace_default');
            return stored && stored.trim() ? stored.trim() : undefined;
          } catch {
            return undefined;
          }
        })();
      }
      // 统一调 Gateway session 创建。
      // BFF 返回 Session 域对象 { id, agentId, title, ... },无 { code, data } 信封。
      const { data: session } = await gatewayChatService.createGatewayChat({
        name: params.name,
        kb_ids: params.dataset_ids?.length ? params.dataset_ids : undefined,
        prompt_config: params.prompt_config,
        ...(defaultWorkspace ? { workspace: defaultWorkspace } : {}),
      });
      if (session?.id) {
        // 前端侧临时方案:将用户设置的 name 存入 localStorage。
        // 根因:Gateway 的 run_conversation 在首轮对话时会自动生成 title 并覆盖用户设置的值,
        // 而 Gateway session 模型当前没有"用户自定义 name"字段与"title"分离。
        // 此处保存原始 name,供 useFetchChat 读取,避免被 Gateway 自动生成的 title 覆盖。
        // 待 Gateway 端完善相关字段后,移除此 localStorage 兜底,改为同步到 Gateway。
        localStorage.setItem(`chat_app_name_${session.id}`, params.name);
        queryClient.invalidateQueries({
          exact: false,
          queryKey: [ChatApiAction.FetchChatList],
        });
        message.success(t('message.created'));
        return 0;
      }
      return -1;
    },
  });

  return { data, loading, createChat: mutateAsync };
};

/**
 * 新建 Gateway 会话并返回新 session id(F-CSI-01)。
 *
 * Sessions 栏「+」直接用真实 Gateway session 替代旧 RAG 临时会话
 * (随机 temp conversationId + isNew=true)。不写 chat_app_name_<id> localStorage,
 * 让 Gateway 首轮对话自动生成标题自然生效。
 */
export const useCreateGatewaySession = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  const { mutateAsync, isPending: loading } = useMutation({
    mutationKey: [ChatApiAction.CreateChat, 'gateway-session'],
    mutationFn: async (params: { name?: string } = {}) => {
      let defaultWorkspace: string | undefined;
      try {
        const stored = localStorage.getItem('chat_workspace_default');
        if (stored && stored.trim()) defaultWorkspace = stored.trim();
      } catch {
        // localStorage 不可用:忽略默认工作区
      }
      const { data: session } = await gatewayChatService.createGatewayChat({
        name: params.name || t('chat.newConversation'),
        ...(defaultWorkspace ? { workspace: defaultWorkspace } : {}),
      });
      const sessionId = typeof session?.id === 'string' ? session.id : '';
      if (sessionId) {
        queryClient.invalidateQueries({
          exact: false,
          queryKey: [ChatApiAction.FetchChatList],
        });
      }
      return sessionId;
    },
  });

  return { createSession: mutateAsync, loading };
};

export const useUpdateChat = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [ChatApiAction.UpdateChat],
    // 失败 toast 由 next-request 全局 errorHandler 统一负责(含服务端 detail);
    // 此处不再 onError message.error,避免与拦截器双弹。
    mutationFn: async ({
      chatId,
      params,
    }: {
      chatId: string;
      params: Record<string, any>;
    }) => {
      // Gateway session 支持 title + kb_ids + prompt_config 字段更新。
      // T2.10:kb_ids 为空数组也必须发送(清空绑定;Gateway 整列替换语义)。
      const patchData = buildUpdateChatPatch(params);
      const { data } = await gatewayChatService.patchGatewayChat(
        {
          url: api.patchAgentSession(GATEWAY_CHAT_AGENT_ID, chatId),
          data: patchData,
        },
        true,
      );
      if (data) {
        // 同步更新 localStorage 中的用户自定义 name(前端临时方案)
        if (typeof params.name === 'string') {
          localStorage.setItem(`chat_app_name_${chatId}`, params.name);
        }
        queryClient.invalidateQueries({
          exact: false,
          queryKey: [ChatApiAction.FetchChatList],
        });
        queryClient.invalidateQueries({ queryKey: [ChatApiAction.FetchChat] });
        message.success(t('message.modified'));
      }
      return 0;
    },
  });

  return { data, loading, updateChat: mutateAsync };
};

export const usePatchChat = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [ChatApiAction.PatchChat],
    mutationFn: async ({
      chatId,
      params,
    }: {
      chatId: string;
      params: Record<string, any>;
    }) => {
      // Gateway PATCH /api/sessions/{id} 仅支持 title 字段。
      const { data } = await gatewayChatService.patchGatewayChat(
        {
          url: api.patchAgentSession(GATEWAY_CHAT_AGENT_ID, chatId),
          data: { name: params.name, title: params.name },
        },
        true,
      );
      if (data) {
        // 同步更新 localStorage 中的用户自定义 name(前端临时方案)
        if (typeof params.name === 'string') {
          localStorage.setItem(`chat_app_name_${chatId}`, params.name);
        }
        queryClient.invalidateQueries({
          exact: false,
          queryKey: [ChatApiAction.FetchChatList],
        });
        queryClient.invalidateQueries({ queryKey: [ChatApiAction.FetchChat] });
        message.success(t('message.modified'));
      }
      return 0;
    },
  });

  return { data, loading, patchChat: mutateAsync };
};

export const useFetchChat = () => {
  const { id } = useParams();
  const queryClient = useQueryClient();

  const {
    data,
    isFetching: loading,
    refetch,
  } = useQuery<IDialog>({
    queryKey: [ChatApiAction.FetchChat, id],
    gcTime: 0,
    initialData: {} as IDialog,
    enabled: !!id,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      // Gateway chat 详情:优先复用列表缓存(避免单独请求)。
      // 若列表未加载(如深度链接直接进入),调 getGatewayChat 获取。
      const chatListData = queryClient.getQueryData<{
        chats: IDialog[];
        total: number;
      }>([ChatApiAction.FetchChatList]);
      const fromList = chatListData?.chats.find((c) => c.id === id);
      let dialog: IDialog;
      if (fromList) {
        dialog = fromList;
      } else {
        // 列表未命中,单独请求 Gateway session 详情。
        const { data: session } = await gatewayChatService.getGatewayChat(
          {
            url: api.fetchAgentSessionById(GATEWAY_CHAT_AGENT_ID, id!),
          },
          true,
        );
        dialog = mapGatewaySessionToDialog(session);
      }

      // 前端侧临时方案:优先使用 localStorage 中保存的用户自定义 name。
      // 根因:Gateway run_conversation 首轮会自动生成 title 覆盖用户设置的值,
      // 而 Gateway session 模型当前没有"用户自定义 name"字段与"title"分离。
      // 待 Gateway 端完善相关字段后,移除此兜底。
      const storedName = id
        ? localStorage.getItem(`chat_app_name_${id}`)
        : null;
      if (storedName) {
        dialog = { ...dialog, name: storedName };
      }
      return dialog;
    },
  });

  return { data, loading, refetch };
};

//#region Session

/**
 * Gateway session = chat(一对一),不存在 intellect-rag 的 chat → sessions 嵌套概念。
 * 本 hook 返回单个 conversation(基于当前 chat 构造),供前端 conversation 切换逻辑使用。
 *
 * 标题来源:响应式订阅 useFetchChat 的 Gateway session title(由 mapGatewaySessionToDialog
 * 从 s.title 映射),避免硬编码 'Default'。Gateway 在 POST /v1/runs 时会自动根据首条
 * 消息更新 session title,本 hook 将 chatData?.name 纳入 queryKey 实现自动同步。
 */
export const useFetchSessionList = () => {
  const { id } = useParams();
  const { searchString, handleInputChange } = useHandleSearchStrChange();
  // 响应式订阅 useFetchChat,使 session title 更新时自动重算。
  // 修复:刷新页面时 useFetchChat 尚未完成,旧实现从缓存读取到空 name,
  // 且 useFetchChat 完成后 useFetchSessionList 不会重新执行,导致 title 永久为空。
  // 将 chatData?.name 纳入 queryKey,react-query 在 name 变化时自动重跑 queryFn。
  const { data: chatData } = useFetchChat();

  const {
    data,
    isFetching: loading,
    refetch,
  } = useQuery<IConversation[]>({
    queryKey: [ChatApiAction.FetchSessionList, id, chatData?.name],
    initialData: [],
    gcTime: 0,
    refetchOnWindowFocus: false,
    enabled: !!id,
    select(data) {
      return searchString
        ? data.filter((x) => x.name.includes(searchString))
        : data;
    },
    queryFn: async () => {
      const sessionName = chatData?.name || '';
      return [
        {
          id: id!,
          chat_id: id!,
          name: sessionName,
          messages: [],
          reference: [],
          avatar: '',
          is_new: true,
          create_date: '',
          update_date: '',
          create_time: 0,
          update_time: 0,
        } as IConversation,
      ];
    },
  });

  return { data, loading, refetch, searchString, handleInputChange };
};

/**
 * 获取会话历史消息(Gateway GET /api/sessions/{id}/messages)。
 * 将 Gateway 消息格式映射为前端 IClientConversation。
 */
export function useFetchSessionManually() {
  const { id: chatId } = useParams();
  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation<IClientConversation, unknown, string>({
    mutationKey: [ChatApiAction.FetchSessionManually],
    mutationFn: async (sessionId) => {
      // Gateway session = chat,sessionId 等于 chatId。
      // 调 BFF GET /agents/:agentId/sessions/:sessionId/messages 获取历史。
      // F-CSI-03:请求上限窗口(limit=10000,网关最大),避免工具行密集的长会话
      // 被默认 1000 行截断;历史按 turn 级归一化(见 normalizeGatewayHistoryMessages)。
      const targetSessionId = chatId || sessionId;
      const messagesUrl = `${api.fetchAgentSessionMessages(
        GATEWAY_CHAT_AGENT_ID,
        targetSessionId,
      )}?limit=10000`;
      const { data: resp } = await gatewayChatService.getGatewaySessionMessages(
        {
          url: messagesUrl,
          // L-CSL-02:会话加载失败由 chat 页 loadError 呈现,跳过全局 toast。
          skipErrorNotification: true,
        },
        true,
      );

      // BFF 返回 { messages: [...] },每条消息 { id, role, content, tool_call_id,
      // tool_calls, tool_name, timestamp, finish_reason, reasoning_content? }。
      // - 实时流式态:一个 turn = 1 user + 1 assistant(文本 + 聚合 toolCalls + reasoning)
      // - 历史持久化:按 LLM step 落 assistant(tool_calls)/tool/assistant(final) 多行
      // 归一化后与实时态同构,不再插入空 user 占位消息(F-CSI-03)。
      const rawMsgs = Array.isArray(resp?.messages) ? resp.messages : [];
      const normalized = normalizeGatewayHistoryMessages(rawMsgs, {
        sessionId: targetSessionId,
      });
      const messageList = buildMessageListWithUuid(normalized as any);

      return {
        id: targetSessionId,
        chat_id: targetSessionId,
        name: 'Default',
        messages: messageList as IMessage[],
        reference: [],
        avatar: '',
        is_new: true,
        create_date: '',
        update_date: '',
        create_time: 0,
        update_time: 0,
      } as unknown as IClientConversation;
    },
  });

  return { data, loading, fetchSessionManually: mutateAsync };
}

/**
 * Gateway session = chat,创建 session 等同于创建 chat。
 * 此 hook 仅作向后兼容保留,实际不应被调用(use-chat-url.ts 已对 Gateway chat 跳过 createSession)。
 */
export const useCreateSession = () => {
  const queryClient = useQueryClient();
  const { id: chatId } = useParams();
  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [ChatApiAction.CreateSession],
    mutationFn: async ({ chatId: id }: { chatId: string; name: string }) => {
      // Gateway chat 已在 useCreateChat 中创建 session,此处直接返回成功。
      // 保留 data 字段以兼容调用方(use-chat-url.ts)期望的 { code, data: { id, messages } } 结构。
      queryClient.invalidateQueries({
        queryKey: [ChatApiAction.FetchSessionList],
      });
      return {
        code: 0,
        data: { id: id || chatId || '', messages: [] as never[] },
      };
    },
  });

  return { data, loading, createSession: mutateAsync };
};

export const useRemoveSessions = () => {
  const queryClient = useQueryClient();

  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [ChatApiAction.RemoveSession],
    mutationFn: async (_sessionIds: string[]) => {
      // Gateway session = chat,删除 session 等同于删除 chat。
      // 此 hook 仅作向后兼容保留,实际由 useDeleteChat 处理。
      queryClient.invalidateQueries({
        queryKey: [ChatApiAction.FetchSessionList],
      });
      return 0;
    },
  });

  return { data, loading, removeSessions: mutateAsync };
};

/**
 * Gateway 不支持删除单条消息。
 * 此 hook 仅作向后兼容保留,UI 层已对 Gateway chat 隐藏删除消息按钮。
 */
export const useDeleteMessage = () => {
  const { t } = useTranslation();

  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [ChatApiAction.DeleteMessage],
    mutationFn: async (_messageId: string) => {
      // Gateway 不支持删除单条消息,返回失败。
      message.warning(
        t('message.not_supported', { defaultValue: 'Operation not supported' }),
      );
      return -1;
    },
  });

  return { data, loading, deleteMessage: mutateAsync };
};

/**
 * Gateway 不支持消息反馈(like/dislike)。
 * 此 hook 仅作向后兼容保留,UI 层已对 Gateway chat 隐藏反馈按钮。
 */
export const useFeedback = () => {
  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [ChatApiAction.Feedback],
    mutationFn: async (_params: IFeedbackRequestBody) => {
      // Gateway 不支持消息反馈,返回失败。
      return -1;
    },
  });

  return { data, loading, feedback: mutateAsync };
};

type UploadParameters = Parameters<NonNullable<FileUploadProps['onUpload']>>;

type X = {
  file: UploadParameters[0][0];
  options: UploadParameters[1];
  conversationId?: string;
};

export function useUploadAndParseFile() {
  const { conversationId: id } = useGetChatSearchParams();
  const { t } = useTranslation();
  const controller = useRef(new AbortController());

  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [ChatApiAction.UploadAndParse],
    mutationFn: async ({
      file,
      options: { onProgress, onSuccess, onError },
      conversationId,
    }: X) => {
      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('conversation_id', conversationId || id);

        const { data } = await chatService.documentInfoUpload(
          {
            url: api.documentInfoUpload,
            signal: controller.current.signal,
            data: formData,
            onUploadProgress: ({ progress }) => {
              onProgress(file, (progress || 0) * 100 - 1);
            },
          },
          true,
        );

        onProgress(file, 100);

        if (data?.code === 0) {
          onSuccess(file);
          message.success(t(`message.uploaded`));
        } else {
          onError(file, new Error(data.message));
        }

        return data;
      } catch (error) {
        onError(file, error as Error);
      }
    },
  });

  const cancel = useCallback(() => {
    controller.current.abort();
    controller.current = new AbortController();
  }, [controller]);

  return { data, loading, uploadAndParseFile: mutateAsync, cancel };
}

export const useFetchExternalChatInfo = () => {
  const { sharedId: id, from } = useGetSharedChatSearchParams();
  // T4.1a:chat 嵌入的 shared_id 是 Gateway session id → BFF external-info
  // 聚合 has_web_search_provider;agent 嵌入仍走 RAG chatbots/{id}/info。
  const useGatewaySessionInfo = from !== SharedFrom.Agent;

  const {
    data,
    isFetching: loading,
    refetch,
  } = useQuery<IExternalChatInfo>({
    queryKey: [ChatApiAction.FetchExternalChatInfo, id, useGatewaySessionInfo],
    gcTime: 0,
    initialData: {} as IExternalChatInfo,
    enabled: !!id,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (useGatewaySessionInfo) {
        const { data } = await gatewayChatService.fetchExternalChatSessionInfo(
          { url: api.fetchExternalChatSessionInfo(id!) },
          true,
        );
        return data?.data ?? data;
      }
      const { data } = await chatService.fetchExternalChatInfo(id!);
      return data?.data;
    },
  });

  return { data, loading, refetch };
};

//#endregion Session

//#region search page

export const useFetchMindMap = () => {
  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [ChatApiAction.FetchMindMap],
    gcTime: 0,
    mutationFn: async (params: IAskRequestBody) => {
      try {
        const ret = await chatService.chatsMindmap(params);
        return ret?.data?.data ?? {};
      } catch (error: any) {
        if (has(error, 'message')) {
          message.error(error.message);
        }

        return [];
      }
    },
  });

  return { data, loading, fetchMindMap: mutateAsync };
};

export const useFetchRelatedQuestions = () => {
  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [ChatApiAction.FetchRelatedQuestions],
    gcTime: 0,
    mutationFn: async (question: string): Promise<string[]> => {
      const { data } = await chatService.chatsRelatedQuestions({ question });

      return data?.data ?? [];
    },
  });

  return { data, loading, fetchRelatedQuestions: mutateAsync };
};
//#endregion
