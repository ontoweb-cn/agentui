// 模型管理 hooks 错误态与 401 诚实化(P1-a)
// docs/model-provider-empty-models-fix-design.md §8.2

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

jest.mock('@/services/llm-service', () => ({
  __esModule: true,
  default: {
    listProviders: jest.fn(),
    listAllAddedModels: jest.fn(),
    listDefaultModels: jest.fn(),
    addProvider: jest.fn(),
    addProviderInstance: jest.fn(),
    addInstanceModel: jest.fn(),
    editInstanceModel: jest.fn(),
    deleteProviderInstance: jest.fn(),
    updateModelStatus: jest.fn(),
    setDefaultModel: jest.fn(),
    showProviderInstance: jest.fn(),
    listProviderInstances: jest.fn(),
    listInstanceModels: jest.fn(),
    verifyProviderConnection: jest.fn(),
    listProviderModels: jest.fn(),
  },
}));

jest.mock('@/hooks/use-harness-capabilities', () => ({
  useIsCapabilityEnabled: jest.fn(() => true),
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

import message from '@/components/ui/message';
import llmService from '@/services/llm-service';
import {
  useFetchAllAddedModels,
  useFetchAvailableProviders,
  useListProviderModels,
  useSetDefaultModel,
} from '../use-llm-request';

const mockedMessage = message as unknown as {
  error: jest.Mock;
  success: jest.Mock;
};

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

describe('useFetchAvailableProviders 错误态', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('非零 code 信封抛错:isError 为真,data 保持 initialData []', async () => {
    (llmService.listProviders as jest.Mock).mockResolvedValue({
      data: { code: 401, data: null, message: '<Unauthorized>' },
    });

    const { result } = renderHook(() => useFetchAvailableProviders(), {
      wrapper: makeWrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toEqual([]);
  });

  it('code:0 信封正常返回 data,isError 为假', async () => {
    (llmService.listProviders as jest.Mock).mockResolvedValue({
      data: { code: 0, data: [{ name: 'Tongyi-Qianwen' }] },
    });

    const { result } = renderHook(() => useFetchAvailableProviders(), {
      wrapper: makeWrapper(),
    });

    await waitFor(() =>
      expect(result.current.data).toEqual([{ name: 'Tongyi-Qianwen' }]),
    );
    expect(result.current.isError).toBe(false);
  });
});

describe('useSetDefaultModel 401 诚实化', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('code:401 时弹 message.error 且 mutation 正常返回不抛异常', async () => {
    (llmService.setDefaultModel as jest.Mock).mockResolvedValue({
      data: { code: 401, data: null, message: 'upstream boom' },
    });

    const { result } = renderHook(() => useSetDefaultModel(), {
      wrapper: makeWrapper(),
    });

    let mutationResult: { code?: number } | undefined;
    await act(async () => {
      mutationResult = await result.current.setDefaultModel({
        model_provider: 'p',
        model_instance: 'i',
        model_type: 'chat',
        model_name: 'm',
      });
    });

    expect(mockedMessage.error).toHaveBeenCalledWith('upstream boom');
    expect(mutationResult?.code).toBe(401);
  });

  it('code:401 且无 message 时回退通用文案', async () => {
    (llmService.setDefaultModel as jest.Mock).mockResolvedValue({
      data: { code: 401, data: null },
    });

    const { result } = renderHook(() => useSetDefaultModel(), {
      wrapper: makeWrapper(),
    });

    await act(async () => {
      await result.current.setDefaultModel({
        model_provider: 'p',
        model_instance: 'i',
        model_type: 'chat',
        model_name: 'm',
      });
    });

    expect(mockedMessage.error).toHaveBeenCalledWith('message.401');
  });

  it('code:0 时弹 success,不触发 error', async () => {
    (llmService.setDefaultModel as jest.Mock).mockResolvedValue({
      data: { code: 0, data: null },
    });

    const { result } = renderHook(() => useSetDefaultModel(), {
      wrapper: makeWrapper(),
    });

    await act(async () => {
      await result.current.setDefaultModel({
        model_provider: 'p',
        model_instance: 'i',
        model_type: 'chat',
        model_name: 'm',
      });
    });

    expect(mockedMessage.success).toHaveBeenCalled();
    expect(mockedMessage.error).not.toHaveBeenCalled();
  });
});

describe('useFetchAllAddedModels 坏契约兜底(r33 回归钉)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('data 被 rag-go 包成 {models:[…]} 对象时(2026-12-12 生产事故原形),诚实回落空数组而非抛给下游 .filter', async () => {
    (llmService.listAllAddedModels as jest.Mock).mockResolvedValue({
      data: { code: 0, message: '', data: { models: [{ name: 'x' }] } },
    });

    const { result } = renderHook(() => useFetchAllAddedModels(), {
      wrapper: makeWrapper(),
    });

    await waitFor(() => expect(result.current.data).toEqual([]));
    expect(result.current.isError).toBe(false);
  });

  it('data 为非数组裸值(null)时同样回落空数组', async () => {
    (llmService.listAllAddedModels as jest.Mock).mockResolvedValue({
      data: { code: 0, data: null },
    });

    const { result } = renderHook(() => useFetchAllAddedModels(), {
      wrapper: makeWrapper(),
    });

    await waitFor(() => expect(result.current.data).toEqual([]));
  });

  it('正常裸数组契约原样透传', async () => {
    const models = [
      {
        name: 'm1',
        model_type: ['llm'],
        provider_name: 'p',
        instance_name: 'i',
      },
    ];
    (llmService.listAllAddedModels as jest.Mock).mockResolvedValue({
      data: { code: 0, data: models },
    });

    const { result } = renderHook(() => useFetchAllAddedModels(), {
      wrapper: makeWrapper(),
    });

    await waitFor(() => expect(result.current.data).toEqual(models));
    expect(result.current.isError).toBe(false);
  });
});

// R6-G3B3-2 hardening r1:凭据改走 POST body,不再进 URL query。
describe('useListProviderModels POST 契约', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('api_key/base_url 以 data(body)发送,不再使用 params(query)', async () => {
    (llmService.listProviderModels as jest.Mock).mockResolvedValue({
      data: { code: 0, data: [{ name: 'qwen3.6-27b', model_types: ['chat'] }] },
    });

    const { result } = renderHook(() => useListProviderModels(), {
      wrapper: makeWrapper(),
    });

    let res: any;
    await act(async () => {
      res = await result.current.listProviderModels({
        provider_name: 'GPUStack',
        api_key: 'sk-test',
        base_url: 'https://ai.wust.edu.cn/aistack/v1',
      } as any);
    });

    expect(res?.code).toBe(0);
    const axiosConfig = (llmService.listProviderModels as jest.Mock).mock
      .calls[0][0];
    expect(axiosConfig.data).toEqual({
      api_key: 'sk-test',
      base_url: 'https://ai.wust.edu.cn/aistack/v1',
    });
    expect(axiosConfig.params).toBeUndefined();
  });
});
