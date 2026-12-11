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
          <Route
            path="agents/templates"
            element={<div>templates content</div>}
          />
          <Route path="ml/evaluation" element={<div>evaluation content</div>} />
          <Route path="kg" element={<div>kg content</div>} />
          <Route path="tasks" element={<div>tasks content</div>} />
          <Route path="team" element={<div>team content</div>} />
          <Route path="projects" element={<div>projects content</div>} />
          <Route
            path="projects/:id"
            element={<div>project detail content</div>}
          />
          <Route
            path="data/media/datasets"
            element={<div>datasets content</div>}
          />
          <Route
            path="data/metadata/tables"
            element={<div>tables content</div>}
          />
          <Route
            path="data/annotations"
            element={<div>annotations content</div>}
          />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

/** 侧栏项文案序列（分组标题只挂在组内首项上），用于断言分组与顺序。 */
const sidebarItems = () =>
  Array.from(document.querySelectorAll('nav li')).map((li) => li.textContent);

describe('DataLayout（开发）', () => {
  beforeEach(() => {
    mockFeatures.mockReturnValue({ features: ALL_OFF, isLoading: false });
  });

  it('/dev 首页只列专区入口，不渲染子菜单', () => {
    renderLayout(AppRoutes.Dev);

    expect(screen.getByText('dev landing')).toBeInTheDocument();
    // 智能体、开发管理常驻；其余能力关闭时不显示
    expect(screen.getByTestId('dev-zone-agents')).toBeInTheDocument();
    expect(screen.getByTestId('dev-zone-manage')).toBeInTheDocument();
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
    expect(
      screen.getByTestId('dev-submenu-agent-templates'),
    ).toBeInTheDocument();
    // 其他专区的子菜单不再出现，只在切换列表中保留专区入口
    expect(screen.queryByTestId('dev-submenu-kg')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('data-submenu-datasets'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('dev-submenu-evaluation'),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('dev-zone-kg')).toBeInTheDocument();
    expect(screen.getByTestId('dev-zone-data')).toBeInTheDocument();
    // 开发管理分组固定在侧栏底部，不再出现在切换列表（避免同一入口重复）
    expect(screen.getByTestId('data-submenu-projects')).toBeInTheDocument();
    expect(screen.queryByTestId('dev-zone-manage')).not.toBeInTheDocument();
  });

  it('智能体模板属于智能体专区且高亮', () => {
    renderLayout(AppRoutes.DevAgentTemplates);

    expect(screen.getByText('templates content')).toBeInTheDocument();
    expect(screen.getByTestId('dev-submenu-agent-templates')).toHaveAttribute(
      'aria-current',
      'page',
    );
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
    expect(screen.getByTestId('data-submenu-data-annotations')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.queryByTestId('dev-submenu-kg')).not.toBeInTheDocument();
  });

  it('数据专区子菜单按「元数据」「媒体数据」两个二级分组依次排列', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, aidevops: true },
      isLoading: false,
    });
    renderLayout(AppRoutes.DevDataMetadataTables);

    expect(sidebarItems()).toEqual([
      // 切换专区：智能体常驻，其余专区能力关闭时不出现
      'data.zones.switchdata.landing.agents',
      // 元数据：库表 / 指标 / 维表
      'header.metadataheader.tables',
      'header.metrics',
      'header.dimensions',
      // 媒体数据：数据集 / 数据标注 / 标注管理
      'header.mediaDataheader.datasets',
      'header.dataAnnotations',
      'header.multiAnnotations',
      // 底部常驻分组：开发管理（团队管理 / 项目管理 / 任务中心）
      'data.zones.managedata.submenu.teamdata.submenu.pending',
      'data.submenu.projects',
      'data.submenu.tasksCenter',
    ]);
    expect(screen.getByTestId('data-submenu-tables')).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('数据集页高亮「媒体数据 › 数据集」', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, aidevops: true },
      isLoading: false,
    });
    renderLayout(AppRoutes.DevDataMediaDatasets);

    expect(screen.getByText('datasets content')).toBeInTheDocument();
    expect(screen.getByTestId('data-submenu-datasets')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByText('header.mediaData')).toBeInTheDocument();
  });

  it('能力检查中显示占位文案，不渲染侧栏', () => {
    mockFeatures.mockReturnValue({ features: undefined, isLoading: true });
    renderLayout();

    expect(screen.getByText('data.checking')).toBeInTheDocument();
    expect(screen.queryByTestId('dev-zone-agents')).not.toBeInTheDocument();
  });

  it('任一专区底部都常驻「开发管理」分组，且不在切换列表里重复', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, aistack: true, kg: true, aidevops: true },
      isLoading: false,
    });

    const pinnedTail = [
      // 开发管理：团队管理 / 项目管理 / 任务中心
      'data.zones.managedata.submenu.teamdata.submenu.pending',
      'data.submenu.projects',
      'data.submenu.tasksCenter',
    ];

    for (const entry of [
      AppRoutes.DevAgents,
      AppRoutes.DevMlEvaluation,
      AppRoutes.DevKg,
      AppRoutes.DevDataAnnotations,
    ]) {
      const { unmount } = renderLayout(entry);
      expect(sidebarItems().slice(-pinnedTail.length)).toEqual(pinnedTail);
      // 分组标题只出现一次
      expect(screen.getAllByText('data.zones.manage')).toHaveLength(1);
      expect(screen.queryByTestId('dev-zone-manage')).not.toBeInTheDocument();
      unmount();
    }
  });

  it('其余专区能力全关时，智能体专区底部仍保留「开发管理」分组', () => {
    renderLayout(AppRoutes.DevAgents);

    expect(screen.getByText('agents content')).toBeInTheDocument();
    // 当前专区的入口不出现在切换列表；其余专区能力关闭时也不出现
    expect(screen.queryByTestId('dev-zone-agents')).not.toBeInTheDocument();
    expect(screen.queryByTestId('dev-zone-ml')).not.toBeInTheDocument();
    expect(screen.queryByTestId('dev-zone-kg')).not.toBeInTheDocument();
    expect(screen.queryByTestId('dev-zone-data')).not.toBeInTheDocument();
    expect(screen.getByText('data.zones.manage')).toBeInTheDocument();
    expect(screen.getByTestId('data-submenu-projects')).toBeInTheDocument();
  });

  it('开发管理专区列出团队管理 / 项目管理 / 任务中心，并按路径高亮', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, aistack: true, kg: true, aidevops: true },
      isLoading: false,
    });
    const { unmount } = renderLayout(AppRoutes.DevTasks);

    expect(screen.getByText('tasks content')).toBeInTheDocument();
    expect(screen.getByText('data.landing.manage')).toBeInTheDocument();
    // 开发管理是当前专区：菜单只显示一次，不再作为常驻分组重复
    expect(screen.getAllByTestId('data-submenu-tasks')).toHaveLength(1);
    expect(sidebarItems()).toEqual([
      // 切换专区：开发管理是当前专区，不出现在切换列表
      'data.zones.switchdata.landing.agents',
      'data.landing.ml',
      'data.landing.kg',
      'data.landing.data',
      // 开发管理专区：团队管理 / 项目管理 / 任务中心
      'data.zones.managedata.submenu.teamdata.submenu.pending',
      'data.submenu.projects',
      'data.submenu.tasksCenter',
    ]);
    unmount();

    for (const entry of [
      [AppRoutes.DevTeam, 'data-submenu-team'],
      [AppRoutes.DevProjects, 'data-submenu-projects'],
      [`${AppRoutes.DevProjects}/7`, 'data-submenu-projects'],
    ] as const) {
      const rendered = renderLayout(entry[0]);
      expect(screen.getByTestId('data-submenu-tasks')).toBeInTheDocument();
      expect(screen.getByTestId(entry[1])).toHaveAttribute(
        'aria-current',
        'page',
      );
      expect(screen.queryByTestId('dev-zone-manage')).not.toBeInTheDocument();
      rendered.unmount();
    }
  });
});
