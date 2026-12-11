/**
 * @jest-environment node
 */
// 旧 /applications 一级入口 302 到 /system 应用专区。

import { Routes } from '@/constants/routes';

import definition from '../manifest';

type LegacyLoader = (args: { request: Request }) => Response;

const children = definition.routes[0]?.children ?? [];

function redirectLocation(path: string, search = ''): string | null {
  const route = children.find((item) => item.path === path);
  const loader = route?.loader as unknown as LegacyLoader;
  const response = loader({
    // jsdom 环境没有全局 Request，loader 只消费 url 字段
    request: {
      url: `https://example.test${path}${search}`,
    } as unknown as Request,
  });
  return response.headers.get('Location');
}

describe('/applications 旧路径 302', () => {
  it('/applications → /system/apps', () => {
    expect(redirectLocation(Routes.Applications)).toBe(Routes.SystemApps);
  });

  it('/applications/services → /system/services', () => {
    expect(redirectLocation(Routes.ApplicationsServices)).toBe(
      Routes.SystemServices,
    );
  });

  it('保留 query 参数', () => {
    expect(redirectLocation(Routes.Applications, '?tab=apps')).toBe(
      `${Routes.SystemApps}?tab=apps`,
    );
  });
});
