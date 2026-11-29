import { LucideLoader2 } from 'lucide-react';
import type { ReactNode } from 'react';

import { useFeatureFlags } from '@/hooks/use-feature-flags';

import { KgGuide } from './guide';

/**
 * 知识图谱路由守卫。
 *
 * 门控真源为 BFF `/api/bff/features` 的 `kg`（fail-closed）：
 * - 加载中 → 占位（不闪引导页）
 * - 未启用/加载失败 → 引导页（方案 Q5）
 * - 启用 → 渲染子树
 *
 * 注意：菜单隐藏是 UX，不是授权；后端仍按会话/租户校验。
 */
export function KgGate({ children }: { children: ReactNode }) {
  const { features, isLoading } = useFeatureFlags();

  if (isLoading && features === undefined) {
    return (
      <div
        className="flex min-h-[50vh] items-center justify-center"
        data-testid="kg-loading"
      >
        <LucideLoader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (features?.kg !== true) {
    return <KgGuide />;
  }

  return <>{children}</>;
}
