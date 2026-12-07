/**
 * 标注中心布局（/aihub/dev/annotations）。
 *
 * 子路由：index=首页（home）、qa=任务列表、qa/new、qa/:id、qa/:id/annotate。
 * 首页自身不再渲染 Outlet，故父级必须显式提供 Outlet（manifest 的父路由指向本文件）。
 *
 * LEGACY(v0.8)：本文件只服务 tgc-aihub 门户的旧入口 `/aihub/dev/annotations`，
 * data 模块自身（/data/annotations）不引用；旧入口无 aidevops 能力门控，
 * 与「开发→数据」菜单语义不一致。待 PR D 把旧入口统一 302 到 `/data/*` 后删除。
 */
import { Outlet } from 'react-router';

export default function AnnotationCenterLayout() {
  return <Outlet />;
}
