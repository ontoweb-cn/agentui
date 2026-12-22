// 邮件通知配置页：管理员在线维护建号通知的 SMTP 参数与邮件品牌，
// 保存后 outbox 通知即时读现值生效；支持测试邮件自检与模板在线编辑。
import * as React from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  api,
  errorMessage,
  type NotifyTemplate,
  type SmtpSettingsBody,
  type SmtpSettings as SmtpSettingsData,
  type SmtpStats,
} from '@/services/uid/api';
import { hasPermission } from '@/services/uid/format';
import { Field, MutedText, PageHeader, Panel } from './components/page';
import { ErrorState, LoadingState } from './components/state';
import { useMe } from './hooks';

// labelKey 在渲染期经 t() 解析（词条见 src/pages/portal/locales）；纯英文选项无需翻译。
const LOCALE_OPTIONS = [
  { value: 'zh-CN', labelKey: 'common.chinese' },
  { value: 'en', label: 'English' },
];

const SSL_OPTIONS = [
  { value: 'auto', labelKey: 'portal.smtp.sslAuto' },
  { value: 'tls', labelKey: 'portal.smtp.sslTls' },
  { value: 'none', labelKey: 'portal.smtp.sslNone' },
];

const TEMPLATE_KIND_OPTIONS = [
  { value: 'initial_password', labelKey: 'portal.smtp.kindInitialPassword' },
  { value: 'email_changed_new', labelKey: 'portal.smtp.kindEmailChangedNew' },
  { value: 'email_changed_old', labelKey: 'portal.smtp.kindEmailChangedOld' },
  { value: 'test', labelKey: 'portal.smtp.kindTest' },
];

/** 顶部提示条：success 用于操作结果，warning 用于环境变量回落等部署侧提示。 */
function Notice({
  tone,
  children,
}: {
  tone: 'success' | 'warning' | 'error';
  children: React.ReactNode;
}) {
  return (
    <p
      role={
        tone === 'success' ? 'status' : tone === 'error' ? 'alert' : undefined
      }
      className={
        tone === 'success'
          ? 'rounded-md border border-state-success/30 bg-state-success/5 px-3 py-2 text-sm text-state-success'
          : tone === 'error'
            ? 'rounded-md border border-state-error/30 bg-state-error/5 px-3 py-2 text-sm text-state-error'
            : 'rounded-md border border-state-warning/30 bg-state-warning/5 px-3 py-2 text-sm text-state-warning'
      }
    >
      {children}
    </p>
  );
}

export default function SmtpSettingsPage() {
  const { t } = useTranslation();
  const me = useMe();
  const orgScope = me.scopes.some((scope) => scope.all);
  const canWrite = hasPermission(me.permissions, 'role:admin') && orgScope;

  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState('');
  const [saved, setSaved] = React.useState<SmtpSettingsData | null>(null);
  // 认证侧（auth/Casdoor）同步状态（uid-auth-smtp-sync：保存时 best-effort 上送）。
  const [authSync, setAuthSync] = React.useState<
    SmtpSettingsData['auth_sync'] | null
  >(null);
  const [envFallback, setEnvFallback] = React.useState(false);

  const [host, setHost] = React.useState('');
  const [port, setPort] = React.useState('465');
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [from, setFrom] = React.useState('');
  const [fromName, setFromName] = React.useState('');
  const [ssl, setSsl] = React.useState('auto');
  const [locale, setLocale] = React.useState('zh-CN');
  const [brandName, setBrandName] = React.useState('');
  const [logoUrl, setLogoUrl] = React.useState('');
  const [supportEmail, setSupportEmail] = React.useState('');
  const [supportPhone, setSupportPhone] = React.useState('');
  const [footerText, setFooterText] = React.useState('');
  const [preview, setPreview] = React.useState<{
    subject: string;
    html: string;
  } | null>(null);
  const [tplKind, setTplKind] = React.useState('initial_password');
  const [tplLocale, setTplLocale] = React.useState('zh-CN');
  const [tplSubject, setTplSubject] = React.useState('');
  const [tplBody, setTplBody] = React.useState('');
  const [tplMeta, setTplMeta] = React.useState<NotifyTemplate | null>(null);
  const [tplPreview, setTplPreview] = React.useState<{
    subject: string;
    html: string;
  } | null>(null);
  const [tplLoading, setTplLoading] = React.useState(false);
  const [tplError, setTplError] = React.useState('');
  // 未保存修改标记：切换事件/语言前必须确认，避免上千字的正文草稿被静默丢弃。
  const [tplDirty, setTplDirty] = React.useState(false);
  const tplLoadSeq = React.useRef(0);
  const [testTo, setTestTo] = React.useState('');

  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState('');
  const [formError, setFormError] = React.useState('');
  const [stats, setStats] = React.useState<SmtpStats | null>(null);
  const [statsError, setStatsError] = React.useState('');

  const loadStats = React.useCallback(async () => {
    try {
      const res = await api.getSmtpStats();
      setStats(res.data);
      setStatsError('');
    } catch (err) {
      // 统计失败不影响配置主流程，但必须显式提示，避免把“加载失败”误读为 0。
      setStats(null);
      setStatsError(errorMessage(err));
    }
  }, []);

  const load = React.useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.getSmtpSettings();
      const cfg = res.data;
      setSaved(cfg);
      setEnvFallback(Boolean(cfg.env_fallback));
      setHost(cfg.host || '');
      setPort(String(cfg.port || 465));
      setUsername(cfg.username || '');
      setFrom(cfg.from || '');
      setFromName(cfg.from_name || '');
      setSsl(cfg.ssl || 'auto');
      setLocale(cfg.locale || 'zh-CN');
      setBrandName(cfg.brand_name || '');
      setLogoUrl(cfg.logo_url || '');
      setSupportEmail(cfg.support_email || '');
      setSupportPhone(cfg.support_phone || '');
      setFooterText(cfg.footer_text || '');
      setPreview(null);
      setPassword(''); // 密码不回显；留空=保持已存值
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
    void loadStats();
  }, [load, loadStats]);

  const save = async () => {
    setFormError('');
    setMessage('');
    const portNum = Number(port);
    if (!Number.isInteger(portNum) || portNum <= 0) {
      setFormError(t('portal.smtp.errorPortInvalid'));
      return;
    }
    if (host !== '' && from.trim() === '') {
      setFormError(t('portal.smtp.errorFromRequired'));
      return;
    }
    setBusy(true);
    try {
      const body: SmtpSettingsBody = {
        host: host.trim(),
        port: portNum,
        username: username.trim(),
        from: from.trim(),
        from_name: fromName.trim(),
        ssl,
        locale,
        brand_name: brandName.trim(),
        logo_url: logoUrl.trim(),
        support_email: supportEmail.trim(),
        support_phone: supportPhone.trim(),
        footer_text: footerText.trim(),
      };
      if (password !== '') {
        body.password = password;
      }
      const res = await api.updateSmtpSettings(body);
      setSaved(res.data);
      setAuthSync(res.data?.auth_sync ?? null);
      setEnvFallback(Boolean(res.data.env_fallback));
      setPassword('');
      setMessage(
        host.trim() === ''
          ? t('portal.smtp.savedDisabled')
          : t('portal.smtp.savedEnabled'),
      );
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    setFormError('');
    setMessage('');
    if (testTo.trim() === '') {
      setFormError(t('portal.smtp.errorTestToRequired'));
      return;
    }
    setBusy(true);
    try {
      await api.testSmtpSettings(testTo.trim());
      setMessage(t('portal.smtp.testSent', { email: testTo.trim() }));
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const loadPreview = async () => {
    setFormError('');
    setMessage('');
    try {
      const res = await api.getSmtpPreview('initial_password');
      setPreview(res.data);
    } catch (err) {
      setFormError(errorMessage(err));
    }
  };

  const loadTemplate = React.useCallback(
    async (kind: string, nextLocale: string) => {
      const seq = ++tplLoadSeq.current;
      setTplLoading(true);
      setTplError('');
      // 切换事件/语言时先清空编辑器，避免加载失败或响应乱序时把旧模板保存到新选择下。
      setTplMeta(null);
      setTplSubject('');
      setTplBody('');
      setTplPreview(null);
      setTplDirty(false);
      try {
        const res = await api.getNotifyTemplate(kind, nextLocale);
        if (seq !== tplLoadSeq.current) {
          return;
        }
        setTplMeta(res.data);
        setTplSubject(res.data.subject);
        setTplBody(res.data.body);
        setTplDirty(false);
      } catch (err) {
        if (seq === tplLoadSeq.current) {
          setTplError(errorMessage(err));
        }
      } finally {
        if (seq === tplLoadSeq.current) {
          setTplLoading(false);
        }
      }
    },
    [],
  );

  React.useEffect(() => {
    void loadTemplate(tplKind, tplLocale);
  }, [loadTemplate, tplKind, tplLocale]);

  const tplReady =
    !!tplMeta && tplMeta.kind === tplKind && tplMeta.locale === tplLocale;
  const tplFields =
    tplKind === 'initial_password'
      ? [
          'OrgCode',
          'BrandName',
          'AccountName',
          'Password',
          'LogoURL',
          'SupportEmail',
          'SupportPhone',
          'FooterText',
        ]
      : [
          'OrgCode',
          'BrandName',
          'AccountName',
          'LogoURL',
          'SupportEmail',
          'SupportPhone',
          'FooterText',
        ];
  const tplFieldHint = t('portal.smtp.tplFieldHint', {
    vars: tplFields.map((field) => `{{.${field}}}`).join(' '),
  });

  const saveTemplate = async () => {
    if (!tplReady) {
      return;
    }
    setFormError('');
    setMessage('');
    setBusy(true);
    const seq = tplLoadSeq.current;
    try {
      const res = await api.saveNotifyTemplate({
        kind: tplKind,
        locale: tplLocale,
        subject: tplSubject,
        body: tplBody,
      });
      // 保存期间切换了事件/语言：丢弃旧选择的响应，避免污染新编辑器。
      if (seq !== tplLoadSeq.current) {
        return;
      }
      setTplMeta(res.data);
      setTplSubject(res.data.subject);
      setTplBody(res.data.body);
      setTplPreview(null);
      setTplDirty(false);
      setMessage(t('portal.smtp.templateSaved'));
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const resetTemplate = async () => {
    if (!tplReady) {
      return;
    }
    const ok = await confirmDialog({
      title: t('portal.smtp.confirmReset'),
      okClassName:
        'bg-state-error text-white hover:bg-state-error hover:text-white',
    });
    if (!ok) return;
    setFormError('');
    setMessage('');
    setBusy(true);
    const seq = tplLoadSeq.current;
    try {
      const res = await api.resetNotifyTemplate(tplKind, tplLocale);
      if (seq !== tplLoadSeq.current) {
        return;
      }
      setTplMeta(res.data);
      setTplSubject(res.data.subject);
      setTplBody(res.data.body);
      setTplPreview(null);
      setTplDirty(false);
      setMessage(t('portal.smtp.resetDone'));
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const previewTemplate = async () => {
    if (!tplReady) {
      return;
    }
    setFormError('');
    setMessage('');
    const seq = tplLoadSeq.current;
    try {
      const res = await api.previewNotifyTemplate({
        kind: tplKind,
        locale: tplLocale,
        subject: tplSubject,
        body: tplBody,
      });
      if (seq !== tplLoadSeq.current) {
        return;
      }
      setTplPreview(res.data);
    } catch (err) {
      setFormError(errorMessage(err));
    }
  };

  // 切换事件/语言前确认是否丢弃未保存草稿；取消时不更新受控值，选择保持原样。
  const changeTplKind = async (next: string) => {
    if (next === tplKind) {
      return;
    }
    if (tplDirty) {
      const ok = await confirmDialog({
        title: t('portal.smtp.confirmDiscard'),
      });
      if (!ok) return;
    }
    setTplKind(next);
  };

  const changeTplLocale = async (next: string) => {
    if (next === tplLocale) {
      return;
    }
    if (tplDirty) {
      const ok = await confirmDialog({
        title: t('portal.smtp.confirmDiscard'),
      });
      if (!ok) return;
    }
    setTplLocale(next);
  };

  if (loading) {
    return <LoadingState label={t('portal.smtp.loading')} />;
  }
  if (loadError) {
    return <ErrorState message={loadError} onRetry={() => void load()} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('portal.nav.smtpSettings')}
        description={t('portal.smtp.description')}
      />

      {envFallback && !saved?.host ? (
        <Notice tone="warning">{t('portal.smtp.envFallbackNotice')}</Notice>
      ) : null}
      {message ? <Notice tone="success">{message}</Notice> : null}
      {authSync && !authSync.error ? (
        <Notice tone="success">
          {t('portal.smtp.authSyncDone', {
            provider: authSync.provider,
            apps: authSync.bound
              ? t('portal.smtp.authSyncBound')
              : t('portal.smtp.authSyncAlready'),
          })}
        </Notice>
      ) : null}
      {authSync?.error ? (
        <Notice tone="error">
          {t('portal.smtp.authSyncError', {
            provider: authSync.provider,
            error: authSync.error,
          })}
        </Notice>
      ) : null}
      {formError ? (
        <p role="alert" className="text-sm text-state-error">
          {formError}
        </p>
      ) : null}

      {!canWrite ? (
        <Notice tone="warning">{t('portal.smtp.readOnlyNotice')}</Notice>
      ) : null}

      <Panel
        title={t('portal.smtp.recentTitle')}
        extra={<MutedText>{t('portal.smtp.recentExtra')}</MutedText>}
      >
        <p className="text-sm text-text-secondary">
          {t('portal.smtp.recentDescription')}
        </p>
        {statsError ? (
          <p role="alert" className="mt-2 text-sm text-state-error">
            {t('portal.smtp.statsLoadFailed', { error: statsError })}
          </p>
        ) : null}
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { key: 'done', labelKey: 'portal.smtp.statsDone' },
            { key: 'skipped', labelKey: 'portal.smtp.statsSkipped' },
            { key: 'failed', labelKey: 'portal.smtp.statsFailed' },
            { key: 'total', labelKey: 'portal.smtp.statsTotal' },
          ].map((item) => (
            <div
              key={item.key}
              className="rounded-md border border-border-button bg-bg-secondary px-3 py-2"
            >
              <span className="block text-xs text-text-secondary">
                {t(item.labelKey)}
              </span>
              <strong className="mt-1 block text-lg font-semibold text-text-primary">
                {stats ? stats[item.key as keyof SmtpStats] : '—'}
              </strong>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title={t('portal.smtp.smtpPanelTitle')}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('portal.smtp.hostLabel')}>
            <Input
              value={host}
              onChange={(event) => setHost(event.target.value)}
              placeholder={t('portal.smtp.hostPlaceholder')}
              disabled={!canWrite}
            />
          </Field>
          <Field label={t('portal.smtp.portLabel')}>
            <Input
              value={port}
              inputMode="numeric"
              onChange={(event) => setPort(event.target.value)}
              disabled={!canWrite}
            />
          </Field>
          <Field label={t('portal.smtp.usernameLabel')}>
            <Input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              disabled={!canWrite}
            />
          </Field>
          <Field label={t('portal.smtp.passwordLabel')}>
            <Input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={
                saved?.password_set
                  ? t('portal.smtp.passwordSetPlaceholder')
                  : t('portal.smtp.passwordRequiredPlaceholder')
              }
              disabled={!canWrite}
            />
          </Field>
          <Field label={t('portal.smtp.fromLabel')}>
            <Input
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              placeholder="noreply@example.edu.cn"
              disabled={!canWrite}
            />
          </Field>
          <Field label={t('portal.smtp.fromNameLabel')}>
            <Input
              value={fromName}
              onChange={(event) => setFromName(event.target.value)}
              disabled={!canWrite}
            />
          </Field>
          <Field label={t('portal.smtp.sslLabel')} className="sm:col-span-2">
            <Select value={ssl} onValueChange={setSsl} disabled={!canWrite}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SSL_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {t(option.labelKey)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={() => void save()}
            disabled={busy || !canWrite}
            title={t('portal.smtp.saveAllTitle')}
          >
            {busy ? t('portal.smtp.saving') : t('portal.smtp.saveAll')}
          </Button>
        </div>
      </Panel>

      <Panel title={t('portal.smtp.brandPanelTitle')}>
        <p className="text-sm text-text-secondary">
          {t('portal.smtp.brandDescription')}
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label={t('portal.smtp.localeLabel')}>
            <Select
              value={locale}
              onValueChange={setLocale}
              disabled={!canWrite}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LOCALE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.labelKey ? t(option.labelKey) : option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t('portal.smtp.brandNameLabel')}>
            <Input
              value={brandName}
              onChange={(event) => setBrandName(event.target.value)}
              placeholder={t('portal.smtp.brandNamePlaceholder')}
              disabled={!canWrite}
            />
          </Field>
          <Field label={t('portal.smtp.logoUrlLabel')}>
            <Input
              value={logoUrl}
              onChange={(event) => setLogoUrl(event.target.value)}
              placeholder="https://example.edu.cn/logo.png"
              disabled={!canWrite}
            />
          </Field>
          <Field label={t('portal.smtp.supportEmailLabel')}>
            <Input
              value={supportEmail}
              onChange={(event) => setSupportEmail(event.target.value)}
              placeholder="help@example.edu.cn"
              disabled={!canWrite}
            />
          </Field>
          <Field label={t('portal.smtp.supportPhoneLabel')}>
            <Input
              value={supportPhone}
              onChange={(event) => setSupportPhone(event.target.value)}
              placeholder="027-00000000"
              disabled={!canWrite}
            />
          </Field>
          <Field label={t('portal.smtp.footerTextLabel')}>
            <Input
              value={footerText}
              onChange={(event) => setFooterText(event.target.value)}
              placeholder={t('portal.smtp.footerTextPlaceholder')}
              disabled={!canWrite}
            />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={() => void save()}
            disabled={busy || !canWrite}
            title={t('portal.smtp.saveAllTitle')}
          >
            {busy ? t('portal.smtp.saving') : t('portal.smtp.saveAll')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadPreview()}
            disabled={busy}
          >
            {t('portal.smtp.previewActivation')}
          </Button>
        </div>
        {preview ? (
          <div className="mt-4 flex flex-col gap-2">
            <MutedText>
              {t('portal.smtp.subjectLine', { subject: preview.subject })}
            </MutedText>
            <iframe
              title={t('portal.smtp.mailPreviewTitle')}
              sandbox=""
              srcDoc={preview.html}
              className="min-h-[320px] w-full rounded-lg border border-border-button bg-white"
            />
          </div>
        ) : null}
      </Panel>

      <Panel title={t('portal.smtp.templatePanelTitle')}>
        <p className="text-sm text-text-secondary">
          {t('portal.smtp.templateDescription')}
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label={t('portal.smtp.tplKindLabel')}>
            <Select
              value={tplKind}
              onValueChange={changeTplKind}
              disabled={!canWrite || tplLoading || busy}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TEMPLATE_KIND_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {t(option.labelKey)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t('portal.smtp.tplLocaleLabel')}>
            <Select
              value={tplLocale}
              onValueChange={changeTplLocale}
              disabled={!canWrite || tplLoading || busy}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LOCALE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.labelKey ? t(option.labelKey) : option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field
            label={t('portal.smtp.tplSubjectLabel')}
            className="sm:col-span-2"
          >
            <Input
              value={tplSubject}
              onChange={(event) => {
                setTplSubject(event.target.value);
                setTplDirty(true);
              }}
              disabled={!canWrite || tplLoading}
            />
          </Field>
          <Field
            label={t('portal.smtp.tplBodyLabel')}
            className="sm:col-span-2"
          >
            <Textarea
              value={tplBody}
              onChange={(event) => {
                setTplBody(event.target.value);
                setTplDirty(true);
              }}
              disabled={!canWrite || tplLoading}
              rows={14}
              spellCheck={false}
              className="font-mono text-xs leading-relaxed"
            />
          </Field>
        </div>
        <p className="mt-2 text-xs text-text-tertiary">{tplFieldHint}</p>
        <p className="mt-1 text-xs text-text-secondary">
          {tplLoading
            ? t('portal.smtp.tplLoading')
            : !tplReady
              ? t('portal.smtp.tplNotLoaded')
              : tplMeta?.is_custom
                ? t('portal.smtp.tplCustom', {
                    meta:
                      [tplMeta.updated_by, tplMeta.updated_at]
                        .filter(Boolean)
                        .join(t('portal.smtp.metaSeparator')) ||
                      t('portal.smtp.tplCustomSaved'),
                  })
                : t('portal.smtp.tplBuiltin')}
          {tplDirty ? t('portal.smtp.tplDirtySuffix') : ''}
        </p>
        {tplError ? (
          <p role="alert" className="mt-2 text-sm text-state-error">
            {tplError}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={() => void saveTemplate()}
            disabled={busy || !canWrite || tplLoading || !tplReady}
          >
            {t('portal.smtp.saveTemplate')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void resetTemplate()}
            disabled={busy || !canWrite || !tplReady || !tplMeta?.is_custom}
          >
            {t('portal.smtp.resetDefault')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void previewTemplate()}
            disabled={busy || tplLoading || !tplReady}
          >
            {t('portal.smtp.previewDraft')}
          </Button>
        </div>
        {tplPreview ? (
          <div className="mt-4 flex flex-col gap-2">
            <MutedText>
              {t('portal.smtp.subjectLine', { subject: tplPreview.subject })}
            </MutedText>
            <iframe
              title={t('portal.smtp.tplPreviewTitle')}
              sandbox=""
              srcDoc={tplPreview.html}
              className="min-h-[320px] w-full rounded-lg border border-border-button bg-white"
            />
          </div>
        ) : null}
      </Panel>

      <Panel title={t('portal.smtp.sendTest')}>
        <p className="text-sm text-text-secondary">
          {t('portal.smtp.testDescription')}
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label={t('portal.smtp.testToLabel')}>
            <Input
              value={testTo}
              onChange={(event) => setTestTo(event.target.value)}
              placeholder="me@example.edu.cn"
              disabled={!canWrite}
            />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void sendTest()}
            disabled={busy || !canWrite}
          >
            {busy ? t('portal.smtp.sending') : t('portal.smtp.sendTest')}
          </Button>
        </div>
      </Panel>
    </div>
  );
}
