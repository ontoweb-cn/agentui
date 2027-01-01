// src/components/ProfilePage.tsx
import { AvatarUpload } from '@/components/avatar-upload';
import PasswordInput from '@/components/originui/password-input';
import { SelectWithSearch } from '@/components/originui/select-with-search';
import Spotlight from '@/components/spotlight';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useTranslate } from '@/hooks/common-hooks';
import { useAuthMode } from '@/hooks/use-login-request';
import { TimezoneList } from '@/pages/user-setting/constants';
import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { Loader2Icon, PenLine } from 'lucide-react';
import { FC, useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ProfileSettingWrapperCard } from '../components/user-setting-header';
import { NICKNAME_MAX_LENGTH, NICKNAME_PATTERN } from './constants';
import { EditType, modalTitleKey, useProfile } from './hooks/use-profile';

const timezoneOptions = TimezoneList.map(({ id, name }) => ({
  value: id,
  label: name,
}));

// 资料展示框共用同一组尺寸类：flex-1 + min-w-0 保证各栏等宽，min-h-[34px]
// 保证空值（如未设置昵称）时高度不塌陷，与时间/密码等栏保持一致。
const displayFieldClassName =
  'text-sm text-text-primary border border-border-button flex-1 min-w-0 rounded-md py-1.5 px-2 leading-5 min-h-[34px] truncate';
const displayFieldSecondaryClassName =
  'text-sm text-text-secondary border border-border-button flex-1 min-w-0 rounded-md py-1.5 px-2 leading-5 min-h-[34px]';

// 每个弹窗只校验自己渲染的字段。旧实现把 userName + timeZone 都放在
// baseSchema 里：用户名缺失时（企业版 /auth/me 曾不返回 nickname）连时区弹窗
// 都会在校验阶段静默失败，时区选了也保存不了。
const userNameSchema = z.object({
  userName: z
    .string()
    .trim()
    .min(1, { message: t('setting.usernameMessage') })
    .max(NICKNAME_MAX_LENGTH, {
      message: t('setting.usernameMaxLength', { max: NICKNAME_MAX_LENGTH }),
    })
    .regex(NICKNAME_PATTERN, {
      message: t('setting.usernameInvalidCharacters'),
    }),
});

const timeZoneSchema = z.object({
  timeZone: z
    .string()
    .trim()
    .min(1, { message: t('setting.timezonePlaceholder') }),
});

const passwordSchema = z
  .object({
    currPasswd: z
      .string({
        required_error: t('setting.currentPasswordMessage'),
      })
      .trim(),
    newPasswd: z
      .string({
        required_error: t('setting.newPasswordMessage'),
      })
      .trim()
      .min(8, { message: t('setting.newPasswordDescription') }),
    confirmPasswd: z
      .string({
        required_error: t('setting.confirmPasswordMessage'),
      })
      .trim()
      .min(8, { message: t('setting.newPasswordDescription') }),
  })
  .superRefine((data, ctx) => {
    if (
      data.newPasswd &&
      data.confirmPasswd &&
      data.newPasswd !== data.confirmPasswd
    ) {
      ctx.addIssue({
        path: ['confirmPasswd'],
        message: t('setting.confirmPasswordNonMatchMessage'),
        code: z.ZodIssueCode.custom,
      });
    }
  });

const editSchemaByType = {
  [EditType.editName]: userNameSchema,
  [EditType.editTimeZone]: timeZoneSchema,
  [EditType.editPassword]: passwordSchema,
} as const;

const ProfilePage: FC = () => {
  const { t } = useTranslate('setting');

  const { authMode, sso } = useAuthMode();
  const isEnterprise = authMode === 'intellect-enterprise';

  const {
    profile,
    editType,
    isEditing,
    submitLoading,
    editForm,
    handleEditClick,
    handleCancel,
    handleSave,
    handleAvatarUpload,
  } = useProfile();

  const form = useForm<any>({
    resolver: zodResolver(editSchemaByType[editType]),
    defaultValues: {
      userName: '',
      timeZone: '',
    },
    // shouldUnregister: true,
  });
  useEffect(() => {
    form.reset({ ...editForm, currPasswd: undefined });
  }, [editForm, form]);

  //   const ModalContent: FC = () => {
  //     // let content = null;
  //     // if (editType === EditType.editName) {
  //     //   content = editName();
  //     // }
  //     return (
  //       <>

  //       </>
  //     );
  //   };

  const timezone = useMemo(() => {
    const tz = TimezoneList.find((tz) => tz.id === profile.timeZone);
    return tz?.name ?? '';
  }, [profile.timeZone]);

  return (
    // <div className="h-full w-full text-text-secondary relative flex flex-col gap-4">
    <ProfileSettingWrapperCard
      header={
        <header>
          <h2 className="text-2xl font-medium text-text-primary">
            {t('profile')}
          </h2>
          <p className="mt-1 text-sm text-text-secondary ">
            {t('profileDescription')}
          </p>
        </header>
      }
    >
      <Spotlight />

      {/* Main Content */}
      <div className="max-w-3xl space-y-11 w-3/4 p-7">
        {/* Name */}
        <div className="flex items-start gap-4 ">
          <label className="w-[190px] text-sm font-medium">
            {t('username')}
          </label>
          <div className="flex-1 flex items-center gap-4 min-w-0">
            <div className={displayFieldClassName} title={profile.userName}>
              {profile.userName}
            </div>

            {isEnterprise ? (
              <span className="text-xs text-text-secondary whitespace-nowrap">
                {sso.enabled
                  ? t('usernameSsoManaged')
                  : t('usernameEnterpriseManaged')}
              </span>
            ) : (
              <Button
                variant="outline"
                type="button"
                onClick={() => handleEditClick(EditType.editName)}
              >
                <PenLine size={12} /> {t('edit')}
              </Button>
            )}
          </div>
        </div>

        {/* Avatar */}
        <div className="flex items-start gap-4">
          <label className="w-[190px] text-sm font-medium">{t('avatar')}</label>
          <div className="flex items-center gap-4">
            <AvatarUpload
              value={profile.avatar}
              onChange={handleAvatarUpload}
              tips={t('avatarTip')}
            />
          </div>
        </div>

        {/* Time Zone */}
        <div className="flex items-start gap-4">
          <label className="w-[190px] text-sm font-medium">
            {t('timezone')}
          </label>
          <div className="flex-1 flex items-center gap-4 min-w-0">
            <div className={displayFieldClassName} title={timezone}>
              {timezone}
            </div>
            <Button
              variant="outline"
              type="button"
              onClick={() => handleEditClick(EditType.editTimeZone)}
            >
              <PenLine size={12} /> {t('edit')}
            </Button>
          </div>
        </div>

        {/* Email Address */}
        <div className="flex items-start gap-4">
          <label className="w-[190px] text-sm font-medium"> {t('email')}</label>
          <div className="flex-1 flex flex-col items-start gap-2">
            <div className="text-sm text-text-primary flex-1 rounded-md py-1.5 ">
              {profile.email}
            </div>
            <span className="text-text-secondary text-xs">
              {t('emailDescription')}
            </span>
          </div>
        </div>

        {/* Password */}
        <div className="flex items-start gap-4">
          <label className="w-[190px] text-sm font-medium">
            {t('password')}
          </label>
          <div className="flex-1 flex items-center gap-4 min-w-0">
            {isEnterprise ? (
              // 企业版（含 SSO）登录凭证由网关/统一身份认证持有，
              // 这里的本地密码修改不会影响登录，直接展示管理方式提示。
              <div className={displayFieldSecondaryClassName}>
                {sso.enabled
                  ? t('passwordSsoManaged')
                  : t('passwordEnterpriseManaged')}
              </div>
            ) : (
              <>
                <div className={displayFieldClassName}>********</div>
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => handleEditClick(EditType.editPassword)}
                >
                  <PenLine size={12} /> {t('edit')}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {editType && (
        <Dialog
          open={isEditing}
          onOpenChange={(open) => {
            if (!open) {
              handleCancel();
            }
          }}
        >
          <DialogContent
            className="max-w-2xl !w-[min(480px,calc(100vw-2rem))]"
            onInteractOutside={(e) => e.preventDefault()}
            onEscapeKeyDown={(e) => e.preventDefault()}
          >
            <DialogHeader>
              <DialogTitle className="text-base">
                {t(modalTitleKey[editType])}
              </DialogTitle>
            </DialogHeader>
            {/* <ModalContent /> */}
            <Form {...form}>
              <form
                onSubmit={form.handleSubmit((data) => handleSave(data as any))}
                className="flex flex-col mt-6 mb-8 ml-2 space-y-6 "
              >
                {editType === EditType.editName && !isEnterprise && (
                  <FormField
                    control={form.control}
                    name="userName"
                    render={({ field }) => (
                      <FormItem className=" items-center space-y-0 ">
                        <div className="flex flex-col w-full gap-2">
                          <FormLabel className="text-sm text-text-secondary whitespace-nowrap">
                            {t('username')}
                          </FormLabel>
                          <FormControl className="w-full">
                            <Input
                              placeholder=""
                              maxLength={NICKNAME_MAX_LENGTH}
                              {...field}
                              className="bg-bg-input border-border-default"
                            />
                          </FormControl>
                        </div>
                        <div className="flex w-full pt-1">
                          <FormMessage />
                        </div>
                      </FormItem>
                    )}
                  />
                )}

                {editType === EditType.editTimeZone && (
                  <FormField
                    control={form.control}
                    name="timeZone"
                    render={({ field }) => (
                      <FormItem className="items-center space-y-0">
                        <div className="flex flex-col w-full gap-2">
                          <FormLabel className="text-sm text-text-secondary whitespace-nowrap">
                            {t('timezone')}
                          </FormLabel>
                          <SelectWithSearch
                            options={timezoneOptions}
                            placeholder={t('timezonePlaceholder')}
                            onChange={field.onChange}
                            value={field.value}
                          />
                        </div>
                        <div className="flex w-full pt-1">
                          <div className="w-1/4"></div>
                          <FormMessage />
                        </div>
                      </FormItem>
                    )}
                  />
                )}

                {editType === EditType.editPassword && (
                  <>
                    <FormField
                      control={form.control}
                      name="currPasswd"
                      render={({ field }) => (
                        <FormItem className="items-center space-y-0">
                          <div className="flex flex-col w-full gap-2">
                            <FormLabel
                              required
                              className="text-sm flex text-text-secondary whitespace-nowrap"
                            >
                              {t('currentPassword')}
                            </FormLabel>
                            <FormControl className="w-full">
                              <PasswordInput
                                {...field}
                                autoComplete="current-password"
                                className="bg-bg-input border-border-default"
                              />
                            </FormControl>
                          </div>
                          <div className="flex w-full pt-1">
                            <FormMessage />
                          </div>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="newPasswd"
                      render={({ field }) => (
                        <FormItem className=" items-center space-y-0">
                          <div className="flex flex-col w-full gap-2">
                            <FormLabel
                              required
                              className="text-sm text-text-secondary whitespace-nowrap"
                            >
                              {t('newPassword')}
                            </FormLabel>
                            <FormControl className="w-full">
                              <PasswordInput
                                {...field}
                                autoComplete="new-password"
                                className="bg-bg-input border-border-default"
                              />
                            </FormControl>
                          </div>
                          <div className="flex w-full pt-1">
                            <FormMessage />
                          </div>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="confirmPasswd"
                      render={({ field }) => (
                        <FormItem className=" items-center space-y-0">
                          <div className="flex flex-col w-full gap-2">
                            <FormLabel
                              required
                              className="text-sm text-text-secondary whitespace-nowrap"
                            >
                              {t('confirmPassword')}
                            </FormLabel>
                            <FormControl className="w-full">
                              <PasswordInput
                                {...field}
                                className="bg-bg-input border-border-default"
                                autoComplete="new-password"
                                onBlur={() => {
                                  form.trigger('confirmPasswd');
                                }}
                                onChange={(ev) => {
                                  form.setValue(
                                    'confirmPasswd',
                                    ev.target.value.trim(),
                                  );
                                }}
                              />
                            </FormControl>
                          </div>
                          <div className="flex w-full pt-1">
                            <FormMessage />
                          </div>
                        </FormItem>
                      )}
                    />
                  </>
                )}

                <div className="w-full text-right space-x-4 !mt-11">
                  <Button
                    type="reset"
                    variant="secondary"
                    onClick={handleCancel}
                  >
                    {t('cancel')}
                  </Button>
                  <Button type="submit" disabled={submitLoading}>
                    {submitLoading && <Loader2Icon className="animate-spin" />}
                    {t('save', { keyPrefix: 'common' })}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      )}
    </ProfileSettingWrapperCard>
    // </div>
  );
};

export default ProfilePage;
