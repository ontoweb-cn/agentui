import SvgIcon from '@/components/svg-icon';
import { useAuth } from '@/hooks/auth-hooks';
import {
  useAuthMode,
  useLogin,
  useLoginChannels,
  useLoginWithChannel,
  useRegister,
} from '@/hooks/use-login-request';
import { useSystemConfig } from '@/hooks/use-system-request';
import { rsaPsw } from '@/utils';
import { useContext, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import Spotlight from '@/components/spotlight';
import { Button, ButtonLoading } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { brandAppName, brandLogo, brandTitle } from '@/utils/brand';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, UseFormReturn } from 'react-hook-form';
import { z } from 'zod';
import { NICKNAME_PATTERN } from '../user-setting/profile/constants';
import { BgSvg } from './bg';
import FlipCard3D, { FlipFaceContext } from './card';
import './index.less';

type LoginFormContentProps = {
  isLoginPage: boolean;
  title: string;
  form: UseFormReturn<any>;
  loading: boolean;
  onCheck: (params: any) => Promise<void>;
  changeTitle: () => void;
  registerEnabled: boolean;
  channels: { channel: string; icon?: string; display_name: string }[];
  handleLoginWithChannel: (channel: string) => void;
  t: ReturnType<typeof useTranslation>['t'];
  disablePasswordLogin?: boolean;
  isEnterprise?: boolean;
};

function LoginFormContent({
  isLoginPage,
  title,
  form,
  loading,
  onCheck,
  changeTitle,
  registerEnabled,
  channels,
  handleLoginWithChannel,
  t,
  disablePasswordLogin,
  isEnterprise,
}: LoginFormContentProps) {
  const face = useContext(FlipFaceContext);
  const isActiveFace = isLoginPage ? face === 'front' : face === 'back';

  return (
    <div className="flex flex-col items-center justify-center w-full">
      <div className="text-center mb-8">
        <h2 className="text-xl font-semibold text-text-primary">
          {title === 'login' ? t('loginTitle') : t('signUpTitle')}
        </h2>
      </div>
      <div className=" w-full max-w-[540px] bg-bg-component backdrop-blur-xs rounded-xl shadow-xl pt-14 pl-10 pr-10 pb-2 border border-border-button ">
        {!disablePasswordLogin && (
          <Form {...form}>
            <form
              className="flex flex-col gap-8 text-text-primary "
              data-testid="auth-form"
              data-active={isActiveFace ? 'true' : undefined}
              onSubmit={
                isActiveFace
                  ? form.handleSubmit(onCheck)
                  : (event) => event.preventDefault()
              }
            >
              {isEnterprise ? (
                <FormField
                  control={form.control}
                  name="login_name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel required>{t('loginNameLabel')}</FormLabel>
                      <FormControl>
                        <Input
                          data-testid="auth-email"
                          placeholder={t('loginNamePlaceholder')}
                          autoComplete="username"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : (
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel required>{t('emailLabel')}</FormLabel>
                      <FormControl>
                        <Input
                          data-testid="auth-email"
                          placeholder={t('emailPlaceholder')}
                          autoComplete="email"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
              {title === 'register' &&
                (isEnterprise ? (
                  <FormField
                    control={form.control}
                    name="display_name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel required>{t('displayNameLabel')}</FormLabel>
                        <FormControl>
                          <Input
                            data-testid="auth-nickname"
                            placeholder={t('displayNamePlaceholder')}
                            autoComplete="name"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                ) : (
                  <FormField
                    control={form.control}
                    name="nickname"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel required>{t('nicknameLabel')}</FormLabel>
                        <FormControl>
                          <Input
                            data-testid="auth-nickname"
                            placeholder={t('nicknamePlaceholder')}
                            autoComplete="username"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                ))}

              {title === 'register' && isEnterprise && (
                <FormField
                  control={form.control}
                  name="invite_code"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('inviteCodeLabel')}</FormLabel>
                      <FormControl>
                        <Input
                          data-testid="auth-invite-code"
                          placeholder={t('inviteCodePlaceholder')}
                          autoComplete="off"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}

              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel required>{t('passwordLabel')}</FormLabel>
                    <FormControl>
                      <div className="relative">
                        <Input
                          data-testid="auth-password"
                          type={'password'}
                          placeholder={t('passwordPlaceholder')}
                          autoComplete={
                            title === 'login'
                              ? 'current-password'
                              : 'new-password'
                          }
                          {...field}
                        />
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {title === 'login' && (
                <FormField
                  control={form.control}
                  name="remember"
                  render={({ field }) => (
                    <FormItem>
                      <div className="flex gap-2 group">
                        <FormControl>
                          <Checkbox
                            checked={field.value}
                            onCheckedChange={(checked) => {
                              field.onChange(checked);
                            }}
                            className="group-hover:border-border-default group-hover:bg-border-button"
                          />
                        </FormControl>
                        <FormLabel
                          className={cn('cursor-pointer', {
                            'text-text-disabled': !field.value,
                            'text-text-primary': field.value,
                          })}
                        >
                          {t('rememberMe')}
                        </FormLabel>
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
              <ButtonLoading
                data-testid="auth-submit"
                type={isActiveFace ? 'submit' : 'button'}
                disabled={!isActiveFace}
                loading={loading}
                className="bg-metallic-gradient border-b-[#11C566] border-b-2 hover:bg-metallic-gradient hover:border-b-[#32F08C] w-full my-8"
              >
                {title === 'login' ? t('login') : t('continue')}
              </ButtonLoading>
            </form>
          </Form>
        )}

        {title === 'login' && channels && channels.length > 0 && (
          <div className={disablePasswordLogin ? 'py-8' : 'mt-3 border'}>
            {channels.map((item) => (
              <Button
                variant={'transparent'}
                key={item.channel}
                onClick={() => handleLoginWithChannel(item.channel)}
                style={{ marginTop: 10 }}
                className={disablePasswordLogin ? 'w-full' : ''}
              >
                <div className="flex items-center">
                  <SvgIcon
                    name={item.icon || 'sso'}
                    width={20}
                    height={20}
                    style={{ marginRight: 5 }}
                  />
                  Sign in with {item.display_name}
                </div>
              </Button>
            ))}
          </div>
        )}

        {!disablePasswordLogin && title === 'login' && registerEnabled && (
          <div className="mt-10 text-right">
            <p className="text-text-disabled text-sm">
              {t('signInTip')}
              <Button
                data-testid="auth-toggle-register"
                variant={'transparent'}
                onClick={changeTitle}
                className="text-accent-primary-text/90 hover:text-accent-primary-text hover:bg-transparent font-medium border-none transition-colors duration-200"
              >
                {t('signUp')}
              </Button>
            </p>
          </div>
        )}
        {!disablePasswordLogin && title === 'register' && (
          <div className="mt-10 text-right">
            <p className="text-text-disabled text-sm">
              {t('signUpTip')}
              <Button
                data-testid="auth-toggle-login"
                variant={'transparent'}
                onClick={changeTitle}
                className="text-accent-primary-text/90 hover:text-accent-primary-text hover:bg-transparent font-medium border-none transition-colors duration-200"
              >
                {t('login')}
              </Button>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

const Login = () => {
  const [title, setTitle] = useState('login');
  const navigate = useNavigate();
  const { login, loading: signLoading } = useLogin();
  const { register, loading: registerLoading } = useRegister();
  const { channels, loading: channelsLoading } = useLoginChannels();
  const { login: loginWithChannel, loading: loginWithChannelLoading } =
    useLoginWithChannel();
  const {
    authMode,
    postLoginPath,
    loading: authModeLoading,
    sso,
  } = useAuthMode();
  const { t, i18n } = useTranslation('translation', { keyPrefix: 'login' });
  const { t: tSetting } = useTranslation('translation', {
    keyPrefix: 'setting',
  });
  const [isLoginPage, setIsLoginPage] = useState(true);
  const isEnterprise = authMode === 'intellect-enterprise';

  const loading =
    signLoading ||
    registerLoading ||
    channelsLoading ||
    loginWithChannelLoading ||
    authModeLoading;
  const { config } = useSystemConfig();
  const registerEnabled = config?.registerEnabled !== 0;

  const { isLogin } = useAuth();
  useEffect(() => {
    if (isLogin) {
      // gap-audit P0-6：子路径部署落点由 BFF 下发（/auth/config.postLoginPath）
      navigate(postLoginPath);
    }
  }, [isLogin, navigate, postLoginPath]);

  // agentui-sso-logout-loop(B1)：SSO 发起失败由 BFF 302 回登录页并携带 ssoError，
  // 此处展示一次性提示并清理地址栏参数。
  const [ssoNotice] = useState(
    () => new URLSearchParams(window.location.search).get('ssoError') || '',
  );
  useEffect(() => {
    if (ssoNotice) {
      // 只清除 ssoError，保留 ssoFallback/local：刷新后仍应停留在本地入口，
      // 否则失败回跳会在刷新后重新触发自动跳转。
      const url = new URL(window.location.href);
      url.searchParams.delete('ssoError');
      window.history.replaceState(
        {},
        '',
        `${url.pathname}${url.search}${url.hash}`,
      );
    }
  }, [ssoNotice]);

  // 回调失败回跳标记：强制展示本地入口，且不再自动跳转。
  const [ssoFallback] = useState(
    () =>
      new URLSearchParams(window.location.search).get('ssoFallback') === '1',
  );
  // 运维应急入口：不展示链接，仅在显式访问时生效。
  const [ssoLocal] = useState(
    () => new URLSearchParams(window.location.search).get('local') === '1',
  );

  const channelsReady = useMemo(
    () => (channels || []).filter((item) => item.ready !== false),
    [channels],
  );
  const [autoRedirecting, setAutoRedirecting] = useState(false);
  // F-SSO-UX-01：30s 防循环窗口内的静默抑制会让页面看起来"卡死"——置位后
  // 在渠道区显示可见提示（含倒计时），窗口过期自动重试一次。
  const [autoRedirectSuppressed, setAutoRedirectSuppressed] = useState(false);
  const [suppressRemainingSec, setSuppressRemainingSec] = useState(0);
  const [dedupTick, setDedupTick] = useState(0);

  // 自动跳转：只在 SSO 开启、开关打开、渠道就绪且无失败标记时触发。
  useEffect(() => {
    if (!isEnterprise || !sso.enabled || !sso.autoRedirect) return;
    if (isLogin) return;
    if (ssoNotice || ssoFallback || ssoLocal) return;
    if (channelsLoading || authModeLoading) return;
    const ready = channelsReady;
    const provider =
      sso.defaultProvider &&
      ready.some((c) => c.channel === sso.defaultProvider)
        ? sso.defaultProvider
        : ready.length === 1
          ? ready[0].channel
          : '';
    if (!provider) return;
    // 30 秒内只自动跳一次（跨标签页共享），防止失败往复。窗口内给出倒计时
    // 提示，并在窗口过期后自动重试一次——否则页面只在挂载时评估一次，
    // 用户会被永久卡在本地登录页（F-SSO-UX-01 生产实测）。
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let countdownTimer: ReturnType<typeof setInterval> | undefined;
    try {
      const last = Number(localStorage.getItem('sso_auto_redirect_at') || 0);
      const elapsed = Date.now() - last;
      if (elapsed < 30_000) {
        const remainMs = 30_000 - elapsed;
        setAutoRedirectSuppressed(true);
        setSuppressRemainingSec(Math.ceil(remainMs / 1000));
        countdownTimer = setInterval(() => {
          setSuppressRemainingSec(
            Math.max(0, Math.ceil((last + 30_000 - Date.now()) / 1000)),
          );
        }, 1000);
        retryTimer = setTimeout(() => {
          setAutoRedirectSuppressed(false);
          setDedupTick((t) => t + 1);
        }, remainMs + 200);
        return () => {
          clearInterval(countdownTimer);
          clearTimeout(retryTimer);
        };
      }
      localStorage.setItem('sso_auto_redirect_at', String(Date.now()));
    } catch {
      /* localStorage 不可用时仍允许一次跳转 */
    }
    setAutoRedirectSuppressed(false);
    setAutoRedirecting(true);
    void loginWithChannel(provider);
  }, [
    dedupTick,
    isEnterprise,
    sso.enabled,
    sso.autoRedirect,
    sso.defaultProvider,
    isLogin,
    ssoNotice,
    ssoFallback,
    ssoLocal,
    channelsLoading,
    authModeLoading,
    channelsReady,
    loginWithChannel,
  ]);

  const handleLoginWithChannel = async (channel: string) => {
    await loginWithChannel(channel);
  };

  const changeTitle = () => {
    setIsLoginPage(title !== 'login');
    if (title === 'login' && !registerEnabled) {
      return;
    }

    setTimeout(() => {
      setTitle(title === 'login' ? 'register' : 'login');
    }, 200);
  };

  const FormSchema = z
    .object({
      nickname: z.string().optional(),
      display_name: z.string().optional(),
      /** 企业注册邀请码(可选;是否必填由网关部署裁决,缺失时网关 400 并透出指引) */
      invite_code: z.string().optional(),
      login_name: z.string().optional(),
      email: z.string().optional(),
      password: z.string().min(1, { message: t('passwordPlaceholder') }),
      remember: z.boolean().optional(),
    })
    .superRefine((data, ctx) => {
      if (isEnterprise) {
        // 企业版:login_name 必填
        if (!data.login_name || data.login_name.length < 1) {
          ctx.addIssue({
            path: ['login_name'],
            message: t('loginNamePlaceholder'),
            code: z.ZodIssueCode.custom,
          });
        }
        if (title === 'register') {
          if (!data.display_name || data.display_name.length < 1) {
            ctx.addIssue({
              path: ['display_name'],
              message: t('displayNamePlaceholder'),
              code: z.ZodIssueCode.custom,
            });
          }
        }
      } else {
        // 社区版:email 必填 + 格式校验
        if (!data.email || data.email.length < 1) {
          ctx.addIssue({
            path: ['email'],
            message: t('emailPlaceholder'),
            code: z.ZodIssueCode.custom,
          });
        } else if (!z.string().email().safeParse(data.email).success) {
          ctx.addIssue({
            path: ['email'],
            message: t('emailPlaceholder'),
            code: z.ZodIssueCode.custom,
          });
        }
        if (title === 'register') {
          if (!data.nickname) {
            ctx.addIssue({
              path: ['nickname'],
              message: 'nicknamePlaceholder',
              code: z.ZodIssueCode.custom,
            });
            return;
          }
          if (!NICKNAME_PATTERN.test(data.nickname)) {
            ctx.addIssue({
              path: ['nickname'],
              message: tSetting('usernameInvalidCharacters'),
              code: z.ZodIssueCode.custom,
            });
          }
        }
      }
    });
  type FormValues = z.infer<typeof FormSchema>;
  const form = useForm<FormValues>({
    defaultValues: {
      nickname: '',
      display_name: '',
      invite_code: '',
      login_name: '',
      email: '',
      password: '',
      remember: false,
    },
    resolver: zodResolver(FormSchema),
  });

  const onCheck = async (params: FormValues) => {
    try {
      // 企业版模式:intellect-team 不支持 RSA 加密密码,接受明文(依赖 HTTPS 传输安全)
      // 社区版模式:intellect-rag 要求 RSA + Base64 加密
      const password = isEnterprise
        ? params.password
        : (rsaPsw(params.password) as string);

      if (title === 'login') {
        const loginField = isEnterprise
          ? { login_name: (params.login_name ?? '').trim() }
          : { email: (params.email ?? '').trim() };
        const code = await login({
          ...loginField,
          password,
        });
        if (code === 0) {
          navigate(postLoginPath);
        }
      } else {
        if (isEnterprise) {
          const code = await register({
            login_name: params.login_name ?? '',
            display_name: params.display_name ?? '',
            password,
            invite_code: (params.invite_code ?? '').trim() || undefined,
          });
          if (code === 0) {
            setTitle('login');
          }
        } else {
          const code = await register({
            nickname: params.nickname as string,
            email: params.email ?? '',
            password,
          });
          if (code === 0) {
            setTitle('login');
          }
        }
      }
    } catch (errorInfo) {
      console.log('Failed:', errorInfo);
    }
  };

  return (
    <>
      <Spotlight opcity={0.4} coverage={60} color={'rgb(128, 255, 248)'} />
      <Spotlight
        opcity={0.3}
        coverage={12}
        X={'10%'}
        Y={'-10%'}
        color={'rgb(128, 255, 248)'}
      />
      <Spotlight
        opcity={0.3}
        coverage={12}
        X={'90%'}
        Y={'-10%'}
        color={'rgb(128, 255, 248)'}
      />
      <div className=" h-[inherit] relative overflow-auto">
        <BgSvg isPaused />

        <div className="z-20 absolute top-3 flex flex-col items-center mb-12 w-full text-text-primary">
          <div className="flex items-center mb-4 w-full pl-10 pt-10 ">
            <div className="w-12 h-12 p-2 rounded-lg flex items-center justify-center mr-3">
              <img
                src={brandLogo()}
                alt="logo"
                className="size-8 mr-[12] cursor-pointer"
              />
            </div>
            <div className="text-xl font-bold self-center">
              {brandAppName()}
            </div>
          </div>
          <h1 className="text-4xl font-medium  text-center mb-2">
            {brandTitle(i18n.language)}
          </h1>
        </div>
        <div className="relative z-10 flex flex-col items-center justify-center min-h-[1050px] px-4 sm:px-6 lg:px-8">
          {ssoNotice && (
            <p className="mb-4 rounded-lg border border-state-error/20 bg-state-error/10 px-4 py-2 text-sm text-state-error">
              {t(`ssoError.${ssoNotice}`, {
                defaultValue:
                  'SSO provider is temporarily unavailable, please retry later',
              })}
            </p>
          )}
          {/* 自动跳转开启但渠道未就绪：不跳转，明确告知并保留本地入口。 */}
          {!ssoNotice &&
            !ssoFallback &&
            isEnterprise &&
            sso.enabled &&
            sso.autoRedirect &&
            !channelsLoading &&
            channelsReady.length === 0 && (
              <p className="mb-4 rounded-lg border border-state-warning/20 bg-state-warning/10 px-4 py-2 text-sm text-state-warning">
                {t('ssoError.sso_not_ready')}
              </p>
            )}
          <div className="text-center text-text-secondary mb-4">
            {autoRedirecting && <p>{t('ssoRedirecting')}</p>}
            {/* F-SSO-UX-01：防循环窗口内的静默抑制提示——页面并非"卡死"，倒计时结束后自动重试。 */}
            {autoRedirectSuppressed && !autoRedirecting && (
              <p className="rounded-lg border border-state-warning/20 bg-state-warning/10 px-4 py-2 text-sm text-state-warning">
                {t('ssoAutoRedirectPaused', { seconds: suppressRemainingSec })}
              </p>
            )}
          </div>
          {/* Login Form */}
          {!autoRedirecting && (
            <FlipCard3D isLoginPage={isLoginPage}>
              <LoginFormContent
                isLoginPage={isLoginPage}
                title={title}
                form={form}
                loading={loading}
                onCheck={onCheck}
                changeTitle={changeTitle}
                registerEnabled={registerEnabled}
                channels={channels || []}
                handleLoginWithChannel={handleLoginWithChannel}
                t={t}
                disablePasswordLogin={!!config?.disablePasswordLogin}
                isEnterprise={isEnterprise}
              />
            </FlipCard3D>
          )}
        </div>
      </div>
    </>
  );
};

export default Login;
