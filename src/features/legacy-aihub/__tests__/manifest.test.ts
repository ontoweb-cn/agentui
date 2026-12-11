// 门户下线后的兼容层：/aihub/* 必须 302 到新路由，避免旧书签断链。

// jsdom 环境没有全局 Response/Request 构造器，这里把 redirect 替换成
// 可断言的轻量对象，专测「目标地址」这一契约。
jest.mock('react-router', () => ({
  redirect: (to: string) => ({ redirectTo: to }),
}));

import { Routes } from '@/constants/routes';

import manifest from '../manifest';

const BASE = 'https://ai.wust.edu.cn';

type ChildRoute = {
  path?: string;
  loader?: (args: {
    request: { url: string };
    params: Record<string, string>;
  }) => unknown;
};

const children = (manifest.routes[0]?.children ??
  []) as unknown as ChildRoute[];

function loaderOf(path: string) {
  const route = children.find((item) => item.path === path);
  if (!route?.loader) throw new Error(`loader not found: ${path}`);
  return route.loader;
}

async function resolve(path: string, url: string): Promise<string> {
  const result = (await loaderOf(path)({
    request: { url },
    params: {},
  })) as { redirectTo: string };
  return result.redirectTo;
}

describe('legacy-aihub 旧链接 302', () => {
  it('门户根与未匹配路径回首页', async () => {
    expect(await resolve(Routes.AihubPortal, `${BASE}/aihub`)).toBe(
      Routes.Root,
    );
    expect(await resolve('/aihub/*', `${BASE}/aihub/anything`)).toBe(
      Routes.Root,
    );
  });

  it('任务中心落到开发专区、模型微调落到 models 模块', async () => {
    expect(
      await resolve(
        `${Routes.AihubDevCenter}/tasks`,
        `${BASE}/aihub/dev/tasks`,
      ),
    ).toBe(Routes.DevTasks);
    expect(
      await resolve(
        `${Routes.AihubDevCenter}/fine-tuning`,
        `${BASE}/aihub/dev/fine-tuning`,
      ),
    ).toBe(Routes.ModelsFineTuning);
  });

  it('数据集子路径原样转发', async () => {
    expect(
      await resolve(
        `${Routes.AihubDevDatasets}/*`,
        `${BASE}/aihub/dev/datasets/abc/versions`,
      ),
    ).toBe(`${Routes.DevDataMediaDatasets}/abc/versions`);
  });

  it('标注中心按 data / qa 分流', async () => {
    expect(
      await resolve(
        Routes.AihubDataAnnotations,
        `${BASE}/aihub/dev/annotations/data`,
      ),
    ).toBe(Routes.DevDataAnnotations);
    expect(
      await resolve(
        `${Routes.AihubDataAnnotations}/*`,
        `${BASE}/aihub/dev/annotations/data/42`,
      ),
    ).toBe(`${Routes.DevDataAnnotations}/42`);
    expect(
      await resolve(
        `${Routes.AihubAnnotations}/qa`,
        `${BASE}/aihub/dev/annotations/qa`,
      ),
    ).toBe(Routes.DevDataMultiAnnotations);
    expect(
      await resolve(
        `${Routes.AihubAnnotations}/qa/*`,
        `${BASE}/aihub/dev/annotations/qa/7/annotate`,
      ),
    ).toBe(`${Routes.DevDataMultiAnnotations}/7/annotate`);
  });

  it('模型中心保留子路径与查询串', async () => {
    expect(
      await resolve(Routes.AihubModelsCenter, `${BASE}/aihub/models`),
    ).toBe(Routes.ModelsOverview);
    expect(
      await resolve(
        `${Routes.AihubModelsCenter}/*`,
        `${BASE}/aihub/models/management/routes?tab=x`,
      ),
    ).toBe(`${Routes.Models}/management/routes?tab=x`);
  });

  it('应用中心与组件中心', async () => {
    expect(await resolve(Routes.AihubAppsCenter, `${BASE}/aihub/apps`)).toBe(
      Routes.SystemApps,
    );
    expect(
      await resolve(`${Routes.AihubAppsCenter}/*`, `${BASE}/aihub/apps/x`),
    ).toBe(Routes.SystemApps);
    expect(
      await resolve(Routes.AihubComponentsCenter, `${BASE}/aihub/components`),
    ).toBe(Routes.Root);
  });
});
