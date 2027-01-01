/**
 * 旧管理入口 → UID 门户迁移提示页（Phase 2 U11）。
 *
 * /setting/team、/admin/users、/admin/teams、/admin/projects、
 * /admin/tenant-bindings 的身份/租户管理已由 intellect-uid 接管；这些旧路径
 * 保留一个短暂提示后自动跳转到门户对应页，避免书签 404。
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { Button } from '@/components/ui/button';

const REDIRECT_DELAY_MS = 1500;

export default function PortalMigrated({ to }: { to: string }) {
  const navigate = useNavigate();
  const { t } = useTranslation();

  useEffect(() => {
    const timer = window.setTimeout(
      () => navigate(to, { replace: true }),
      REDIRECT_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [navigate, to]);

  return (
    <div
      data-testid="portal-migrated-notice"
      className="flex min-h-[320px] flex-col items-center justify-center gap-3 p-8 text-center"
    >
      <h2 className="text-lg font-medium">
        {t('setting.portalMigrated.title')}
      </h2>
      <p className="max-w-md text-sm text-text-secondary">
        {t('setting.portalMigrated.description')}
      </p>
      <Button
        data-testid="portal-migrated-go"
        onClick={() => navigate(to, { replace: true })}
      >
        {t('setting.portalMigrated.go')}
      </Button>
    </div>
  );
}
