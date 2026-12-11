/**
 * @jest-environment node
 */
// 门户前缀迁移：/portal/* 302 到 /uid/*（旧 HIEDU Portal 占用了 /portal）。

import { Routes } from '@/constants/routes';

import definition from '../manifest';

type LegacyLoader = (args: {
  request: Request;
  params: Record<string, string | undefined>;
}) => Response;

const children =
  definition.routes.find((route) => route.path === '/')?.children ?? [];

function redirectLocation(rest: string, search = ''): string | null {
  const splatRoute = children.find(
    (route) => route.path === `${Routes.LegacyPortal}/*`,
  );
  const exactRoute = children.find(
    (route) => route.path === Routes.LegacyPortal,
  );
  const route = rest ? splatRoute : exactRoute;
  const loader = route?.loader as unknown as LegacyLoader;
  const path = rest ? `${Routes.LegacyPortal}/${rest}` : Routes.LegacyPortal;
  const response = loader({
    request: {
      url: `https://example.test${path}${search}`,
    } as unknown as Request,
    params: { '*': rest },
  });
  return response.headers.get('Location');
}

describe('门户前缀迁移', () => {
  it('一级导航指向 /uid', () => {
    expect(Routes.Portal).toBe('/uid');
    expect(definition.nav?.[0]?.path).toBe('/uid');
  });

  it('/portal 302 到 /uid', () => {
    expect(redirectLocation('')).toBe(Routes.Portal);
  });

  it.each([
    ['dashboard', `${Routes.Portal}/dashboard`],
    ['apps', `${Routes.Portal}/apps`],
    ['roles/admin', `${Routes.Portal}/roles/admin`],
    ['persons/new', `${Routes.Portal}/persons/new`],
  ])('/portal/%s → %s', (rest, expected) => {
    expect(redirectLocation(rest)).toBe(expected);
  });

  it('保留 query 参数', () => {
    expect(redirectLocation('roles/admin', '?tab=members')).toBe(
      `${Routes.Portal}/roles/admin?tab=members`,
    );
  });
});
