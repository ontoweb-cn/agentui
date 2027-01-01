import { useCallback, useState } from 'react';
import { useParams } from 'react-router';
import { abortGatewayStream } from '../chat-stream/store';
import { useChatUrlParams } from './use-chat-url';

export function useHandleClickConversationCard() {
  const [controller, setController] = useState(new AbortController());
  const { setConversationBoth } = useChatUrlParams();
  const { id: chatId } = useParams();

  // 显式「停止生成」:中止当前会话的模块级流(reader 在 runner 内),
  // 并兼容旧 controller(非 Gateway 路径)。
  const stopOutputMessage = useCallback(() => {
    if (chatId) abortGatewayStream(chatId);
    setController((pre) => {
      pre.abort();
      return new AbortController();
    });
  }, [chatId]);

  // F-CSI-02:切换会话不再 abort 旧会话流 —— Gateway 流状态/reader 在模块级
  // store 按 session 隔离,后台继续执行,切回该会话可直接看到完整输出;
  // 用户点击「停止生成」才调用 stopOutputMessage。
  const handleConversationCardClick = useCallback(
    (conversationId: string, isNew: boolean) => {
      setConversationBoth(conversationId, isNew ? 'true' : '');
    },
    [setConversationBoth],
  );

  return { controller, handleConversationCardClick, stopOutputMessage };
}
