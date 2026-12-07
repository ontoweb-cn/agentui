import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useServiceAvailability } from '@/hooks/use-service-health';

/**
 * 模型域的单一门控真源：侧栏菜单与 `/models` 页面共用同一判定，
 * 避免出现「菜单可见但页面不可用」。
 *
 * - `enabled`：能力开关（aistack）与宿主身份能力（intellect-uid）均开启；
 * - `available`：在 enabled 基础上再要求 aistack 服务健康结论可用。
 */
export function useModelsAvailability() {
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const health = useServiceAvailability('aistack');

  const enabled =
    features?.aistack === true && features?.['intellect-uid'] === true;

  return {
    enabled,
    available: enabled && health.isAvailable,
    isLoading: featuresLoading || health.isLoading,
    health,
  };
}
