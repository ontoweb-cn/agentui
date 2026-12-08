// 「开发」两栏壳：/dev 列出全部专区，进入专区后侧栏只显示该专区菜单。

import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const mockFeatures = jest.fn();
jest.mock('@/hooks/use-feature-flags', () => ({
  useFeatureFlags: () => mockFeatures(),
}));

import { Routes as AppRoutes } from '@/constants/routes';

import DataLayout from '../layout';

const ALL_OFF = { aistack: false, kg: false, aidevops: false };

function renderLayout(initialEntry: string = AppRoutes.Dev) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path={AppRoutes.Dev} element={<DataLayout />}>
          <Route index element={<div>dev landing</div>} />
          <Route path="agents" element={<div>agents content</div>} />
          <Route path="agents/templates" element={<div>templates content</div>} />
          <Route path="ml/evaluation" element={<div>evaluation content</div>} />
          <Route path="kg" element={<div>kg content</div>} />
          <Route path="tasks" element={<div>tasks content</div>} />
          <Route path="team" element={<div>team content</div>} />
          <Route path="projects" element={<div>projects content</div>} />
          <Route path="media/datasets" element={<div>datasets content</div>} />
          <Route path="data/annotations" element={<div>annotations content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('DataLayout（开发）', () => {
  beforeEach(() => {
    mockFeatures.mockReturnValue({ features: ALL_OFF, isLoading: false });
  });

  it('/dev 首页只列专区入口，不渲染子菜单', () => {
    renderLayout(AppRoutes.Dev);

    expect(screen.getByText('dev landing')).toBeInTheDocument();
    // 智能体常驻；其余能力关闭时不显示
    expect(screen.getByTestId('dev-zone-agents')).toBeInTheDocument();
    expect(screen.queryByTestId('dev-zone-ml')).not.toBeInTheDocument();
    expect(screen.queryByTestId('dev-zone-kg')).not.toBeInTheDocument();
    expect(screen.queryByTestId('dev-zone-data')).not.toBeInTheDocument();
    expect(screen.queryByTestId('dev-submenu-agents')).not.toBeInTheDocument();
  });

  it('进入智能体专区后只显示该专区菜单与切换入口', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, aistack: true, kg: true, aidevops: true },
      isLoading: false,
    });
    renderLayout(AppRoutes.DevAgents);

    expect(screen.getByText('agents content')).toBeInTheDocument();
    expect(screen.getByTestId('dev-submenu-agents')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByTestId('dev-submenu-agent-templates')).toBeInTheDocument();
    // 其他专区的子菜单不再出现，只在切换列表中保留专区入口
    expect(screen.queryByTestId('dev-submenu-kg')).not.toBeInTheDocument();
    expect(screen.queryByTestId('data-submenu-datasets')).not.toBeInTheDocument();
    expect(screen.queryByTestId('dev-submenu-evaluation')).not.toBeInTheDocument();
    expect(screen.getByTestId('dev-zone-kg')).toBeInTheDocument();
    expect(screen.getByTestId('dev-zone-data')).toBeInTheDocument();
  });

  it('智能体模板属于智能体专区且高亮', () => {
    renderLayout(AppRoutes.DevAgentTemplates);

    expect(screen.getByText('templates content')).toBeInTheDocument();
    expect(
      screen.getByTestId('dev-submenu-agent-templates'),
    ).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('dev-submenu-agents')).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('aistack 开启时深度学习专区以「模型微调」分组列出微调外链与评估', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, aistack: true },
      isLoading: false,
    });
    renderLayout(AppRoutes.DevMlEvaluation);

    // 二级分组标题：模型微调（其下为微调任务与评估任务）
    expect(screen.getByText('header.fineTuning')).toBeInTheDocument();

    const fineTune = screen.getByTestId('dev-submenu-fine-tuning');
    expect(fineTune).toHaveAttribute(
      'href',
      '/devops/frontend/train/model_finetune_group/portal_finetune',
    );
    expect(fineTune).toHaveAttribute('target', '_blank');
    expect(screen.getByTestId('dev-submenu-evaluation')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.queryByTestId('dev-submenu-agents')).not.toBeInTheDocument();
  });

  it('aidevops 开启时数据专区列出全部子菜单并按路径高亮', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, aidevops: true },
      isLoading: false,
    });
    renderLayout(AppRoutes.DevDataAnnotations);

    for (const testId of [
      'data-submenu-datasets',
      'data-submenu-tables',
      'data-submenu-metrics',
      'data-submenu-dimensions',
      'data-submenu-data-annotations',
      'data-submenu-multi-annotations',
    ]) {
      expect(screen.getByTestId(testId)).toBeInTheDocument();
    }
    expect(
      screen.getByTestId('data-submenu-data-annotations'),
    ).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByTestId('dev-submenu-kg')).not.toBeInTheDocument();
  });

  it('能力检查中显示占位文案，不渲染侧栏', () => {
    mockFeatures.mockReturnValue({ features: undefined, isLoading: true });
    renderLayout();

    expect(screen.getByText('data.checking')).toBeInTheDocument();
    expect(screen.queryByTestId('dev-zone-agents')).not.toBeInTheDocument();
  });

  it('任一专区侧栏都常驻团队管理 / 项目管理 / 任务中心', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, aistack: true, kg: true, aidevops: true },
      isLoading: false,
    });

    for (const entry of [
      AppRoutes.DevAgents,
      AppRoutes.DevMlEvaluation,
      AppRoutes.DevKg,
      AppRoutes.DevDataAnnotations,
    ]) {
      const { unmount } = renderLayout(entry);
      expect(screen.getByTestId('data-submenu-team')).toHaveTextContent(
        'data.submenu.pending',
      );
      expect(screen.getByTestId('data-submenu-projects')).toBeInTheDocument();
      expect(screen.getByTestId('data-submenu-tasks')).toBeInTheDocument();
      unmount();
    }
  });

  it('通用页（任务中心）保留专区切换与通用菜单，不渲染专区专属菜单', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, aistack: true, kg: true, aidevops: true },
      isLoading: false,
    });
    renderLayout(AppRoutes.DevTasks);

    expect(screen.getByText('tasks content')).toBeInTheDocument();
    expect(screen.getByTestId('data-submenu-tasks')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByTestId('data-submenu-team')).toBeInTheDocument();
    expect(screen.getByTestId('data-submenu-projects')).toBeInTheDocument();
    expect(screen.queryByTestId('dev-submenu-agents')).not.toBeInTheDocument();
    expect(screen.getByTestId('dev-zone-agents')).toBeInTheDocument();
  });
});
