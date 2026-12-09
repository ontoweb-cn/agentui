import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { useModelsAvailability } from '@/ee/features/models/availability';

import { SYSTEM_ZONES, availableSystemZones } from './zones';

/**
 * 「系统」首页：模型 / 集群 / 应用系统三个专区的入口页。
 *
 * 风格与「开发」专区首页一致：始终停留在 /system，按能力列出可用专区；
 * 专区清单与侧栏同源（`./zones`）。
 *
 * 配置中心 P0（评审 R3/排障痛点）：模型专区不可用时**不再无声消失**——
 * 渲染灰态卡片并显示缺失原因（缺失项细节仅管理员可见，普通成员看粗粒度提示），
 * 指引去「系统服务」页核对依赖。
 */
export default function SystemLanding() {
  const { t } = useTranslation();
  const { available: modelsAvailable } = useModelsAvailability();

  const enabledZones = new Set(availableSystemZones(true).map((z) => z.key));

  return (
    <div className="p-6" data-testid="system-landing">
      <h2 className="text-base font-medium">{t('applications.landing.title')}</h2>
      <p className="mt-2 max-w-xl text-sm text-text-secondary">
        {t('applications.landing.description')}
      </p>
      <ul className="mt-4 grid max-w-3xl gap-3 sm:grid-cols-2">
        {SYSTEM_ZONES.map((zone) => {
          const zoneEnabled =
            zone.key !== 'models' || modelsAvailable;
          if (!enabledZones.has(zone.key) && zoneEnabled) {
            // 其他专区被未来门控关闭时保持既有行为(不渲染)。
            return null;
          }
          if (zoneEnabled) {
            return (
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
            );
          }
          // 灰态专区卡(P0):可见、不可进,缺失原因 + 指引。
          return (
            <li key={zone.key}>
              <div
                data-testid={zone.cardTestId}
                data-disabled="true"
                aria-disabled="true"
                className="flex items-start gap-3 rounded-lg border border-border-default p-4 opacity-60"
              >
                <zone.Icon className="size-5 shrink-0 stroke-[1.5]" />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">
                    {t(zone.labelKey)}
                  </span>
                  <span className="mt-1 block text-xs text-text-secondary">
                    {t(zone.descriptionKey)}
                  </span>
                  <span
                    className="mt-1.5 block text-xs text-state-warning"
                    data-testid="system-zone-models-disabled-reason"
                  >
                    {t('applications.landing.modelsDisabledReason')}
                  </span>
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
