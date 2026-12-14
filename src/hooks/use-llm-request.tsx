import message from '@/components/ui/message';
import { ModelTypeToField } from '@/constants/llm';
import { useIsCapabilityEnabled } from '@/hooks/use-harness-capabilities';
import {
  IAddedModel,
  IAvailableProvider,
  IDefaultModel,
  IInstanceModel,
  IMyLlmValue,
  IProviderInstance,
} from '@/interfaces/database/llm';
import {
  IAddInstanceModelRequestBody,
  IAddProviderInstanceRequestBody,
  IAddProviderRequestBody,
  IDeleteProviderInstanceRequestBody,
  IEditInstanceModelRequestBody,
  IListAllModelsRequestParams,
  IListProviderModelsRequestBody,
  IListProvidersRequestParams,
  IModelInfo,
  ISetDefaultModelRequestBody,
  IUpdateModelStatusRequestBody,
} from '@/interfaces/request/llm';
import i18n from '@/locales/config';
import llmService from '@/services/llm-service';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { buildModelValue, parseModelValue } from '@/utils/llm-util';

export const enum LLMApiAction {
  AllModels = 'allModels',
  AvailableProviders = 'availableProviders',
  AddedProviders = 'addedProviders',
  AddProvider = 'addProvider',
  AddProviderInstance = 'addProviderInstance',
  VerifyProviderConnection = 'verifyProviderConnection',
  ListProviderModels = 'listProviderModels',
  AddInstanceModel = 'addInstanceModel',
  EditInstanceModel = 'editInstanceModel',
  DeleteProviderInstance = 'deleteProviderInstance',
  ListDefaultModels = 'listDefaultModels',
  SetDefaultModel = 'setDefaultModel',
}

export const LlmKeys = {
  availableProviders: () => [LLMApiAction.AvailableProviders] as const,
  addedProviders: () => [LLMApiAction.AddedProviders] as const,
  allModels: (modelType?: string) =>
    [LLMApiAction.AllModels, modelType] as const,
  providerInstances: (providerName: string) =>
    [LLMApiAction.AddedProviders, providerName, 'instances'] as const,
  providerInstance: (providerName: string, instanceName: string) =>
    [
      LLMApiAction.AddedProviders,
      providerName,
      instanceName,
      'instance',
    ] as const,
  instanceModels: (providerName: string, instanceName: string) =>
    [
      LLMApiAction.AddedProviders,
      providerName,
      instanceName,
      'models',
    ] as const,
  defaultModels: () => [LLMApiAction.ListDefaultModels] as const,
};

// ---------------------------------------------------------------------------
// 信封解包与 401 诚实化(P1-a,docs/model-provider-empty-models-fix-design.md §5)
// ---------------------------------------------------------------------------

/**
 * 解开 BFF/RAG 信封:非零 code 视为失败抛错,让 react-query 进入 isError。
 * 模型页据此渲染错误横幅;未消费 isError 的组件 data 仍为 initialData([]),
 * 渲染行为不变。
 */
function unwrapEnvelope<T>(res?: {
  code?: number;
  data?: T;
  message?: string;
}): T | undefined {
  if (!res || res.code !== 0) {
    throw new Error(
      res?.message || `request failed: ${res?.code ?? 'unknown'}`,
    );
  }
  return res.data;
}

/**
 * unwrapEnvelope 的数组约束版(泛型取元素类型):上游坏契约(r33 实证:rag-go 曾把
 * data 包成 {models:[…]} 对象)时诚实回落空数组,防下游 .filter/.some 崩成整页
 * ErrorBoundary。
 */
function unwrapEnvelopeList<T>(res?: {
  code?: number;
  data?: T[];
  message?: string;
}): T[] {
  const list = unwrapEnvelope<T[]>(res);
  return Array.isArray(list) ? list : [];
}

/**
 * 401 是 axios 拦截器在企业模式下唯一静默的失败码(request.ts 对企业 401
 * 跳过登出与提示),mutation 层必须自行提示,否则鉴权故障下保存/删除表现为
 * 假成功。其他非零码(业务错误、HTTP 403)由拦截器统一提示,此处不重复。
 */
function notifyUnauthorized(data?: { code?: number; message?: string }) {
  if (data?.code === 401) {
    message.error(data.message || i18n.t('message.401'));
  }
}

export const useFetchAvailableProviders = () => {
  // RAG 依赖:/providers 由 /proxy/v1 透传,无 intellect-rag 后端时跳过调用
  const modelManagement = useIsCapabilityEnabled('modelManagement');
  const {
    data,
    isFetching: loading,
    isError,
    error,
    refetch,
  } = useQuery<IAvailableProvider[]>({
    queryKey: LlmKeys.availableProviders(),
    initialData: [],
    gcTime: 0,
    enabled: modelManagement,
    queryFn: async () => {
      const params: IListProvidersRequestParams = { available: true };
      const { data } = await llmService.listProviders({ params }, true);

      return unwrapEnvelopeList<IAvailableProvider>(data);
    },
  });

  return { data, loading, isError, error, refetch };
};

export const useFetchAddedProviders = () => {
  const modelManagement = useIsCapabilityEnabled('modelManagement');
  const {
    data,
    isFetching: loading,
    isError,
    refetch,
  } = useQuery<IAvailableProvider[]>({
    queryKey: LlmKeys.addedProviders(),
    initialData: [],
    gcTime: 0,
    enabled: modelManagement,
    queryFn: async () => {
      const { data } = await llmService.listProviders({ params: {} }, true);

      return unwrapEnvelopeList<IAvailableProvider>(data);
    },
  });

  return { data, loading, isError, refetch };
};

export const useFetchAllAddedModels = (modelType?: string) => {
  // RAG 依赖:/models 由 /proxy/v1 透传(聊天页模型选择器/ChatSettings 数据源),
  // 无 intellect-rag 后端时跳过调用
  const modelManagement = useIsCapabilityEnabled('modelManagement');
  const {
    data,
    isFetching: loading,
    isError,
    error,
    refetch,
  } = useQuery<IAddedModel[]>({
    queryKey: LlmKeys.allModels(modelType),
    initialData: [],
    gcTime: 0,
    enabled: modelManagement,
    queryFn: async () => {
      const params: IListAllModelsRequestParams = {};
      if (modelType) {
        params.type = modelType;
      }
      const { data } = await llmService.listAllAddedModels({ params }, true);

      return unwrapEnvelopeList<IAddedModel>(data);
    },
  });

  return { data, loading, isError, error, refetch };
};

export function useFindLlmByUuid() {
  const { data: models } = useFetchAllAddedModels();

  return (uuid: string) => {
    const parsed = parseModelValue(uuid);
    if (parsed) {
      return models.find(
        (m) =>
          m.name === parsed.model_name &&
          m.instance_name === parsed.model_instance &&
          m.provider_name === parsed.model_provider,
      );
    }
    return undefined;
  };
}

export const useFetchProviderInstances = (providerName: string) => {
  const {
    data,
    isFetching: loading,
    isError,
    refetch,
  } = useQuery<IProviderInstance[]>({
    queryKey: LlmKeys.providerInstances(providerName),
    initialData: [],
    gcTime: 0,
    enabled: !!providerName,
    queryFn: async () => {
      const { data } = await llmService.listProviderInstances(
        { provider_name: providerName },
        true,
      );
      return unwrapEnvelopeList<IProviderInstance>(data);
    },
  });

  return { data, loading, isError, refetch };
};

/**
 * Fetch full details of a single provider instance (used in viewMode to
 * retrieve fields like `baseUrl` that the list endpoint does not return).
 * Disabled by default; call from an event handler (e.g. onClick) and
 * rely on the returned `refetch` to actually trigger the request.
 */
export const useFetchProviderInstance = (
  providerName: string,
  instanceName: string,
) => {
  return useQuery<IProviderInstance>({
    queryKey: LlmKeys.providerInstance(providerName, instanceName),
    initialData: undefined as unknown as IProviderInstance,
    gcTime: 0,
    enabled: false,
    queryFn: async () => {
      const { data } = await llmService.showProviderInstance(
        { provider_name: providerName, instance_name: instanceName },
        true,
      );
      return (unwrapEnvelope<IProviderInstance>(data) ??
        {}) as IProviderInstance;
    },
  });
};

export const useFetchInstanceModels = (
  providerName: string,
  instanceName: string,
) => {
  const {
    data,
    isFetching: loading,
    isError,
    refetch,
  } = useQuery<IInstanceModel[]>({
    queryKey: LlmKeys.instanceModels(providerName, instanceName),
    initialData: [],
    gcTime: 0,
    enabled: !!providerName && !!instanceName,
    queryFn: async () => {
      const { data } = await llmService.listInstanceModels(
        { provider_name: providerName, instance_name: instanceName },
        true,
      );
      return unwrapEnvelopeList<IInstanceModel>(data);
    },
  });

  return { data, loading, isError, refetch };
};

export type LlmItem = { name: string; logo: string } & IMyLlmValue;

export const useAddProvider = () => {
  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [LLMApiAction.AddProvider],
    mutationFn: async (params: IAddProviderRequestBody) => {
      try {
        const { data: listRes } = await llmService.listProviders(
          { params: {} },
          true,
        );
        const isProviderAdded = listRes?.data?.some(
          (p: IAvailableProvider) => p.name === params.provider_name,
        );
        if (isProviderAdded) {
          return { code: 0, data: null };
        }
      } catch {
        // ignore list failure and proceed to add
      }
      const { data } = await llmService.addProvider(params);
      notifyUnauthorized(data);
      return data;
    },
  });

  return { data, loading, addProvider: mutateAsync };
};

export const useAddProviderInstance = () => {
  const { addProvider } = useAddProvider();
  const queryClient = useQueryClient();
  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [LLMApiAction.AddProviderInstance],
    mutationFn: async (
      params: IAddProviderInstanceRequestBody & { verify?: boolean },
    ) => {
      try {
        await addProvider({ provider_name: params.llm_factory });

        const { data: instancesRes } = await llmService.listProviderInstances(
          { provider_name: params.llm_factory },
          true,
        );
        const instanceExists = instancesRes?.data?.some(
          (i: IProviderInstance) => i.instance_name === params.instance_name,
        );
        if (instanceExists && !params.verify) {
          return { code: 0, data: null };
        }
      } catch {
        // ignore list failure and proceed to add
      }

      const { data } = await llmService.addProviderInstance(params);
      notifyUnauthorized(data);
      if (data?.code === 0 && !params.verify) {
        queryClient.invalidateQueries({
          queryKey: LlmKeys.addedProviders(),
        });
        queryClient.invalidateQueries({
          queryKey: LlmKeys.allModels(),
        });
      }
      return data;
    },
  });

  return { data, loading, addProviderInstance: mutateAsync };
};

export const useVerifyProviderConnection = () => {
  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [LLMApiAction.VerifyProviderConnection],
    mutationFn: async (params: {
      provider_name: string;
      api_key: string;
      base_url?: string;
      region?: string;
      model_info?: IModelInfo[];
    }) => {
      const { data } = await llmService.verifyProviderConnection(params);
      return data;
    },
  });

  return { data, loading, verifyProviderConnection: mutateAsync };
};

export const useListProviderModels = () => {
  const { isPending: loading, mutateAsync } = useMutation({
    mutationKey: [LLMApiAction.ListProviderModels],
    mutationFn: async (params: IListProviderModelsRequestBody) => {
      const { provider_name, api_key, base_url } = params;
      // POST /api/v1/providers/<provider_name>/models — credentials travel in
      // the body, not the URL query (request access logs pick up URLs). The
      // backend keeps the GET+query contract for compatibility but marks it
      // deprecated (R6-G3B3-2 hardening r1). api_key is expected as a string;
      // values in {} object form must be JSON-stringified before being sent.
      const body: Record<string, string> = {};
      if (api_key) {
        body.api_key =
          typeof api_key === 'string' ? api_key : JSON.stringify(api_key);
      }
      if (base_url) {
        body.base_url = base_url;
      }
      const { data } = await llmService.listProviderModels(
        { provider_name, data: body },
        true,
      );
      return data;
    },
  });

  return { loading, listProviderModels: mutateAsync };
};

export const useAddInstanceModel = () => {
  const queryClient = useQueryClient();
  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [LLMApiAction.AddInstanceModel],
    mutationFn: async (
      params: {
        provider_name: string;
        instance_name: string;
      } & IAddInstanceModelRequestBody,
    ) => {
      const { data } = await llmService.addInstanceModel(params);
      notifyUnauthorized(data);
      if (data?.code === 0) {
        queryClient.invalidateQueries({
          queryKey: LlmKeys.addedProviders(),
        });
        queryClient.invalidateQueries({
          queryKey: LlmKeys.allModels(),
        });
      }
      return data;
    },
  });

  return { data, loading, addInstanceModel: mutateAsync };
};

export const useEditInstanceModel = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [LLMApiAction.EditInstanceModel],
    mutationFn: async (
      params: {
        provider_name: string;
        instance_name: string;
      } & IEditInstanceModelRequestBody,
    ) => {
      const { data } = await llmService.editInstanceModel(params);
      notifyUnauthorized(data);
      if (data?.code === 0) {
        message.success(t('message.modified'));
        queryClient.invalidateQueries({
          queryKey: LlmKeys.instanceModels(
            params.provider_name,
            params.instance_name,
          ),
        });
        queryClient.invalidateQueries({
          queryKey: LlmKeys.allModels(),
        });
        queryClient.invalidateQueries({
          queryKey: LlmKeys.defaultModels(),
        });
      }
      return data;
    },
  });

  return { data, loading, editInstanceModel: mutateAsync };
};

export const useDeleteProviderInstance = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: [LLMApiAction.DeleteProviderInstance],
    mutationFn: async (params: IDeleteProviderInstanceRequestBody) => {
      const { data } = await llmService.deleteProviderInstance(params);
      notifyUnauthorized(data);
      if (data?.code === 0) {
        queryClient.invalidateQueries({
          queryKey: LlmKeys.addedProviders(),
          exact: true,
        });
        queryClient.invalidateQueries({
          queryKey: LlmKeys.providerInstances(params.provider_name),
        });
        queryClient.invalidateQueries({
          queryKey: LlmKeys.allModels(),
        });
        queryClient.invalidateQueries({
          queryKey: LlmKeys.defaultModels(),
        });

        message.success(t('message.deleted'));
      }
      return data;
    },
  });

  return { data, loading, deleteProviderInstance: mutateAsync };
};

export const useUpdateModelStatus = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const { isPending: loading, mutateAsync } = useMutation({
    mutationKey: [LLMApiAction.AddedProviders, 'updateModelStatus'],
    mutationFn: async (params: IUpdateModelStatusRequestBody) => {
      const { data } = await llmService.updateModelStatus(params);
      notifyUnauthorized(data);
      if (data?.code === 0) {
        message.success(t('message.modified'));
        queryClient.invalidateQueries({
          queryKey: LlmKeys.defaultModels(),
        });
        queryClient.invalidateQueries({
          queryKey: LlmKeys.instanceModels(
            params.provider_name,
            params.instance_name,
          ),
        });
      }
      return data;
    },
  });

  return { loading, updateModelStatus: mutateAsync };
};

export const useFetchDefaultModels = () => {
  const modelManagement = useIsCapabilityEnabled('modelManagement');
  const {
    data,
    isFetching: loading,
    isError,
    error,
    refetch,
  } = useQuery<IDefaultModel[]>({
    queryKey: LlmKeys.defaultModels(),
    initialData: [],
    gcTime: 0,
    enabled: modelManagement,
    queryFn: async () => {
      const { data } = await llmService.listDefaultModels({}, true);
      return (unwrapEnvelope<{ models?: IDefaultModel[] }>(data)?.models ??
        []) as IDefaultModel[];
    },
  });

  return { data, loading, isError, error, refetch };
};

export const useFetchDefaultModelDictionary = () => {
  const { data: defaultModels } = useFetchDefaultModels();

  const result = useMemo(() => {
    const dict: Record<string, string> = {};
    Object.entries(ModelTypeToField).forEach(([key, field]) => {
      const model = defaultModels.find((m) => m.model_type === key);
      dict[field] = model && model.enable ? buildModelValue(model) : '';
    });
    return dict;
  }, [defaultModels]);

  return result;
};

export const useSetDefaultModel = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  const { isPending: loading, mutateAsync } = useMutation({
    mutationKey: [LLMApiAction.SetDefaultModel],
    mutationFn: async (params: ISetDefaultModelRequestBody) => {
      const { data } = await llmService.setDefaultModel(params);
      notifyUnauthorized(data);
      if (data?.code === 0) {
        message.success(t('message.modified'));
        queryClient.invalidateQueries({
          queryKey: LlmKeys.defaultModels(),
        });
      }
      return data;
    },
  });

  return { loading, setDefaultModel: mutateAsync };
};
