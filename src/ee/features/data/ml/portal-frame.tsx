import { LucideExternalLink, LucideLoader2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * aidevops 训练门户的 iframe 容器。
 *
 * 阶段一先嵌入现成门户（保留其完整功能），后续按 AgentUI 风格重写为原生页，
 * 届时只需替换本页组件、路由保持不变。
 *
 * 注意：devops 前端是独立应用（自管 `myapp_username` 登录态）。同源部署下
 * localStorage 共享，已登录过 devops 的用户可免二次登录；否则 iframe 内会落到
 * devops 登录页，此时用右上角「在新窗口打开」完成登录即可。
 */
export function AidevopsPortalFrame({
  path,
  title,
  testId,
}: {
  /** 门户内页面路径（拼接在基址之后，以 / 开头） */
  path: string;
  title: string;
  testId: string;
}) {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState(false);
  const base = (
    import.meta.env.VITE_AIDEVOPS_PORTAL_BASE || '/devops/frontend'
  ).replace(/\/+$/, '');
  const src = `${base}${path}`;

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid={testId}>
      <div className="flex shrink-0 items-center justify-between gap-3 pb-2">
        <span className="min-w-0 truncate text-sm text-text-secondary">
          {t('data.ml.portalHint')}
        </span>
        <a
          href={src}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex shrink-0 items-center gap-1 text-sm text-text-secondary hover:text-text-primary"
        >
          <LucideExternalLink className="size-4" />
          {t('data.ml.openInNewWindow')}
        </a>
      </div>
      <div className="relative min-h-0 flex-1">
        {!loaded && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-text-secondary">
            <LucideLoader2 className="size-4 animate-spin" />
            {t('data.ml.loading')}
          </div>
        )}
        <iframe
          src={src}
          title={title}
          className="size-full rounded-lg border border-border-default bg-bg-base"
          onLoad={() => setLoaded(true)}
          referrerPolicy="no-referrer"
          allow="clipboard-read; clipboard-write; fullscreen"
        />
      </div>
    </div>
  );
}
