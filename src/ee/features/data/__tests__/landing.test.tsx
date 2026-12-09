// 「开发」首页：专区入口卡片，按能力显示；不再自动跳转到其他路由。

import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const mockFeatures = jest.fn();
jest.mock('@/hooks/use-feature-flags', () => ({
  useFeatureFlags: () => mockFeatures(),
}));

import { Routes as AppRoutes } from '@/constants/routes';

import DataLanding from '../landing';

const ALL_OFF = { aistack: false, kg: false, aidevops: false };

function renderLanding() {
  return render(
    <MemoryRouter>
      <DataLanding />
    </MemoryRouter>,
  );
}

describe('DataLanding', () => {
  it('智能体与开发管理常驻；能力全关时不渲染其他专区', () => {
    mockFeatures.mockReturnValue({ features: ALL_OFF, isLoading: false });
    renderLanding();

    expect(screen.getByTestId('data-zone-agents')).toHaveAttribute(
      'href',
      AppRoutes.DevAgents,
    );
    // 开发管理入口落到首个可用页「项目管理」
    expect(screen.getByTestId('data-zone-manage')).toHaveAttribute(
      'href',
      AppRoutes.DevProjects,
    );
    expect(screen.queryByTestId('data-zone-ml')).not.toBeInTheDocument();
    expect(screen.queryByTestId('data-zone-kg')).not.toBeInTheDocument();
    expect(screen.queryByTestId('data-zone-data')).not.toBeInTheDocument();
  });

  it('aistack 开启时追加深度学习专区，指向评估任务', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, aistack: true },
      isLoading: false,
    });
    renderLanding();

    expect(screen.getByTestId('data-zone-ml')).toHaveAttribute(
      'href',
      AppRoutes.DevMlEvaluation,
    );
    expect(screen.queryByTestId('data-zone-kg')).not.toBeInTheDocument();
  });

  it('kg 开启时追加知识图谱专区', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, kg: true },
      isLoading: false,
    });
    renderLanding();

    expect(screen.getByTestId('data-zone-kg')).toHaveAttribute(
      'href',
      AppRoutes.DevKg,
    );
  });

  it('aidevops 开启时追加数据专区，指向数据集', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, aidevops: true },
      isLoading: false,
    });
    renderLanding();

    expect(screen.getByTestId('data-zone-data')).toHaveAttribute(
      'href',
      AppRoutes.DevDataMediaDatasets,
    );
  });

  it('能力全开时五个专区都渲染，开发管理排在最后', () => {
    mockFeatures.mockReturnValue({
      features: { aistack: true, kg: true, aidevops: true },
      isLoading: false,
    });
    renderLanding();

    const cardIds = Array.from(
      document.querySelectorAll('[data-testid^="data-zone-"]'),
      (card) => card.getAttribute('data-testid'),
    );
    expect(cardIds).toEqual([
      'data-zone-agents',
      'data-zone-ml',
      'data-zone-kg',
      'data-zone-data',
      'data-zone-manage',
    ]);
  });
});
