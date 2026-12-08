import { LucideListTodo } from 'lucide-react';

import { Routes } from '@/constants/routes';

import type { ModuleDefinition } from '../_types';
import { AgentRoutes } from '../agents/routes';
import { ChatRoutes } from '../chats/routes';

/**
 * 任务 hub:一级导航"任务"收敛原"聊天/智能体"两个入口。
 * 侧栏子菜单切换内容区,复用 next-chats / agents 列表页组件。
 */
const definition: ModuleDefinition = {
  name: 'tasks',
  order: 10,
  enabled: () => true,
  routes: [
    {
      path: '/',
      Component: () => import('@/layouts/root-layout'),
      children: [
        {
          path: Routes.Tasks,
          // T2.5 第二步:tasks hub 页迁入 ee overlay
          Component: () => import('@/ee/pages/tasks'),
          children: [
            {
              index: true,
              Component: () => import('@/ee/pages/tasks/task-list'),
            },
            {
              path: Routes.TasksChat,
              Component: () => import('@/pages/next-chats'),
            },
            {
              path: Routes.TasksAgent,
              Component: () => import('@/pages/agents'),
            },
            {
              path: Routes.TasksCenter,
              // A3/P3:ONTOWEB 统一任务中心宿主页(数据走 /api/bff/kg,kg=false 落引导页)
              Component: () => import('@/ee/pages/tasks/task-center/route'),
            },
          ],
        },
      ],
    },
  ],
  nav: [
    {
      path: Routes.Tasks,
      labelKey: 'header.tasks',
      icon: LucideListTodo,
      // 一级菜单顺序：「任务」紧接首页，「开发」保持 95 排在其后。
      order: 90,
      // 聊天会话页(/chat/:id)与智能体模板页在任务域内,导航保持高亮
      pathMap: [Routes.Tasks, ChatRoutes.Chat, AgentRoutes.AgentTemplates],
      testId: 'nav-tasks',
    },
  ],
};

export default definition;
