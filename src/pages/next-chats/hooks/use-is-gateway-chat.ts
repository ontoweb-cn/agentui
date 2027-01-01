import { useParams } from 'react-router';

/**
 * Gateway chat 判定(单一真源)。
 *
 * 聊天路由 `/chat/:id` 的 `:id` 即 Gateway session id —— 聊天已全部迁移到
 * Gateway(F-ER-04e),不存在 RAG chat → sessions 嵌套语义。
 *
 * 历史实现用 `(conversationId || chatId) === chatId` 比较 URL 查询参数与路由参数,
 * 一旦 URL 出现旧 RAG 临时会话(随机 temp conversationId + isNew=true)就会翻成 false,
 * 导致 gatewayModels 查询被禁用、模型/工作区芯片不渲染、首条消息误走 RAG 接口
 * (F-CSI-01)。统一改为「路由有 :id 即 Gateway 会话」。
 */
export const useIsGatewayChat = (): boolean => {
  const { id } = useParams();
  return Boolean(id);
};
