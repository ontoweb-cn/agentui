// 「开发」两栏壳：智能体组常驻，机器学习/知识图谱/数据按能力单独门控。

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

function renderLayout(initialEntry: string = AppRoutes.Data) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path={AppRoutes.Data} element={<DataLayout />}>
          <Route index element={<div>data index</div>} />
          <Route path="media/datasets" element={<div>datasets content</div>} />
          <Route path="annotations" element={<div>annotations content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('DataLayout（开发）', () => {
  beforeEach(() => {
    mockFeatures.mockReturnValue({ features: ALL_OFF, isLoading: false });
  });

  it('能力全关时只保留常驻的智能体组，且无选中项', () => {
    renderLayout(AppRoutes.DataMediaDatasets);

    expect(screen.getByTestId('dev-submenu-agents')).toBeInTheDocument();
    expect(
      screen.getByTestId('dev-submenu-agent-templates'),
    ).toBeInTheDocument();
    expect(screen.getByText('datasets content')).toBeInTheDocument();
    expect(screen.getByTestId('dev-submenu-agents')).not.toHaveAttribute(
      'aria-current',
    );
    expect(
      screen.queryByTestId('dev-submenu-fine-tuning'),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('dev-submenu-kg')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('data-submenu-datasets'),
    ).not.toBeInTheDocument();
  });

  it('aistack 开启时追加机器学习组', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, aistack: true },
      isLoading: false,
    });
    renderLayout(AppRoutes.DataMediaDatasets);

    expect(screen.getByTestId('dev-submenu-fine-tuning')).toBeInTheDocument();
    expect(screen.getByTestId('dev-submenu-evaluation')).toBeInTheDocument();
    // 微调为 aidevops 外链，新窗口打开
    const fineTune = screen.getByTestId('dev-submenu-fine-tuning');
    expect(fineTune).toHaveAttribute(
      'href',
      '/devops/frontend/train/model_finetune_group/portal_finetune',
    );
    expect(fineTune).toHaveAttribute('target', '_blank');
    expect(screen.getAllByText('header.machineLearning')).toHaveLength(1);
    expect(screen.queryByTestId('dev-submenu-kg')).not.toBeInTheDocument();
  });

  it('kg 开启时追加知识图谱组', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, kg: true },
      isLoading: false,
    });
    renderLayout(AppRoutes.DataMediaDatasets);

    expect(screen.getByTestId('dev-submenu-kg')).toBeInTheDocument();
    expect(screen.getAllByText('header.kg')).toHaveLength(2);
    expect(
      screen.queryByTestId('dev-submenu-fine-tuning'),
    ).not.toBeInTheDocument();
  });

  it('aidevops 开启时追加数据组，组标题每组只渲染一次', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, aidevops: true },
      isLoading: false,
    });
    renderLayout(AppRoutes.DataMediaDatasets);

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
    // 分组标题「数据」只出现在组首，不会随子项重复
    expect(screen.getAllByText('header.data')).toHaveLength(1);
    expect(
      screen.queryByTestId('dev-submenu-fine-tuning'),
    ).not.toBeInTheDocument();
  });

  it('数据组按路径最长前缀高亮当前子菜单', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, aidevops: true },
      isLoading: false,
    });
    renderLayout(AppRoutes.DataAnnotations);

    expect(screen.getByText('annotations content')).toBeInTheDocument();
    expect(
      screen.getByTestId('data-submenu-data-annotations'),
    ).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('data-submenu-datasets')).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('能力检查中显示占位文案，不渲染侧栏', () => {
    mockFeatures.mockReturnValue({ features: undefined, isLoading: true });
    renderLayout();

    expect(screen.getByText('正在检查开发能力…')).toBeInTheDocument();
    expect(screen.queryByTestId('dev-submenu-agents')).not.toBeInTheDocument();
  });
});
