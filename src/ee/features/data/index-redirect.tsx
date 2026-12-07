import { LucideArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router';

import { Routes } from '@/constants/routes';
import { useFeatureFlags } from '@/hooks/use-feature-flags';

/**
 * `/data` 的落点：按能力选第一个可用分组的首项。
 *
 * 优先级沿用原「数据」菜单的主用途（数据集 → 模型微调 → 知识图谱）。
 * 三个能力都没开时停在 `/data` 展示空态，而不是跳走：直接 redirect 到
 * `/tasks/agent` 会让「开发」侧栏（智能体组常驻）整块消失，看起来像
 * 「点开发就被踢到任务页」，也失去了从侧栏进入智能体/模板的入口。
 *
 * features 的加载态由 DataLayout 兜底（未加载时不渲染 Outlet），此处只判能力。
 */
export default function DataIndexRedirect() {
  const { t } = useTranslation();
  const { features } = useFeatureFlags();

  if (features?.aidevops === true) {
    return <Navigate to={Routes.DataMediaDatasets} replace />;
  }
  if (features?.aistack === true) {
    return <Navigate to={Routes.ModelsFineTuning} replace />;
  }
  if (features?.kg === true) {
    return <Navigate to={Routes.KnowledgeKg} replace />;
  }

  return (
    <div className="p-6" data-testid="data-landing">
      <h2 className="text-base font-medium">{t('data.landing.emptyTitle')}</h2>
      <p className="mt-2 max-w-xl text-sm text-text-secondary">
        {t('data.landing.emptyDescription')}
      </p>
      <Link
        to={Routes.TasksAgent}
        className="mt-4 inline-flex items-center gap-1 text-sm text-primary hover:underline"
        data-testid="data-landing-agents"
      >
        {t('data.landing.agents')}
        <LucideArrowRight className="size-4" />
      </Link>
    </div>
  );
}
