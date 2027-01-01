// 会话栏壳:窄屏是覆盖式抽屉(选中即关闭、焦点落在关闭按钮),桌面是文档流内的侧栏。
// 这里把数据 hook 全部替掉,只测壳的行为。

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';

import { TooltipProvider } from '@/components/ui/tooltip';

import { Sessions } from './sessions';

const mockMobileState = { value: true };
const mockCreateSession = jest.fn();

jest.mock('@/components/hooks/use-mobile', () => ({
  useIsMobile: () => mockMobileState.value,
}));

jest.mock('../hooks/use-select-conversation-list', () => ({
  useSelectDerivedConversationList: () => ({
    // 当前会话恒有一条:Gateway 里会话即聊天本身
    list: [{ id: 's1', name: '会话 1', is_new: true, messages: [] }],
    removeTemporaryConversation: jest.fn(),
    handleInputChange: jest.fn(),
    searchString: '',
  }),
}));

jest.mock('@/hooks/use-chat-request', () => ({
  useFetchChat: () => ({ data: { icon: '', name: '测试聊天' } }),
  useGetChatSearchParams: () => ({ conversationId: 's1', isNew: 'true' }),
  useRemoveSessions: () => ({ removeSessions: jest.fn() }),
  useCreateGatewaySession: () => ({
    createSession: mockCreateSession,
    loading: false,
  }),
}));

jest.mock('../hooks/use-chat-url', () => ({
  useChatUrlParams: () => ({ setConversationBoth: jest.fn() }),
}));

// 嵌入按钮与 EmbedDialog 已随 system tokens 面退役移除（D-PYF-05），mock 一并删除。

jest.mock('./conversation-dropdown', () => ({
  ConversationDropdown: () => null,
}));

// radix dialog / tooltip 依赖 ResizeObserver,jsdom 未实现
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function renderSessions({
  visible = true,
  returnFocusRef,
}: {
  visible?: boolean;
  returnFocusRef?: React.RefObject<HTMLElement | null>;
} = {}) {
  const onVisibleChange = jest.fn();
  const handleConversationCardClick = jest.fn();
  const view = render(
    <MemoryRouter>
      <TooltipProvider delayDuration={0}>
        <Sessions
          visible={visible}
          onVisibleChange={onVisibleChange}
          handleConversationCardClick={handleConversationCardClick}
          returnFocusRef={returnFocusRef}
        />
      </TooltipProvider>
    </MemoryRouter>,
  );
  return { ...view, onVisibleChange, handleConversationCardClick };
}

/** 带状态的装配:入口按钮 + 抽屉,关闭走 onVisibleChange → visible=false */
function SessionsHarness() {
  const [visible, setVisible] = React.useState(true);
  const entryRef = React.useRef<HTMLButtonElement>(null);
  return (
    <>
      <button type="button" data-testid="sessions-entry" ref={entryRef}>
        会话
      </button>
      <Sessions
        visible={visible}
        onVisibleChange={setVisible}
        handleConversationCardClick={jest.fn()}
        returnFocusRef={entryRef}
      />
    </>
  );
}

describe('Sessions 会话栏壳', () => {
  beforeEach(() => {
    mockMobileState.value = true;
    mockCreateSession.mockReset();
    mockCreateSession.mockResolvedValue('s-new');
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver =
      ResizeObserverStub;
  });

  it('窄屏:可见时是左侧抽屉,焦点落在关闭按钮上,没有提示气泡弹出', async () => {
    renderSessions();

    const drawer = await screen.findByTestId('chat-detail-sessions');
    expect(drawer).toHaveAttribute('role', 'dialog');
    // 缺省会聚焦第一个可聚焦元素(带提示的「嵌入」按钮),提示随即弹出;
    // 这里改为聚焦关闭按钮
    await waitFor(() =>
      expect(screen.getByTestId('chat-detail-sessions-close')).toHaveFocus(),
    );
    expect(document.querySelector('[role="tooltip"]')).not.toBeInTheDocument();
  });

  it('窄屏:不可见时什么都不渲染(入口在聊天卡片标题栏)', () => {
    const { container } = renderSessions({ visible: false });
    expect(container).toBeEmptyDOMElement();
  });

  it('窄屏:点当前会话或「新建」后关闭抽屉', async () => {
    const { onVisibleChange, handleConversationCardClick } = renderSessions();
    await screen.findByTestId('chat-detail-sessions');

    fireEvent.click(screen.getByTestId('chat-detail-session-item'));
    expect(handleConversationCardClick).toHaveBeenCalledWith('s1', true);
    expect(onVisibleChange).toHaveBeenCalledTimes(1);
    expect(onVisibleChange).toHaveBeenLastCalledWith(false);

    fireEvent.click(screen.getByTestId('chat-detail-session-new'));
    await waitFor(() => expect(mockCreateSession).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onVisibleChange).toHaveBeenCalledTimes(2));
    expect(onVisibleChange).toHaveBeenLastCalledWith(false);
  });

  it('窄屏:点关闭按钮关闭抽屉', async () => {
    const { onVisibleChange } = renderSessions();
    await screen.findByTestId('chat-detail-sessions');

    fireEvent.click(screen.getByTestId('chat-detail-sessions-close'));
    expect(onVisibleChange).toHaveBeenCalledWith(false);
  });

  it('窄屏:关闭后焦点回到入口按钮,不会掉到 body', async () => {
    render(
      <MemoryRouter>
        <TooltipProvider delayDuration={0}>
          <SessionsHarness />
        </TooltipProvider>
      </MemoryRouter>,
    );
    await screen.findByTestId('chat-detail-sessions');

    fireEvent.click(screen.getByTestId('chat-detail-sessions-close'));

    await waitFor(() =>
      expect(
        screen.queryByTestId('chat-detail-sessions'),
      ).not.toBeInTheDocument(),
    );
    // 抽屉由卡片标题栏的按钮打开(不是 SheetTrigger),不回焦的话焦点会掉到 body
    await waitFor(() =>
      expect(screen.getByTestId('sessions-entry')).toHaveFocus(),
    );
  });

  it('桌面:是文档流内的侧栏(不是对话框),选中会话后保持展开', async () => {
    mockMobileState.value = false;
    const { container, onVisibleChange, handleConversationCardClick } =
      renderSessions();

    const aside = container.querySelector(
      'aside[data-testid="chat-detail-sessions"]',
    );
    expect(aside).toBeInTheDocument();
    expect(aside).not.toHaveAttribute('role', 'dialog');
    expect(screen.getByText('测试聊天')).toBeInTheDocument();
    // 桌面上没有窄屏的「会话」入口(侧栏自己的收起按钮仍在)
    expect(
      screen.queryByTestId('chat-detail-sessions-toggle'),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('chat-detail-session-item'));
    expect(handleConversationCardClick).toHaveBeenCalledWith('s1', true);
    expect(onVisibleChange).not.toHaveBeenCalled();
  });

  it('桌面:收起后只剩恢复按钮', () => {
    mockMobileState.value = false;
    renderSessions({ visible: false });

    expect(screen.getByTestId('chat-detail-sessions-open')).toBeInTheDocument();
    expect(
      screen.queryByTestId('chat-detail-sessions'),
    ).not.toBeInTheDocument();
  });

  it('QA-CSI-10: 新建会话成功后跳转到 /chat/<newId>(并编码特殊字符)', async () => {
    mockMobileState.value = false;
    mockCreateSession.mockResolvedValueOnce('new session/1');
    function LocationProbe() {
      const location = useLocation();
      return <span data-testid="location-path">{location.pathname}</span>;
    }
    render(
      <MemoryRouter initialEntries={['/chat/s1']}>
        <TooltipProvider delayDuration={0}>
          <Routes>
            <Route
              path="/chat/:id"
              element={
                <>
                  <Sessions
                    visible
                    onVisibleChange={jest.fn()}
                    handleConversationCardClick={jest.fn()}
                  />
                  <LocationProbe />
                </>
              }
            />
          </Routes>
        </TooltipProvider>
      </MemoryRouter>,
    );
    await screen.findByTestId('chat-detail-sessions');
    fireEvent.click(screen.getByTestId('chat-detail-session-new'));
    await waitFor(() =>
      expect(screen.getByTestId('location-path').textContent).toBe(
        '/chat/new%20session%2F1',
      ),
    );
  });

  it('QA-CSI-10: 新建会话失败 → 不跳转、不关闭抽屉、无空会话', async () => {
    mockMobileState.value = true;
    mockCreateSession.mockRejectedValueOnce(new Error('create failed'));
    const { onVisibleChange } = renderSessions();
    await screen.findByTestId('chat-detail-sessions');
    fireEvent.click(screen.getByTestId('chat-detail-session-new'));
    await waitFor(() => expect(mockCreateSession).toHaveBeenCalledTimes(1));
    // 失败后抽屉保持打开(未调用 onVisibleChange(false))
    expect(onVisibleChange).not.toHaveBeenCalled();
    expect(screen.getByTestId('chat-detail-sessions')).toBeInTheDocument();
  });
});
