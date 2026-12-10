/**
 * 门户 · 个人资料（已并入我的工作台「个人资料」TAB，门户工作台重构 R3）。
 * 本文件仅保留旧路径书签兼容：302 → /uid/my?tab=profile。
 */

import { Navigate } from 'react-router';

import { Routes } from '@/constants/routes';

export default function ProfilePage() {
  return <Navigate to={`${Routes.PortalMyWorkspace}?tab=profile`} replace />;
}
