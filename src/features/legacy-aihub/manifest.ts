// AI 中台门户（tgc-aihub）下线后的旧链接兼容层。
//
// v0.9 起五中心页面拆入 models / data / applications 等模块，独立入口
// aihub.html 与 MPA 路由树同批下线（见 docs/data-menu-migration-design.md §0.1.5）。
// 本模块只保留 302：无页面、无菜单、无文案、无 i18n，便于后续整体删除。

import { redirect, type LoaderFunctionArgs } from 'react-router';

import { Routes } from '@/constants/routes';

import type { ModuleDefinition } from '@/features/_types';

/** 把 `<prefix>/a/b` 原样转发到 `<target>/a/b`（保留查询串）。 */
function forward(prefix: string, target: string) {
  return ({ request }: LoaderFunctionArgs) => {
    const url = new URL(request.url);
    return redirect(
      `${target}${url.pathname.slice(prefix.length)}${url.search}`,
    );
  };
}

const MODELS = Routes.AihubModelsCenter;

const definition: ModuleDefinition = {
  name: 'legacy-aihub',
  order: 200,
  enabled: () => true,
  routes: [
    {
      path: '/',
      Component: () => import('@/layouts/root-layout'),
      children: [
        // 门户根与开发中心
        { path: Routes.AihubPortal, loader: () => redirect(Routes.Root) },
        { path: Routes.AihubDevCenter, loader: () => redirect(Routes.Root) },
        {
          path: `${Routes.AihubDevCenter}/apps`,
          loader: () => redirect(Routes.TasksAgent),
        },
        {
          path: `${Routes.AihubDevCenter}/chats`,
          loader: () => redirect(Routes.Chats),
        },
        {
          path: `${Routes.AihubDevCenter}/tasks`,
          loader: () => redirect(Routes.DevTasks),
        },
        {
          path: `${Routes.AihubDevCenter}/fine-tuning`,
          loader: () => redirect(Routes.ModelsFineTuning),
        },
        // 数据集
        {
          path: Routes.AihubDevDatasets,
          loader: () => redirect(Routes.DevDataMediaDatasets),
        },
        {
          path: `${Routes.AihubDevDatasets}/*`,
          loader: forward(Routes.AihubDevDatasets, Routes.DevDataMediaDatasets),
        },
        // 标注中心（数据标注 / 多人标注）
        {
          path: Routes.AihubAnnotations,
          loader: () => redirect(Routes.DevDataAnnotations),
        },
        {
          path: Routes.AihubDataAnnotations,
          loader: () => redirect(Routes.DevDataAnnotations),
        },
        {
          path: `${Routes.AihubDataAnnotations}/*`,
          loader: forward(
            Routes.AihubDataAnnotations,
            Routes.DevDataAnnotations,
          ),
        },
        {
          path: Routes.AihubMultiAnnotations,
          loader: () => redirect(Routes.DevDataMultiAnnotations),
        },
        {
          path: `${Routes.AihubMultiAnnotations}/*`,
          loader: forward(
            Routes.AihubMultiAnnotations,
            Routes.DevDataMultiAnnotations,
          ),
        },
        {
          path: `${Routes.AihubAnnotations}/qa`,
          loader: () => redirect(Routes.DevDataMultiAnnotations),
        },
        {
          path: `${Routes.AihubAnnotations}/qa/*`,
          loader: forward(
            `${Routes.AihubAnnotations}/qa`,
            Routes.DevDataMultiAnnotations,
          ),
        },
        // 应用中心 / 组件中心 / 知识中心
        {
          path: Routes.AihubAppsCenter,
          loader: () => redirect(Routes.SystemApps),
        },
        {
          path: `${Routes.AihubAppsCenter}/*`,
          loader: () => redirect(Routes.SystemApps),
        },
        {
          path: Routes.AihubComponentsCenter,
          loader: () => redirect(Routes.Root),
        },
        {
          path: '/aihub/knowledge',
          loader: () => redirect(Routes.KnowledgeKg),
        },
        // 模型中心（含历史 tab 参数）
        {
          path: MODELS,
          loader: () => redirect(Routes.ModelsOverview),
        },
        {
          path: `${MODELS}/*`,
          loader: forward(MODELS, Routes.Models),
        },
        // 其余 /aihub/* 一律回首页
        { path: '/aihub/*', loader: () => redirect(Routes.Root) },
      ],
    },
  ],
};

export default definition;
