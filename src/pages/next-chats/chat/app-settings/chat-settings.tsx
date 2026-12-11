import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { ScrollArea } from '@/components/ui/scroll-area';
import { DatasetMetadata } from '@/constants/chat';
import { useFetchAllAgentList } from '@/hooks/use-agent-request';
import { useFetchChat, useUpdateChat } from '@/hooks/use-chat-request';
import { useFindLlmByUuid } from '@/hooks/use-llm-request';
import { cn } from '@/lib/utils';
import {
  removeUselessFieldsFromValues,
  setLLMSettingEnabledValues,
} from '@/utils/form';
import { zodResolver } from '@hookform/resolvers/zod';
import { isEmpty, omit } from 'lodash';
import { LucidePanelRightClose } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { z } from 'zod';
import { getWebSearchProvider } from '../web-search-api-key';
import ChatBasicSetting from './chat-basic-settings';
import { ChatPromptEngine } from './chat-prompt-engine';
import { RelatedFlowSelector, toFlowCandidates } from './related-flow-selector';
import { SavingButton } from './saving-button';
import { useChatSettingSchema } from './use-chat-setting-schema';
import { useRevealSubmitErrors } from './use-reveal-submit-errors';

// 开合状态由页面层(chat/index.tsx)持有,齿轮 toggle 常驻 CardHeader
type ChatSettingsProps = { visible: boolean; switchVisible: () => void };

export function ChatSettings({ visible, switchVisible }: ChatSettingsProps) {
  const { data } = useFetchChat();
  const formSchema = useChatSettingSchema(
    data.web_search_configured_providers ?? [],
  );
  const { updateChat, loading } = useUpdateChat();
  const findLlmByUuid = useFindLlmByUuid();
  const { id } = useParams();
  const { t } = useTranslation();

  // T2.8:无效提交时展开全部折叠分区并滚动到首个错误字段(上游模式)。
  const {
    formContainerRef,
    handleInvalidSubmit,
    advancedSettingOpen,
    onAdvancedSettingOpenChange,
  } = useRevealSubmitErrors();

  type FormSchemaType = z.infer<typeof formSchema>;

  const form = useForm<FormSchemaType>({
    resolver: zodResolver(formSchema),
    shouldUnregister: false,
    defaultValues: {
      name: '',
      icon: '',
      description: '',
      relatedFlowId: '',
      dataset_ids: [],
      prompt_config: {
        quote: true,
        keyword: false,
        tts: false,
        use_kg: false,
        refine_multiturn: true,
        system: '',
        parameters: [],
        reasoning: false,
        cross_languages: [],
        toc_enhance: false,
        reference_metadata: {
          include: false,
          fields: undefined,
        },
      },
      top_n: 8,
      similarity_threshold: 0.2,
      vector_similarity_weight: 0.2,
      top_k: 1024,
      meta_data_filter: {
        method: DatasetMetadata.Disabled,
        manual: [],
      },
    },
  });

  // G12 关联对话流（#144）：候选 = 对话型应用；值由表单顶层字段 relatedFlowId 承载
  // （schema 已声明该键，不会被 strip）。提交时并入 prompt_config.relatedFlowId。
  const { data: flowRows, loading: flowLoading } = useFetchAllAgentList();
  const flowCandidates = useMemo(
    () =>
      toFlowCandidates(
        (flowRows ?? []) as Parameters<typeof toFlowCandidates>[0],
      ),
    [flowRows],
  );
  const relatedFlowId = form.watch('relatedFlowId') ?? '';
  // 编辑已有应用时回填
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current) return;
    const pc = (
      data as { prompt_config?: { relatedFlowId?: string } } | undefined
    )?.prompt_config;
    if (pc) {
      hydratedRef.current = true;
      if (pc.relatedFlowId) {
        form.setValue('relatedFlowId', pc.relatedFlowId, {
          shouldDirty: false,
        });
      }
    }
  }, [data, form]);

  async function onSubmit(values: FormSchemaType) {
    const nextValues: Record<string, any> = removeUselessFieldsFromValues(
      values,
      'llm_setting.',
    );
    // G12：把关联对话流并入提交载荷（空串表示清除关联）
    if (nextValues?.prompt_config) {
      nextValues.prompt_config.relatedFlowId =
        values.relatedFlowId || undefined;
    }
    // 顶层字段不属于后端契约，剔除（已并入 prompt_config）
    delete nextValues.relatedFlowId;
    const referenceMetadata = nextValues?.prompt_config?.reference_metadata;
    if (
      referenceMetadata &&
      Array.isArray(referenceMetadata.fields) &&
      referenceMetadata.fields.length === 0
    ) {
      referenceMetadata.fields = undefined;
    }

    // Add model_type to llm_setting based on the selected llm_id
    if (nextValues.llm_id) {
      nextValues.llm_setting = {
        ...nextValues.llm_setting,
        model_type: findLlmByUuid(nextValues.llm_id)?.model_type || 'chat',
      };
    }

    // await 避免 mutateAsync 拒绝时出现未处理的 Promise rejection;
    // 失败 toast 由 next-request 全局 errorHandler 统一弹出。
    await updateChat({
      chatId: id!,
      params: {
        ...omit(data, [
          'operator_permission',
          'tenant_id',
          'created_by',
          'create_time',
          'create_date',
          'update_time',
          'update_date',
          'id',
        ]),
        ...nextValues,
      },
    });
  }

  function onInvalid() {
    handleInvalidSubmit();
  }

  useEffect(() => {
    const llmSettingEnabledValues = setLLMSettingEnabledValues(
      data.llm_setting,
    );
    const referenceMetadata = data?.prompt_config?.reference_metadata;
    const normalizedReferenceMetadata =
      referenceMetadata &&
      Array.isArray(referenceMetadata.fields) &&
      referenceMetadata.fields.length === 0
        ? { ...referenceMetadata, fields: undefined }
        : referenceMetadata;

    const nextData = {
      ...data,
      prompt_config: {
        ...data.prompt_config,
        reference_metadata: normalizedReferenceMetadata,
        // T2.1:legacy 对话(仅存 tavily_api_key,无 provider 字段)打开设置页
        // 时回显 Tavily 预选,与运行时联网开关(getWebSearchProvider 推断)对齐;
        // 显式 '' 是"用户清除",不得回落;新对话(undefined)归一为 ''。
        // 副作用(上游同款):legacy 对话保存会首次写入 web_search_provider: 'tavily'。
        web_search_provider: getWebSearchProvider(data.prompt_config) ?? '',
      },
      ...llmSettingEnabledValues,
    };

    if (!isEmpty(data)) {
      form.reset(nextData as FormSchemaType);
    }
  }, [data, form]);

  return (
    <section
      data-testid="chat-detail-settings"
      className={cn(
        'transition-[width] ease-out duration-300 shrink-0 flex flex-col overflow-hidden',
        // 窄屏(768px 以下):440px 放不下,改为全屏覆盖层,不再挤占聊天区
        visible
          ? 'w-[440px] max-md:fixed max-md:inset-0 max-md:z-40 max-md:w-full max-md:bg-bg-base max-md:pt-[env(safe-area-inset-top)]'
          : 'w-0',
      )}
    >
      {visible && (
        <>
          <div className="p-5 pb-2 flex justify-between items-center text-base">
            {t('chat.chatSetting')}

            <Button
              variant="transparent"
              size="icon-sm"
              className="border-0"
              onClick={switchVisible}
              data-testid="chat-detail-settings-close"
            >
              <LucidePanelRightClose
                className="size-4 cursor-pointer"
                onClick={switchVisible}
              />
            </Button>
          </div>

          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(onSubmit, onInvalid)}
              className="flex-1 flex flex-col min-h-0"
            >
              <ScrollArea viewportClassName="[&>div]:!block">
                <div ref={formContainerRef}>
                  <section className="p-5 space-y-6 overflow-auto flex-1 min-h-0">
                    <ChatBasicSetting></ChatBasicSetting>
                    {/* G12 #144：关联对话流（卡片单选，存 prompt_config.relatedFlowId） */}
                    <RelatedFlowSelector
                      value={relatedFlowId}
                      candidates={flowCandidates}
                      loading={flowLoading}
                      onSelect={(v) =>
                        form.setValue('relatedFlowId', v, { shouldDirty: true })
                      }
                      onClear={() =>
                        form.setValue('relatedFlowId', '', {
                          shouldDirty: true,
                        })
                      }
                    />
                    <ChatPromptEngine
                      advancedSettingOpen={advancedSettingOpen}
                      onAdvancedSettingOpenChange={onAdvancedSettingOpenChange}
                      configuredProviders={
                        data.web_search_configured_providers ?? []
                      }
                    ></ChatPromptEngine>
                  </section>
                </div>
              </ScrollArea>

              <div className="p-5 pt-4 space-x-5 text-right">
                <Button
                  variant={'outline'}
                  onClick={switchVisible}
                  data-testid="chat-detail-settings-cancel"
                >
                  {t('chat.cancel')}
                </Button>
                <SavingButton loading={loading}></SavingButton>
              </div>
            </form>
          </Form>
        </>
      )}
    </section>
  );
}
