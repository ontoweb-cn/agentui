import { KgGate } from '@/ee/features/kg/guard';

import TaskCenterPage from './index';

/**
 * 任务中心路由入口（P3）。
 *
 * 任务中心数据已切到 `/api/bff/kg`；`kg=false` 时按方案行为矩阵隐藏子菜单，
 * 深链仍保留路由但落到引导页，避免用户进入一个必然 404 的页面。
 */
export default function TaskCenterRoute() {
  return (
    <KgGate>
      <TaskCenterPage />
    </KgGate>
  );
}
