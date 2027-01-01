// src/hooks/useProfile.ts
import { DEFAULT_TIMEZONE } from '@/constants/setting';
import {
  useFetchUserInfo,
  useUpdateProfile,
  type ProfileUpdatePayload,
} from '@/hooks/use-user-setting-request';
import { TimezoneList } from '@/pages/user-setting/constants';
import { rsaPsw } from '@/utils';
import { useCallback, useEffect, useState } from 'react';

interface ProfileData {
  userName: string;
  timeZone: string;
  currPasswd?: string;
  newPasswd?: string;
  avatar: string;
  email: string;
  confirmPasswd?: string;
}

export const EditType = {
  editName: 'editName',
  editTimeZone: 'editTimeZone',
  editPassword: 'editPassword',
} as const;

export type IEditType = keyof typeof EditType;

/** 弹窗标题的 i18n key（setting 命名空间）；原英文常量在中文界面原样显示。 */
export const modalTitleKey: Record<IEditType, string> = {
  [EditType.editName]: 'editNameTitle',
  [EditType.editTimeZone]: 'editTimeZoneTitle',
  [EditType.editPassword]: 'editPasswordTitle',
};

/**
 * 规范化时区为 IANA id（如 "Asia/Shanghai"）。
 *
 * 兼容三种历史值：后端旧格式 "UTC+8\tAsia/Shanghai"、前端展示名
 * "GMT+08:00 Asia/Shanghai"、以及 IANA id 本体。返回空串表示无法识别。
 */
export const normalizeTimezoneId = (tz: string | undefined): string => {
  if (!tz) return '';
  const parts = tz
    .trim()
    .split(/\t|\s+/)
    .filter(Boolean);
  const ianaName = parts.length > 1 ? parts[parts.length - 1] : parts[0];
  if (!ianaName) return '';
  return TimezoneList.some((item) => item.id === ianaName) ? ianaName : '';
};

export const useProfile = () => {
  const { data: userInfo } = useFetchUserInfo();
  const [profile, setProfile] = useState<ProfileData>({
    userName: '',
    avatar: '',
    timeZone: '',
    email: '',
    currPasswd: '',
  });

  const [editType, setEditType] = useState<IEditType>(EditType.editName);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<Partial<ProfileData>>({});
  const {
    updateProfile: saveSetting,
    loading: submitLoading,
    data: saveSettingData,
  } = useUpdateProfile();

  useEffect(() => {
    const nextProfile = {
      // 企业版 /auth/me 现在同样返回 nickname；display_name 作为老响应兜底。
      userName: userInfo.nickname || userInfo.display_name || '',
      timeZone:
        normalizeTimezoneId(userInfo.timezone) || DEFAULT_TIMEZONE?.id || '',
      avatar: userInfo.avatar || '',
      email: userInfo.email,
      currPasswd: userInfo.password,
    };
    setProfile(nextProfile);
  }, [userInfo, setProfile]);

  useEffect(() => {
    if (saveSettingData === 0) {
      setIsEditing(false);
      setEditForm({});
    }
  }, [saveSettingData]);

  const persist = useCallback(
    async (patch: ProfileUpdatePayload) => {
      try {
        // kbapp-profile Phase 1: BFF /auth/me PATCH (kb-app or rag by switch).
        return await saveSetting(patch);
      } catch {
        // 拦截器已提示错误；返回非 0 让调用方保持原状态。
        return undefined;
      }
    },
    [saveSetting],
  );

  const onSubmit = async (newProfile: ProfileData) => {
    const payload: Partial<{
      nickname: string;
      password: string;
      new_password: string;
      avatar: string;
      timezone: string;
    }> = {
      nickname: newProfile.userName,
      avatar: newProfile.avatar,
      timezone: newProfile.timeZone,
    };

    if (
      'currPasswd' in newProfile &&
      'newPasswd' in newProfile &&
      newProfile.currPasswd &&
      newProfile.newPasswd
    ) {
      payload.password = rsaPsw(newProfile.currPasswd!) as string;
      payload.new_password = rsaPsw(newProfile.newPasswd!) as string;
    }
    if (editType === EditType.editName && payload.nickname) {
      const code = await persist({ nickname: payload.nickname });
      if (code === 0) setProfile(newProfile);
    }
    if (editType === EditType.editTimeZone && payload.timezone) {
      const code = await persist({ timezone: payload.timezone });
      if (code === 0) setProfile(newProfile);
    }
    if (editType === EditType.editPassword && payload.password) {
      const code = await persist({
        password: payload.password,
        new_password: payload.new_password,
      });
      if (code === 0) setProfile(newProfile);
    }
  };

  const handleEditClick = useCallback(
    (type: IEditType) => {
      setEditForm(profile);
      setEditType(type);
      setIsEditing(true);
    },
    [profile],
  );

  const handleCancel = useCallback(() => {
    setIsEditing(false);
    setEditForm({});
  }, []);

  const handleSave = (data: ProfileData) => {
    const newProfile = { ...profile, ...data };

    onSubmit(newProfile);
  };

  const handleAvatarUpload = useCallback(
    async (avatar: string) => {
      const previousAvatar = profile.avatar;
      setProfile((prev) => ({ ...prev, avatar }));
      const code = await persist({ avatar });
      if (code !== 0) {
        setProfile((prev) => ({ ...prev, avatar: previousAvatar }));
      }
    },
    [persist, profile.avatar],
  );

  return {
    profile,
    setProfile,
    submitLoading: submitLoading,
    isEditing,
    editType,
    editForm,
    handleEditClick,
    handleCancel,
    handleSave,
    handleAvatarUpload,
  };
};
