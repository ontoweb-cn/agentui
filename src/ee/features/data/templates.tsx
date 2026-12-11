import { useSetModalState } from '@/hooks/common-hooks';
import { useNavigatePage } from '@/hooks/logic-hooks/navigate-hooks';
import { useFetchAgentTemplates, useSetAgent } from '@/hooks/use-agent-request';

import { IntellectAvatar } from '@/components/intellect-avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { AgentCategory } from '@/constants/agent';
import { IFlowTemplate } from '@/interfaces/database/agent';
import { cn } from '@/lib/utils';
import { LucideSearch } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { CreateAgentDialog } from '@/pages/agents/create-agent-dialog';

/** 模板分类标签的已知词条；未知值退回原文（后端可能新增分类）。 */
const CATEGORY_LABEL_KEYS: Record<string, string> = {
  Recommended: 'flow.recommended',
  Agent: 'flow.agent',
  'Customer Support': 'flow.customerSupport',
  Marketing: 'flow.marketing',
  'Consumer App': 'flow.consumerApp',
  'Ingestion Pipeline': 'flow.ingestionPipeline',
  Other: 'flow.other',
};

function templateCategories(template: IFlowTemplate): string[] {
  if (
    Array.isArray(template.canvas_types) &&
    template.canvas_types.length > 0
  ) {
    return template.canvas_types.filter(
      (item): item is string => typeof item === 'string' && item.length > 0,
    );
  }
  return template.canvas_type ? [template.canvas_type] : [];
}

/**
 * 「开发 / 智能体 / 模板」专区页：内容区左侧卡片网格，右侧预览抽屉。
 *
 * 取代过去独立整页的 /agent-templates：留在开发两栏壳内，模板列表风格对齐
 * 资源列表（搜索 + 分类 chips + 卡片网格 + 右侧预览），使用模板仍复用既有
 * 创建流程（CreateAgentDialog + setAgent）。
 */
export default function AgentTemplatesPanel() {
  const { t, i18n } = useTranslation();
  const list = useFetchAgentTemplates();
  const { loading, setAgent } = useSetAgent();
  const { navigateToAgent } = useNavigatePage();

  const [keyword, setKeyword] = useState('');
  const [category, setCategory] = useState('');
  const [selected, setSelected] = useState<IFlowTemplate>();

  const {
    visible: creatingVisible,
    hideModal: hideCreatingModal,
    showModal: showCreatingModal,
  } = useSetModalState();

  const language = i18n.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en';
  const titleOf = (template: IFlowTemplate) =>
    template.title?.[language] ||
    template.title?.zh ||
    template.title?.en ||
    '';
  const descriptionOf = (template: IFlowTemplate) =>
    template.description?.[language] ||
    template.description?.zh ||
    template.description?.en ||
    '';

  const categories = useMemo(() => {
    const keys = new Set<string>();
    for (const template of list) {
      for (const key of templateCategories(template)) {
        keys.add(key);
      }
    }
    return Array.from(keys).sort();
  }, [list]);

  const filtered = useMemo(() => {
    const query = keyword.trim().toLowerCase();
    return list.filter((template) => {
      if (category && !templateCategories(template).includes(category)) {
        return false;
      }
      if (!query) {
        return true;
      }
      return [
        template.title?.zh,
        template.title?.en,
        template.description?.zh,
        template.description?.en,
      ]
        .filter(Boolean)
        .some((text) => String(text).toLowerCase().includes(query));
    });
  }, [category, keyword, list]);

  const handleUseTemplate = useCallback(
    async (payload: { name: string }) => {
      const dsl = selected?.dsl;
      const canvasCategory = selected?.canvas_category;

      const ret = await setAgent({
        title: payload.name,
        dsl,
        avatar: selected?.avatar,
        canvas_category: canvasCategory,
      });

      if (ret?.code === 0) {
        hideCreatingModal();
        if (canvasCategory === AgentCategory.DataflowCanvas) {
          navigateToAgent(ret.data.id, AgentCategory.DataflowCanvas)();
        } else {
          navigateToAgent(ret.data.id)();
        }
      }
    },
    [
      hideCreatingModal,
      navigateToAgent,
      selected?.avatar,
      selected?.canvas_category,
      selected?.dsl,
      setAgent,
    ],
  );

  const categoryLabel = (value: string) => {
    const key = CATEGORY_LABEL_KEYS[value];
    return key ? t(key, { defaultValue: value }) : value;
  };

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-4"
      data-testid="dev-agent-templates"
    >
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold text-text-primary">
          {t('data.templates.title')}
        </h1>
        <p className="text-sm text-text-secondary">
          {t('data.templates.subtitle')}
        </p>
      </header>

      <section className="flex flex-col gap-3 rounded-lg border border-border p-3">
        <div className="relative w-full max-w-md">
          <LucideSearch className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-secondary" />
          <Input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder={t('data.templates.searchPlaceholder')}
            className="ps-9"
            data-testid="dev-agent-templates-search"
          />
        </div>
        {categories.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-text-secondary">
              {t('data.templates.category')}
            </span>
            <CategoryChip
              active={category === ''}
              onClick={() => setCategory('')}
              testId="dev-agent-templates-category-all"
            >
              {t('data.templates.all')}
            </CategoryChip>
            {categories.map((item) => (
              <CategoryChip
                key={item}
                active={category === item}
                onClick={() => setCategory(item)}
                testId={`dev-agent-templates-category-${item}`}
              >
                {categoryLabel(item)}
              </CategoryChip>
            ))}
          </div>
        )}
      </section>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {filtered.length > 0 ? (
          <ul className="grid grid-cols-1 gap-3 pb-2 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((template) => (
              <li key={template.id}>
                <button
                  type="button"
                  onClick={() => setSelected(template)}
                  data-testid={`dev-agent-template-${template.id}`}
                  className="h-full w-full text-left"
                >
                  <Card
                    className={cn(
                      'h-full border-border-button transition-colors',
                      selected?.id === template.id
                        ? 'border-accent-primary bg-bg-secondary'
                        : 'hover:border-accent-primary hover:bg-bg-secondary',
                    )}
                  >
                    <CardContent className="flex flex-col gap-3 p-4">
                      <div className="flex items-center gap-3">
                        <IntellectAvatar
                          className="size-8"
                          avatar={template.avatar}
                          name={titleOf(template)}
                        />
                        <span className="min-w-0 truncate text-base font-medium">
                          {titleOf(template)}
                        </span>
                      </div>
                      <p className="line-clamp-3 text-sm text-text-secondary">
                        {descriptionOf(template)}
                      </p>
                      {templateCategories(template).length > 0 && (
                        <div className="mt-auto flex flex-wrap gap-1.5">
                          {templateCategories(template).map((item) => (
                            <span
                              key={item}
                              className="rounded-md border border-border px-1.5 py-0.5 text-xs text-text-secondary"
                            >
                              {categoryLabel(item)}
                            </span>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-text-secondary">
            {list.length === 0
              ? t('data.templates.empty')
              : t('data.templates.emptyFiltered')}
          </div>
        )}
      </div>

      <Sheet
        open={Boolean(selected)}
        onOpenChange={(open) => !open && setSelected(undefined)}
      >
        <SheetContent
          side="right"
          className="flex flex-col gap-4 max-md:w-full"
          data-testid="dev-agent-template-preview"
        >
          {selected && (
            <>
              <SheetHeader>
                <div className="flex items-center gap-3">
                  <IntellectAvatar
                    className="size-10"
                    avatar={selected.avatar}
                    name={titleOf(selected)}
                  />
                  <SheetTitle>{titleOf(selected)}</SheetTitle>
                </div>
                <SheetDescription>{descriptionOf(selected)}</SheetDescription>
              </SheetHeader>
              {templateCategories(selected).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {templateCategories(selected).map((item) => (
                    <span
                      key={item}
                      className="rounded-md border border-border px-2 py-0.5 text-xs text-text-secondary"
                    >
                      {categoryLabel(item)}
                    </span>
                  ))}
                </div>
              )}
              <SheetFooter>
                <Button
                  onClick={showCreatingModal}
                  data-testid="dev-agent-template-use"
                >
                  {t('flow.useTemplate')}
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      {creatingVisible && (
        <CreateAgentDialog
          loading={loading}
          visible={creatingVisible}
          hideModal={hideCreatingModal}
          onOk={handleUseTemplate}
        />
      )}
    </div>
  );
}

function CategoryChip({
  active,
  onClick,
  children,
  testId,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      className={cn(
        'rounded-md border border-border px-3 py-1.5 text-sm',
        active
          ? 'bg-bg-secondary font-medium text-text-primary'
          : 'text-text-secondary hover:bg-bg-secondary',
      )}
    >
      {children}
    </button>
  );
}
