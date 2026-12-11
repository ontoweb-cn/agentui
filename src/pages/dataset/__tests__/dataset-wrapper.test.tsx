// DatasetWrapper：知识库详情页的壳。锁「窄屏时子页外面有一层占满剩余高度、自己滚动的内容区，
// 桌面上不产生盒子、子页仍是网格项」——五个子页在手机上够不够得着全靠这一层。

import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

// 窄屏判定由 use-mobile 提供：这里只切换返回值，避免依赖 jsdom 的 matchMedia
const mockMobileState = { value: false };

jest.mock('@/components/hooks/use-mobile', () => ({
  useIsMobile: () => mockMobileState.value,
}));

// 知识库数据来自接口；侧栏与知识库上下文各有自己的关注点，这里都不关心
jest.mock('@/hooks/use-knowledge-request', () => ({
  useFetchKnowledgeBaseConfiguration: () => ({
    data: { id: 'kb-1', name: '知识库' },
    loading: false,
  }),
}));
jest.mock('../sidebar', () => ({
  SideBar: () => <aside data-testid="sidebar" />,
}));

import DatasetWrapper from '../index';

const renderWrapper = () =>
  render(
    <MemoryRouter initialEntries={['/dataset/dataset/kb-1']}>
      <Routes>
        <Route path="/dataset" element={<DatasetWrapper />}>
          <Route path="dataset/:id" element={<div data-testid="page" />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

/** 取包着子页的那一层；没渲染直接报错，省去逐处判空 */
const getPane = () => {
  const pane = screen.getByTestId('page').parentElement;
  if (!pane) throw new Error('子页外面没有内容区');
  return pane;
};

describe('DatasetWrapper 窄屏内容区', () => {
  afterEach(() => {
    mockMobileState.value = false;
  });

  it('窄屏：子页外面有一层占满剩余高度、可以上下滚动的内容区，名称行与页签条留在上方', () => {
    mockMobileState.value = true;

    const { container } = renderWrapper();

    // 横向裁掉（不是 overflow-x-auto）：比屏幕宽的内容在各自的卡片里滚动，页面本身不左右移动
    expect(getPane().className).toBe(
      'flex-1 min-h-0 overflow-y-auto overflow-x-hidden',
    );
    expect(getPane().previousElementSibling).toBe(
      screen.getByTestId('sidebar'),
    );
    expect(container.querySelector('article')).toHaveClass('flex', 'flex-col');
  });

  it('桌面：不产生盒子，子页仍是网格项', () => {
    mockMobileState.value = false;

    const { container } = renderWrapper();

    expect(getPane().className).toBe('contents');
    expect(container.querySelector('article')).toHaveClass(
      'grid',
      'grid-cols-[auto_1fr]',
    );
  });
});
