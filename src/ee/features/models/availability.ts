import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useServiceAvailability } from '@/hooks/use-service-health';

/**
 * 模型域的单一门控真源：侧栏菜单与 `/models` 页面共用同一判定。
 *
 * - `enabled`：能力开关（aistack）与宿主身份能力（intellect-uid）均开启；
 * - `available`：与 `enabled` 同值。健康检查只用于页面内的降级提示，
 *   不再作为隐藏入口的硬门控——健康源由 uid `/api/system/services` 提供，
 *   该接口不可用时会把整个模型域永久隐藏（入口消失且无任何提示），
 *   排查成本高；页面本身已有不可用提示，能力开关才是部署意图的唯一判据。
 */
export function useModelsAvailability() {
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const health = useServiceAvailability('aistack');

  const enabled =
    features?.aistack === true && features?.['intellect-uid'] === true;

  return {
    enabled,
    available: enabled,
    isLoading: featuresLoading,
    health,
  };
}
