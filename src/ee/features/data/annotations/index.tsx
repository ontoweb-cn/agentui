/**
 * 标注中心布局（/aihub/dev/annotations）。
 *
 * 子路由：index=首页（home）、qa=任务列表、qa/new、qa/:id、qa/:id/annotate。
 * 首页自身不再渲染 Outlet，故父级必须显式提供 Outlet（manifest 的父路由指向本文件）。
 */
import { Outlet } from 'react-router';

export default function AnnotationCenterLayout() {
  return <Outlet />;
}
