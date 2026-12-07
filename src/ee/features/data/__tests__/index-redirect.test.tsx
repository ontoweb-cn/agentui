// `/data` 落点：按能力选第一个可用专区，能力全关时停在空态。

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

import DataIndexRedirect from '../index-redirect';

const ALL_OFF = { aistack: false, kg: false, aidevops: false };

function renderRedirect() {
  return render(
    <MemoryRouter initialEntries={[AppRoutes.Data]}>
      <Routes>
        <Route path={AppRoutes.Data} element={<DataIndexRedirect />} />
        <Route
          path={AppRoutes.DataMediaDatasets}
          element={<div>datasets content</div>}
        />
        <Route
          path={AppRoutes.ModelsFineTuning}
          element={<div>fine tuning content</div>}
        />
        <Route path={AppRoutes.KnowledgeKg} element={<div>kg content</div>} />
        <Route path={AppRoutes.TasksAgent} element={<div>agents content</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('DataIndexRedirect', () => {
  it('aidevops 可用时落到数据集页', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, aidevops: true },
      isLoading: false,
    });
    renderRedirect();

    expect(screen.getByText('datasets content')).toBeInTheDocument();
  });

  it('仅 aistack 可用时落到模型微调', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, aistack: true },
      isLoading: false,
    });
    renderRedirect();

    expect(screen.getByText('fine tuning content')).toBeInTheDocument();
  });

  it('仅 kg 可用时落到知识图谱', () => {
    mockFeatures.mockReturnValue({
      features: { ...ALL_OFF, kg: true },
      isLoading: false,
    });
    renderRedirect();

    expect(screen.getByText('kg content')).toBeInTheDocument();
  });

  it('能力全关（或 features 缺失）时停在空态，不跳任务页也不落数据集页', () => {
    mockFeatures.mockReturnValue({ features: ALL_OFF, isLoading: false });
    renderRedirect();

    expect(screen.getByTestId('data-landing')).toBeInTheDocument();
    expect(
      screen.getByTestId('data-landing-agents'),
    ).toHaveAttribute('href', AppRoutes.TasksAgent);
    expect(screen.queryByText('agents content')).not.toBeInTheDocument();
    expect(screen.queryByText('datasets content')).not.toBeInTheDocument();
  });
});
