import {
  LucideBot,
  LucideCpu,
  LucideDatabase,
  LucideNetwork,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { Routes } from '@/constants/routes';
import { useFeatureFlags } from '@/hooks/use-feature-flags';

/**
 * 「开发」首页：四个专区的入口页。
 *
 * 不再按能力自动 redirect：能力开启时跳到 /models/* 或 /knowledge/* 会让
 * 「开发」侧栏整体消失（那些路由不属于本布局），观感上像「点开发被踢走」。
 * 这里始终停留在 /data，把可用专区以卡片列出，未启用的专区不渲染。
 *
 * 能力判据与 DataLayout 侧栏同源（features.aidevops / aistack / kg）；
 * 智能体是常驻能力，不受开关影响。
 */
export default function DataLanding() {
  const { t } = useTranslation();
  const { features } = useFeatureFlags();

  const zones = [
    {
      key: 'agents',
      to: Routes.TasksAgent,
      label: t('data.landing.agents'),
      description: t('data.landing.agentsDescription'),
      icon: <LucideBot className="size-5 shrink-0 stroke-[1.5]" />,
      testId: 'data-zone-agents',
    },
    ...(features?.aistack === true
      ? [
          {
            key: 'ml',
            to: Routes.ModelsFineTuning,
            label: t('data.landing.ml'),
            description: t('data.landing.mlDescription'),
            icon: <LucideCpu className="size-5 shrink-0 stroke-[1.5]" />,
            testId: 'data-zone-ml',
          },
        ]
      : []),
    ...(features?.kg === true
      ? [
          {
            key: 'kg',
            to: Routes.KnowledgeKg,
            label: t('data.landing.kg'),
            description: t('data.landing.kgDescription'),
            icon: <LucideNetwork className="size-5 shrink-0 stroke-[1.5]" />,
            testId: 'data-zone-kg',
          },
        ]
      : []),
    ...(features?.aidevops === true
      ? [
          {
            key: 'data',
            to: Routes.DataMediaDatasets,
            label: t('data.landing.data'),
            description: t('data.landing.dataDescription'),
            icon: <LucideDatabase className="size-5 shrink-0 stroke-[1.5]" />,
            testId: 'data-zone-data',
          },
        ]
      : []),
  ];

  return (
    <div className="p-6" data-testid="data-landing">
      <h2 className="text-base font-medium">{t('data.landing.title')}</h2>
      <p className="mt-2 max-w-xl text-sm text-text-secondary">
        {t('data.landing.description')}
      </p>
      <ul className="mt-4 grid max-w-3xl gap-3 sm:grid-cols-2">
        {zones.map((zone) => (
          <li key={zone.key}>
            <Link
              to={zone.to}
              data-testid={zone.testId}
              className="flex items-start gap-3 rounded-lg border border-border-default p-4 transition-colors hover:border-accent-primary hover:bg-bg-secondary"
            >
              {zone.icon}
              <span className="min-w-0">
                <span className="block text-sm font-medium">{zone.label}</span>
                <span className="mt-1 block text-xs text-text-secondary">
                  {zone.description}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
