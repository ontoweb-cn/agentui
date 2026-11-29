import { LucideNetwork } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * 知识图谱未启用引导页（方案 Q5）。
 *
 * 仅登录态可见（路由继承宿主 authRequired）；不展示 baseUrl/版本/凭据等内部信息，
 * 只给原因与运维配置项名称。
 */
export function KgGuide() {
  const { t } = useTranslation();

  return (
    <div
      className="flex min-h-[50vh] items-center justify-center p-6"
      data-testid="kg-guide"
    >
      <div className="w-full max-w-lg rounded-lg border border-border bg-card p-6">
        <div className="flex items-center gap-2">
          <LucideNetwork className="size-5 shrink-0 text-muted-foreground" />
          <h2 className="text-base font-medium text-foreground">
            {t('kg.guide.title')}
          </h2>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          {t('kg.guide.description')}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {t('kg.guide.hint')}
        </p>
      </div>
    </div>
  );
}
