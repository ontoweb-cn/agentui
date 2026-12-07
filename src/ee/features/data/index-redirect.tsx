import { Navigate } from 'react-router';

import { Routes } from '@/constants/routes';
import { useFeatureFlags } from '@/hooks/use-feature-flags';

/**
 * `/data` 的落点：按能力选第一个可用分组的首项。
 *
 * 优先级沿用原「数据」菜单的主用途（数据集 → 模型微调 → 知识图谱），
 * 都不可用时回落到常驻的智能体列表。与 DataLayout 的侧栏门控同源：
 * 避免 aidevops 未启用时把用户送到会被 BFF 503 拦下的数据集页。
 *
 * features 的加载态由 DataLayout 兜底（未加载时不渲染 Outlet），此处只判能力。
 */
export default function DataIndexRedirect() {
  const { features } = useFeatureFlags();

  if (features?.aidevops === true) {
    return <Navigate to={Routes.DataMediaDatasets} replace />;
  }
  if (features?.aistack === true) {
    return <Navigate to={Routes.AihubDevFineTuning} replace />;
  }
  if (features?.kg === true) {
    return <Navigate to={Routes.KnowledgeKg} replace />;
  }
  return <Navigate to={Routes.TasksAgent} replace />;
}
