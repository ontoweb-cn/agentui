// T2.5 ee overlay:agentui 私有页面迁入 src/ee/pages/tasks——共享层
// 不再承载 Intellect 专有 hub 布局;约定见 CLAUDE.md(只 import '@/ee/*')。
import { Routes } from '@/constants/routes';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import type { HubMenuItem } from '@/layouts/components/hub-layout';
import { HubLayout } from '@/layouts/components/hub-layout';
import {
  LucideBot,
  LucideListChecks,
  LucideListTodo,
  LucideMessageCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

/**
 * 任务 hub:一级导航"任务"落地页,布局同首页(可折叠侧栏 + 内容区)。
 * 聊天/智能体作为子菜单由侧栏切换,内容区复用既有列表页(next-chats / agents)。
 * 任务中心跟随 features.kg 门控（方案 §3.3：未启用时子页隐藏，路由保留）。
 */
const Tasks = () => {
  const { t } = useTranslation();
  const { features } = useFeatureFlags();

  const items: HubMenuItem[] = [
    {
      key: Routes.Tasks,
      label: t('header.tasks'),
      icon: <LucideListTodo className="size-[1em]" />,
      testId: 'tasks-submenu-list',
    },
    {
      key: Routes.TasksChat,
      label: t('header.chat'),
      icon: <LucideMessageCircle className="size-[1em]" />,
      testId: 'tasks-submenu-chat',
    },
    {
      key: Routes.TasksAgent,
      label: t('header.flow'),
      icon: <LucideBot className="size-[1em]" />,
      testId: 'tasks-submenu-agent',
    },
  ];
  if (features?.kg === true) {
    items.push({
      key: Routes.TasksCenter,
      label: t('tasksCenter.navLabel'),
      icon: <LucideListChecks className="size-[1em]" />,
      testId: 'tasks-submenu-center',
    });
  }

  return (
    <HubLayout
      testIdPrefix="tasks"
      title={t('header.tasks')}
      icon={<LucideListTodo className="size-5 shrink-0 stroke-[1.5]" />}
      items={items}
    >
      <Outlet />
    </HubLayout>
  );
};

export default Tasks;
