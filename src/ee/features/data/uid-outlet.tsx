/**
 * 开发专区「项目管理」的 uid 门控壳。
 *
 * 项目页（原 uid 门户「项目与邀请」）经 useMe() 读取 Outlet context 里的 /api/me，
 * 该 context 原先只由门户布局（PortalLayout）下发；页面迁到 /dev/projects 后父级变为
 * DataLayout（<Outlet /> 不带 context），me 为 null，首次渲染即抛错。
 * 这里复用门户同一份门控（能力开关 + 会话校验），并把 me 重新注入 Outlet context。
 */

import { Outlet } from 'react-router';

import { UidScope } from '@/pages/portal/components/uid-scope';

export default function UidOutlet() {
  return <UidScope>{(me) => <Outlet context={me} />}</UidScope>;
}
