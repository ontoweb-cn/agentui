// useFetchMemoryList 坏契约兜底(2026-12-13 python 面挂死回归钉):上游不可用时
// memory_list 可能缺失/非数组,渲染层 .map/.filter 不应炸成整页 ErrorBoundary。
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

jest.mock('@/services/memory-service', () => ({
  __esModule: true,
  default: {
    getMemoryList: jest.fn(),
  },
  updateMemoryById: jest.fn(),
}));
jest.mock('@/hooks/use-harness-capabilities', () => ({
  useIsCapabilityEnabled: jest.fn(() => true),
}));
jest.mock('@/components/list-filter-bar/use-handle-filter-submit', () => ({
  useHandleFilterSubmit: jest.fn(() => ({
    filterValue: {},
    handleFilterSubmit: jest.fn(),
  })),
}));
jest.mock('@/hooks/logic-hooks', () => ({
  useHandleSearchChange: jest.fn(() => ({
    handleInputChange: jest.fn(),
    searchString: '',
    pagination: { current: 1, size: 10 },
    setPagination: jest.fn(),
  })),
}));
jest.mock('@/hooks/common-hooks', () => ({
  useSetModalState: jest.fn(() => ({
    visible: false,
    showModal: jest.fn(),
    hideModal: jest.fn(),
  })),
}));
jest.mock('@/components/ui/message', () => ({
  __esModule: true,
  default: { error: jest.fn(), success: jest.fn() },
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('@/locales/config', () => ({
  __esModule: true,
  default: { t: (key: string) => key },
  DEFAULT_LANGUAGE_CODE: 'English',
  supportedLanguages: [],
}));
jest.mock('react-router', () => ({
  useParams: () => ({}),
  useSearchParams: () => [{ get: () => null }, jest.fn()],
}));

import memoryService from '@/services/memory-service';
import { useFetchMemoryList } from '../hooks';

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function QueryWrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

describe('useFetchMemoryList 坏契约兜底', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('memory_list 缺失(data:null)时归一成空数组', async () => {
    (memoryService.getMemoryList as jest.Mock).mockResolvedValue({
      data: { code: 0, message: '', data: null },
    });

    const { result } = renderHook(() => useFetchMemoryList(), {
      wrapper: makeWrapper(),
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.data?.data.memory_list).toEqual([]);
  });

  it('memory_list 为非数组对象时归一成空数组', async () => {
    (memoryService.getMemoryList as jest.Mock).mockResolvedValue({
      data: { code: 0, message: '', data: { memory_list: { 0: {} } } },
    });

    const { result } = renderHook(() => useFetchMemoryList(), {
      wrapper: makeWrapper(),
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.data?.data.memory_list).toEqual([]);
  });

  it('正常数组契约原样透传,其余信封字段保留', async () => {
    const list = [{ id: 'm1', name: 'mem-one' }];
    (memoryService.getMemoryList as jest.Mock).mockResolvedValue({
      data: {
        code: 0,
        message: '',
        data: { memory_list: list, total_count: 1 },
      },
    });

    const { result } = renderHook(() => useFetchMemoryList(), {
      wrapper: makeWrapper(),
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.data?.data.memory_list).toEqual(list);
    expect(result.current.data?.data.total_count).toBe(1);
  });
});
