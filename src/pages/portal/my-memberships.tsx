/**
 * 门户 · 我的成员（已并入我的工作台「我的成员」TAB，门户工作台重构 R3）。
 * 本文件仅保留旧路径书签兼容：302 → /uid/my?tab=members。
 */

import { Navigate } from 'react-router';

import { Routes } from '@/constants/routes';

export default function MyMembershipsPage() {
  return <Navigate to={`${Routes.PortalMyWorkspace}?tab=members`} replace />;
}
