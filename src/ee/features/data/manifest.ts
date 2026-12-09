import { LucideHammer } from 'lucide-react';
import { redirect } from 'react-router';

import { Routes } from '@/constants/routes';

import type { ModuleDefinition } from '@/features/_types';

/** 旧 /data 下的数据专区子目录；其余子路径（如 ml/）按原层级平移。 */
const DATA_ZONE_DIRS = ['media', 'annotations', 'multi-annotation', 'metadata'];

function isDataZonePath(rest: string): boolean {
  return DATA_ZONE_DIRS.includes(rest.split('/')[0]);
}

/**
 * 旧的 /data、/data/* 302 到 /dev 专区树（保留 query）。
 *
 * 早期版本把「开发」一级菜单挂在 /data，与「数据专区」语义重复，故改名。
 * 注意旧的数据子路径需要落到 /dev/data/*（数据专区），而不是 /dev/*：
 * /data/media/datasets → /dev/data/media/datasets。
 */
const redirectLegacyData = ({
  request,
  params,
}: {
  request: Request;
  params: Record<string, string | undefined>;
}) => {
  const url = new URL(request.url);
  const rest = params['*'] ?? '';
  const target = isDataZonePath(rest)
    ? `${Routes.Dev}/data/${rest}`
    : `${Routes.Dev}${rest ? `/${rest}` : ''}`;
  return redirect(`${target}${url.search}`);
};

const definition: ModuleDefinition = {
  name: 'data',
  order: 94,
  routes: [
    {
      path: '/',
      Component: () => import('@/layouts/root-layout'),
      children: [
        {
          // 旧「数据」一级菜单路径兼容：/data、/data/* → /dev、/dev/*。
          // 显式声明 /data 精确路由，不依赖 splat 匹配空段的行为。
          path: Routes.Data,
          loader: redirectLegacyData,
        },
        {
          path: `${Routes.Data}/*`,
          loader: redirectLegacyData,
        },
        {
          path: Routes.Dev,
          Component: () => import('./layout'),
          children: [
            {
              // 「开发」首页：四个专区以卡片列出，选中后进入各专区。
              index: true,
              Component: () => import('./landing'),
            },
            {
              // 智能体专区
              path: 'agents',
              Component: () => import('@/pages/agents'),
            },
            {
              // 模板专区页：右侧内容区展示卡片网格 + 预览抽屉，不再跳独立页面。
              path: 'agents/templates',
              Component: () => import('./templates'),
            },
            {
              // 开发管理专区：团队管理（待开发占位）。
              path: 'team',
              Component: () => import('./team'),
            },
            {
              // 开发管理专区：项目管理（原 uid 门户「项目与邀请」，/uid/projects 仅保留 302）。
              // 页面经 useMe() 读 Outlet context，须挂在 uid 门控壳下取 /api/me。
              path: 'projects',
              Component: () => import('./uid-outlet'),
              children: [
                {
                  index: true,
                  Component: () => import('@/pages/portal/projects'),
                },
                {
                  path: ':id',
                  Component: () => import('@/pages/portal/project-detail'),
                },
              ],
            },
            {
              // 开发管理专区：聚合任务中心（原 /models/tasks，消费 tgc-aihub-backend）。
              path: 'tasks',
              Component: () => import('@/ee/features/tasks'),
            },
            {
              // 机器学习专区：评估在 AgentUI 原生页承载；微调走 aidevops 外链。
              path: 'ml/evaluation',
              Component: () => import('./ml/evaluation'),
            },
            {
              // 知识图谱专区：复用 kg 页面，页签由 KgLayout 按 basePath 生成。
              path: 'kg',
              Component: () => import('./kg'),
              children: [
                {
                  index: true,
                  Component: () => import('@/ee/features/kg/pages/overview'),
                },
                {
                  path: 'ontology',
                  Component: () =>
                    import('@/ee/features/kg/pages/domains').then((m) => ({
                      default: m.OntologyPage,
                    })),
                },
                {
                  path: 'build',
                  Component: () =>
                    import('@/ee/features/kg/pages/domains').then((m) => ({
                      default: m.BuildPage,
                    })),
                },
                {
                  path: 'data',
                  Component: () =>
                    import('@/ee/features/kg/pages/domains').then((m) => ({
                      default: m.DataPage,
                    })),
                },
                {
                  path: 'query',
                  Component: () =>
                    import('@/ee/features/kg/pages/domains').then((m) => ({
                      default: m.QueryPage,
                    })),
                },
                {
                  path: 'reasoning',
                  Component: () =>
                    import('@/ee/features/kg/pages/domains').then((m) => ({
                      default: m.ReasoningPage,
                    })),
                },
                {
                  path: 'algorithm',
                  Component: () =>
                    import('@/ee/features/kg/pages/domains').then((m) => ({
                      default: m.AlgorithmPage,
                    })),
                },
              ],
            },
            {
              // 数据专区
              path: 'data/media/datasets',
              Component: () => import('./pages/datasets'),
            },
            {
              path: 'data/media/datasets/new',
              Component: () => import('./datasets/pages/new'),
            },
            {
              path: 'data/media/datasets/:datasetId/edit',
              Component: () => import('./datasets/pages/edit'),
            },
            {
              path: 'data/media/datasets/:datasetId',
              Component: () => import('./pages/dataset-detail'),
            },
            {
              path: 'data/media/datasets/:datasetId/versions',
              Component: () => import('./datasets/pages/versions'),
            },
            {
              path: 'data/media/datasets/:datasetId/members',
              Component: () => import('./datasets/pages/members'),
            },
            {
              path: 'data/annotations',
              Component: () => import('./annotations/data/list'),
            },
            {
              path: 'data/annotations/:datasetId',
              Component: () => import('./annotations/data/workspace'),
            },
            {
              path: 'data/multi-annotation',
              Component: () => import('./annotations/qa-list'),
            },
            {
              path: 'data/multi-annotation/new',
              Component: () => import('./annotations/qa-new'),
            },
            {
              path: 'data/multi-annotation/:id',
              Component: () => import('./annotations/qa-detail'),
            },
            {
              path: 'data/multi-annotation/:id/annotate',
              Component: () => import('./annotations/qa-annotate'),
            },
            {
              path: 'data/metadata/tables',
              Component: () => import('./pages/metadata-tables'),
            },
            {
              path: 'data/metadata/metrics',
              Component: () => import('./pages/metadata-metrics'),
            },
            {
              path: 'data/metadata/dimensions',
              Component: () => import('./pages/metadata-dimensions'),
            },
            {
              path: 'data/metadata/:domain/:id',
              Component: () => import('./pages/metadata-detail'),
            },
          ],
        },
      ],
    },
  ],
  nav: [
    {
      path: Routes.Dev,
      labelKey: 'header.dev',
      icon: LucideHammer,
      order: 95,
      // 「开发」一级入口常驻：各专区按能力单独门控（机器学习=aistack、
      // 知识图谱=kg、数据=aidevops），不随 aidevops 整体隐藏。
      pathMap: [Routes.Dev],
      testId: 'nav-dev',
    },
  ],
  i18n: {
    namespaces: ['data'],
    lazy: {
      zh: () => import('./locales/zh'),
      en: () => import('./locales/en'),
    },
  },
};

export default definition;
