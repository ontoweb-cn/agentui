import { LucideUsers } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * 开发专区 · 团队管理占位页。
 *
 * 菜单在各专区常驻展示（带「待开发」标识），本页只做能力说明，
 * 待团队模型确定后替换为真实页面。
 */
export default function DevTeamPage() {
  const { t } = useTranslation();

  return (
    <section className="flex flex-col gap-4" data-testid="dev-team-page">
      <header>
        <h2 className="text-2xl font-semibold">{t('data.team.title')}</h2>
        <p className="mt-1 text-sm text-text-secondary">
          {t('data.team.description')}
        </p>
      </header>

      <div className="flex items-center gap-3 rounded-lg border border-dashed border-border-button bg-bg-card px-4 py-6">
        <LucideUsers className="size-5 shrink-0 text-text-secondary" />
        <div>
          <p className="text-sm font-medium">{t('data.team.pendingTitle')}</p>
          <p className="mt-1 text-xs text-text-secondary">
            {t('data.team.pendingDescription')}
          </p>
        </div>
      </div>
    </section>
  );
}
