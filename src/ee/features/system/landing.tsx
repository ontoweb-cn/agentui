import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { useModelsAvailability } from '@/ee/features/models/availability';

import { availableSystemZones } from './zones';

/**
 * 「系统」首页：模型 / 集群 / 应用系统三个专区的入口页。
 *
 * 风格与「开发」专区首页一致：始终停留在 /system，按能力列出可用专区；
 * 模型专区按 `useModelsAvailability` 门控，集群专区为建设中占位。
 * 专区清单与侧栏同源（`./zones`）。
 */
export default function SystemLanding() {
  const { t } = useTranslation();
  const { available: modelsAvailable } = useModelsAvailability();

  const zones = availableSystemZones(modelsAvailable);

  return (
    <div className="p-6" data-testid="system-landing">
      <h2 className="text-base font-medium">{t('applications.landing.title')}</h2>
      <p className="mt-2 max-w-xl text-sm text-text-secondary">
        {t('applications.landing.description')}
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
