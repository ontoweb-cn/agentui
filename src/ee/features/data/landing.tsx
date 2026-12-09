import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { useFeatureFlags } from '@/hooks/use-feature-flags';

import { availableDevZones } from './zones';

/**
 * 「开发」首页：各专区的入口页。
 *
 * 不再按能力自动 redirect：能力开启时跳到 /models/* 或 /knowledge/* 会让
 * 「开发」侧栏整体消失（那些路由不属于本布局），观感上像「点开发被踢走」。
 * 这里始终停留在 /dev，把可用专区以卡片列出，未启用的专区不渲染。
 *
 * 专区清单与门控来自 `./zones`（与侧栏同源）；智能体与开发管理是常驻专区。
 */
export default function DataLanding() {
  const { t } = useTranslation();
  const { features } = useFeatureFlags();

  const zones = availableDevZones(features);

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
              data-testid={zone.cardTestId}
              className="flex items-start gap-3 rounded-lg border border-border-default p-4 transition-colors hover:border-accent-primary hover:bg-bg-secondary"
            >
              <zone.Icon className="size-5 shrink-0 stroke-[1.5]" />
              <span className="min-w-0">
                <span className="block text-sm font-medium">
                  {t(zone.labelKey)}
                </span>
                <span className="mt-1 block text-xs text-text-secondary">
                  {t(zone.descriptionKey)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
