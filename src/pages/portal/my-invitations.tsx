/**
 * 门户 · 我的邀请（已并入我的工作台「我的邀请」TAB，门户工作台重构 R3）。
 * 本文件仅保留旧路径书签兼容：302 → /uid/my?tab=invitations。
 */

import { Navigate } from 'react-router';

import { Routes } from '@/constants/routes';

export default function MyInvitationsPage() {
  return (
    <Navigate to={`${Routes.PortalMyWorkspace}?tab=invitations`} replace />
  );
}
