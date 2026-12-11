/**
 * @jest-environment node
 */
// 旧 /data、/data/* 302 到 /dev 专区树的映射（数据专区需落到 /dev/data/*）。

import { Routes } from '@/constants/routes';

import definition from '../manifest';

type LegacyLoader = (args: {
  request: Request;
  params: Record<string, string | undefined>;
}) => Response;

const children = definition.routes[0]?.children ?? [];
const legacyRoute =
  children.find((route) => route.path === `${Routes.Data}/*`) ??
  children.find((route) => route.path === Routes.Data);

function redirectLocation(rest: string, search = ''): string | null {
  const loader = legacyRoute?.loader as unknown as LegacyLoader;
  const path = rest ? `${Routes.Data}/${rest}` : Routes.Data;
  const response = loader({
    // jsdom 环境没有全局 Request，loader 只消费 url 字段
    request: {
      url: `https://example.test${path}${search}`,
    } as unknown as Request,
    params: { '*': rest },
  });
  return response.headers.get('Location');
}

describe('/data 旧路径 302', () => {
  it('/data 落到 /dev 首页', () => {
    expect(redirectLocation('')).toBe(Routes.Dev);
  });

  it.each([
    ['media/datasets', `${Routes.Dev}/data/media/datasets`],
    ['media/datasets/new', `${Routes.Dev}/data/media/datasets/new`],
    ['annotations', `${Routes.Dev}/data/annotations`],
    ['annotations/42', `${Routes.Dev}/data/annotations/42`],
    ['multi-annotation/new', `${Routes.Dev}/data/multi-annotation/new`],
    ['metadata/tables', `${Routes.Dev}/data/metadata/tables`],
    ['metadata/metrics', `${Routes.Dev}/data/metadata/metrics`],
    // 深度学习不在数据专区，按原层级平移
    ['ml/evaluation', `${Routes.Dev}/ml/evaluation`],
  ])('%s → %s', (rest, expected) => {
    expect(redirectLocation(rest)).toBe(expected);
  });

  it('保留 query 参数', () => {
    expect(redirectLocation('media/datasets', '?page=2')).toBe(
      `${Routes.Dev}/data/media/datasets?page=2`,
    );
  });
});
