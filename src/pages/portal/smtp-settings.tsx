// 邮件通知配置页：管理员在线维护建号通知的 SMTP 参数与邮件品牌，
// 保存后 outbox 通知即时读现值生效；支持测试邮件自检与模板在线编辑。
import * as React from 'react';

import { Button } from '@/components/ui/button';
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

const LOCALE_OPTIONS = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en', label: 'English' },
];

const SSL_OPTIONS = [
  { value: 'auto', label: 'auto（按端口自动：465 隐式 TLS / 587 STARTTLS）' },
  { value: 'tls', label: 'tls（强制隐式 TLS）' },
  { value: 'none', label: 'none（不加密，仅内网）' },
];

const TEMPLATE_KIND_OPTIONS = [
  { value: 'initial_password', label: '开通通知' },
  { value: 'email_changed_new', label: '邮箱变更（新邮箱）' },
  { value: 'email_changed_old', label: '邮箱变更（旧邮箱）' },
  { value: 'test', label: '测试邮件' },
];

/** 顶部提示条：success 用于操作结果，warning 用于环境变量回落等部署侧提示。 */
function Notice({
  tone,
  children,
}: {
  tone: 'success' | 'warning';
  children: React.ReactNode;
}) {
  return (
    <p
      role={tone === 'success' ? 'status' : undefined}
      className={
        tone === 'success'
          ? 'rounded-md border border-state-success/30 bg-state-success/5 px-3 py-2 text-sm text-state-success'
          : 'rounded-md border border-state-warning/30 bg-state-warning/5 px-3 py-2 text-sm text-state-warning'
      }
    >
      {children}
    </p>
  );
}

export default function SmtpSettingsPage() {
  const me = useMe();
  const orgScope = me.scopes.some((scope) => scope.all);
  const canWrite = hasPermission(me.permissions, 'role:admin') && orgScope;

  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState('');
  const [saved, setSaved] = React.useState<SmtpSettingsData | null>(null);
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
      setFormError('端口必须是正整数');
      return;
    }
    if (host !== '' && from.trim() === '') {
      setFormError('启用通知时发件地址（from）必填');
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
      setEnvFallback(Boolean(res.data.env_fallback));
      setPassword('');
      setMessage(
        host.trim() === ''
          ? '已保存，通知处于关闭状态'
          : '已保存，建号通知即时按新配置发送',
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
      setFormError('请填写测试收件邮箱');
      return;
    }
    setBusy(true);
    try {
      await api.testSmtpSettings(testTo.trim());
      setMessage(`测试邮件已发送至 ${testTo.trim()}，请查收`);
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
  const tplFieldHint = `可用变量：${tplFields
    .map((field) => `{{.${field}}}`)
    .join(' ')}`;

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
      setMessage('模板已保存，后续通知即时生效');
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
    if (!window.confirm('确定恢复内置默认模板？当前自定义内容将被删除。')) {
      return;
    }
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
      setMessage('已恢复内置默认模板');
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
  const changeTplKind = (next: string) => {
    if (next === tplKind) {
      return;
    }
    if (
      tplDirty &&
      !window.confirm('当前模板有未保存的修改，切换后将被丢弃。确定继续？')
    ) {
      return;
    }
    setTplKind(next);
  };

  const changeTplLocale = (next: string) => {
    if (next === tplLocale) {
      return;
    }
    if (
      tplDirty &&
      !window.confirm('当前模板有未保存的修改，切换后将被丢弃。确定继续？')
    ) {
      return;
    }
    setTplLocale(next);
  };

  if (loading) {
    return <LoadingState label="正在加载邮件通知配置…" />;
  }
  if (loadError) {
    return <ErrorState message={loadError} onRetry={() => void load()} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="邮件通知"
        description="建号开通邮件的 SMTP 发件配置与邮件品牌。保存后即时生效（无需重启）；未在此保存配置时，若部署侧设置了 UID_SMTP_* 环境变量则按其回落发送。"
      />

      {envFallback && !saved?.host ? (
        <Notice tone="warning">
          当前未保存配置，通知由部署侧环境变量（UID_SMTP_*）回落提供；在此保存后将优先使用下方设置。
        </Notice>
      ) : null}
      {message ? <Notice tone="success">{message}</Notice> : null}
      {formError ? (
        <p role="alert" className="text-sm text-state-error">
          {formError}
        </p>
      ) : null}

      {!canWrite ? (
        <Notice tone="warning">
          只读：需要校级管理员（role:admin）权限才能修改。
        </Notice>
      ) : null}

      <Panel
        title="最近通知"
        extra={<MutedText>最近 1000 条建号/重置通知</MutedText>}
      >
        <p className="text-sm text-text-secondary">
          建号与重置通知的发送结果。失败持续出现时，请检查下方配置并发送测试邮件。
        </p>
        {statsError ? (
          <p role="alert" className="mt-2 text-sm text-state-error">
            统计加载失败：{statsError}
          </p>
        ) : null}
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { key: 'done', label: '已发送' },
            { key: 'skipped', label: '未发送' },
            { key: 'failed', label: '失败' },
            { key: 'total', label: '合计' },
          ].map((item) => (
            <div
              key={item.key}
              className="rounded-md border border-border-button bg-bg-secondary px-3 py-2"
            >
              <span className="block text-xs text-text-secondary">
                {item.label}
              </span>
              <strong className="mt-1 block text-lg font-semibold text-text-primary">
                {stats ? stats[item.key as keyof SmtpStats] : '—'}
              </strong>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="SMTP 发件配置">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="SMTP 主机">
            <Input
              value={host}
              onChange={(event) => setHost(event.target.value)}
              placeholder="留空 = 关闭通知"
              disabled={!canWrite}
            />
          </Field>
          <Field label="端口">
            <Input
              value={port}
              inputMode="numeric"
              onChange={(event) => setPort(event.target.value)}
              disabled={!canWrite}
            />
          </Field>
          <Field label="认证用户名">
            <Input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              disabled={!canWrite}
            />
          </Field>
          <Field label="认证密码 / 授权码">
            <Input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={
                saved?.password_set ? '已配置，留空保持不变' : '首次保存必填'
              }
              disabled={!canWrite}
            />
          </Field>
          <Field label="发件地址（from）">
            <Input
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              placeholder="noreply@example.edu.cn"
              disabled={!canWrite}
            />
          </Field>
          <Field label="发件人显示名">
            <Input
              value={fromName}
              onChange={(event) => setFromName(event.target.value)}
              disabled={!canWrite}
            />
          </Field>
          <Field label="加密方式" className="sm:col-span-2">
            <Select value={ssl} onValueChange={setSsl} disabled={!canWrite}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SSL_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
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
            title="同时保存本页 SMTP 配置与品牌/语言设置"
          >
            {busy ? '保存中…' : '保存全部配置'}
          </Button>
        </div>
      </Panel>

      <Panel title="品牌与语言">
        <p className="text-sm text-text-secondary">
          用于开通通知、密码重置与邮箱变更邮件；保存后即时生效。预览使用已保存配置与固定占位密码。
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="邮件语言">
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
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="品牌名称">
            <Input
              value={brandName}
              onChange={(event) => setBrandName(event.target.value)}
              placeholder="留空 = 组织编码"
              disabled={!canWrite}
            />
          </Field>
          <Field label="Logo 图片 URL">
            <Input
              value={logoUrl}
              onChange={(event) => setLogoUrl(event.target.value)}
              placeholder="https://example.edu.cn/logo.png"
              disabled={!canWrite}
            />
          </Field>
          <Field label="技术支持邮箱">
            <Input
              value={supportEmail}
              onChange={(event) => setSupportEmail(event.target.value)}
              placeholder="help@example.edu.cn"
              disabled={!canWrite}
            />
          </Field>
          <Field label="技术支持电话">
            <Input
              value={supportPhone}
              onChange={(event) => setSupportPhone(event.target.value)}
              placeholder="027-00000000"
              disabled={!canWrite}
            />
          </Field>
          <Field label="邮件落款">
            <Input
              value={footerText}
              onChange={(event) => setFooterText(event.target.value)}
              placeholder="留空 = 系统自动发送提示"
              disabled={!canWrite}
            />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={() => void save()}
            disabled={busy || !canWrite}
            title="同时保存本页 SMTP 配置与品牌/语言设置"
          >
            {busy ? '保存中…' : '保存全部配置'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadPreview()}
            disabled={busy}
          >
            预览开通邮件
          </Button>
        </div>
        {preview ? (
          <div className="mt-4 flex flex-col gap-2">
            <MutedText>主题：{preview.subject}</MutedText>
            <iframe
              title="邮件预览"
              sandbox=""
              srcDoc={preview.html}
              className="min-h-[320px] w-full rounded-lg border border-border-button bg-white"
            />
          </div>
        ) : null}
      </Panel>

      <Panel title="模板编辑">
        <p className="text-sm text-text-secondary">
          按事件与语言覆盖内置模板；保存后即时生效。主题使用
          text/template，正文使用 HTML 模板，仅允许下列变量；Password
          仅开通通知可用且必须原样出现在可见文本中。预览使用当前草稿与固定占位密码。
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="通知事件">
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
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="模板语言">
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
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="主题" className="sm:col-span-2">
            <Input
              value={tplSubject}
              onChange={(event) => {
                setTplSubject(event.target.value);
                setTplDirty(true);
              }}
              disabled={!canWrite || tplLoading}
            />
          </Field>
          <Field label="正文（HTML 模板）" className="sm:col-span-2">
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
            ? '模板加载中…'
            : !tplReady
              ? '模板未加载，请重新选择事件或语言'
              : tplMeta?.is_custom
                ? `当前为自定义模板（${
                    [tplMeta.updated_by, tplMeta.updated_at]
                      .filter(Boolean)
                      .join('，') || '已保存'
                  }）`
                : '当前为内置默认模板'}
          {tplDirty ? '（有未保存修改）' : ''}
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
            保存模板
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void resetTemplate()}
            disabled={busy || !canWrite || !tplReady || !tplMeta?.is_custom}
          >
            恢复默认
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void previewTemplate()}
            disabled={busy || tplLoading || !tplReady}
          >
            预览草稿
          </Button>
        </div>
        {tplPreview ? (
          <div className="mt-4 flex flex-col gap-2">
            <MutedText>主题：{tplPreview.subject}</MutedText>
            <iframe
              title="模板预览"
              sandbox=""
              srcDoc={tplPreview.html}
              className="min-h-[320px] w-full rounded-lg border border-border-button bg-white"
            />
          </div>
        ) : null}
      </Panel>

      <Panel title="发送测试邮件">
        <p className="text-sm text-text-secondary">
          使用上方已保存的配置向指定邮箱发送测试邮件（保存后再测试）。
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="测试收件邮箱">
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
            {busy ? '发送中…' : '发送测试邮件'}
          </Button>
        </div>
      </Panel>
    </div>
  );
}
