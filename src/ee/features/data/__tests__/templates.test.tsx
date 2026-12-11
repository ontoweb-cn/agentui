// 「开发 / 智能体 / 模板」专区页：搜索、分类过滤、右侧预览与使用模板入口。

import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import type { IFlowTemplate } from '@/interfaces/database/agent';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'zh' },
  }),
}));

const mockTemplateList = jest.fn();
const mockSetAgent = jest.fn();

jest.mock('@/hooks/use-agent-request', () => ({
  useFetchAgentTemplates: () => mockTemplateList(),
  useSetAgent: () => ({ loading: false, setAgent: mockSetAgent }),
}));

jest.mock('@/hooks/logic-hooks/navigate-hooks', () => ({
  useNavigatePage: () => ({ navigateToAgent: () => jest.fn() }),
}));

jest.mock('@/pages/agents/create-agent-dialog', () => ({
  CreateAgentDialog: () => <div data-testid="create-dialog" />,
}));

import AgentTemplatesPanel from '../templates';

const TEMPLATES = [
  {
    id: 't1',
    avatar: '',
    canvas_type: 'Agent',
    canvas_types: ['Agent'],
    canvas_category: 'agent_canvas',
    title: { zh: '客服助手', en: 'Support bot', de: '' },
    description: { zh: '处理客服问题', en: 'Handles support', de: '' },
    dsl: {},
    create_date: '',
    create_time: 0,
    update_date: '',
    update_time: 0,
  },
  {
    id: 't2',
    avatar: '',
    canvas_type: 'Marketing',
    canvas_types: ['Marketing'],
    canvas_category: 'agent_canvas',
    title: { zh: '营销助手', en: 'Marketing bot', de: '' },
    description: { zh: '生成营销文案', en: 'Generates marketing copy', de: '' },
    dsl: {},
    create_date: '',
    create_time: 0,
    update_date: '',
    update_time: 0,
  },
] as unknown as IFlowTemplate[];

function renderPanel() {
  return render(
    <MemoryRouter>
      <AgentTemplatesPanel />
    </MemoryRouter>,
  );
}

describe('AgentTemplatesPanel（开发/智能体/模板）', () => {
  beforeEach(() => {
    mockTemplateList.mockReturnValue(TEMPLATES);
  });

  it('渲染模板卡片网格与分类 chips', () => {
    renderPanel();

    expect(screen.getByTestId('dev-agent-templates')).toBeInTheDocument();
    expect(screen.getByText('客服助手')).toBeInTheDocument();
    expect(screen.getByText('营销助手')).toBeInTheDocument();
    expect(
      screen.getByTestId('dev-agent-templates-category-Agent'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('dev-agent-templates-category-Marketing'),
    ).toBeInTheDocument();
  });

  it('按关键词过滤卡片', () => {
    renderPanel();

    fireEvent.change(screen.getByTestId('dev-agent-templates-search'), {
      target: { value: '营销' },
    });

    expect(screen.queryByText('客服助手')).not.toBeInTheDocument();
    expect(screen.getByText('营销助手')).toBeInTheDocument();
  });

  it('按分类过滤卡片', () => {
    renderPanel();

    fireEvent.click(screen.getByTestId('dev-agent-templates-category-Agent'));

    expect(screen.getByText('客服助手')).toBeInTheDocument();
    expect(screen.queryByText('营销助手')).not.toBeInTheDocument();
  });

  it('点击卡片在右侧抽屉预览并可打开创建弹窗', () => {
    renderPanel();

    fireEvent.click(screen.getByTestId('dev-agent-template-t1'));

    expect(
      screen.getByTestId('dev-agent-template-preview'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('dev-agent-template-preview')).getByText(
        '处理客服问题',
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('dev-agent-template-use'));

    expect(screen.getByTestId('create-dialog')).toBeInTheDocument();
  });

  it('模板为空时展示空态', () => {
    mockTemplateList.mockReturnValue([]);
    renderPanel();

    expect(screen.getByText('data.templates.empty')).toBeInTheDocument();
  });
});
