import { IntellectAvatar } from '@/components/intellect-avatar';
import { Button } from '@/components/ui/button';
import { useModelCenterPermissions } from '@/ee/features/models/center/use-permissions';
import { useLogout } from '@/hooks/use-login-request';
import { useFetchUserInfo } from '@/hooks/use-user-setting-request';
import {
  MobileNavBar,
  MobileNavButton,
  NavDrawer,
} from '@/layouts/components/mobile-nav';
import type { NavEntry } from '@/layouts/components/nav-entry';
import { LucideCircleHelp, LucideLogOut } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useHandleMenuClick } from './hooks';
import { SETTING_DOC_URL, settingMenuItems } from './index';

/**
 * 窄屏(768px 以下)的用户设置导航:标题栏(头像 + 「用户设置」+ 菜单按钮)与抽屉。
 * 菜单与桌面侧栏同源;抽屉底部保留「退出登录」。
 */
export function MobileSettingNav() {
  const { t } = useTranslation();
  const { data: userInfo } = useFetchUserInfo();
  const { logout } = useLogout();
  const { permissions } = useModelCenterPermissions();
  const { handleMenuClick, active: activeItemKey } = useHandleMenuClick();
  const [open, setOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const entries = useMemo<NavEntry[]>(
    () => [
      ...settingMenuItems(t, permissions.role === 'admin').map(
        ({ key, label, icon, ...rest }) => ({
          key,
          label,
          icon,
          testId: rest['data-testid'],
        }),
      ),
      // 帮助:外链新窗口打开,不走路由菜单高亮
      {
        key: 'help',
        label: t('setting.help'),
        icon: <LucideCircleHelp className="size-[1em]" />,
        href: SETTING_DOC_URL,
      },
    ],
    [t, permissions.role],
  );

  return (
    <>
      <MobileNavBar
        title={t('header.setting')}
        icon={
          <IntellectAvatar
            avatar={userInfo?.avatar}
            name={userInfo?.nickname}
            isPerson
            className="size-8"
          />
        }
        action={
          <MobileNavButton
            testIdPrefix="user-setting"
            open={open}
            menuButtonRef={menuButtonRef}
            onOpen={() => setOpen(true)}
          />
        }
      />
      <NavDrawer
        open={open}
        onOpenChange={setOpen}
        entries={entries}
        activeKey={activeItemKey}
        onSelect={(key) =>
          handleMenuClick(key as Parameters<typeof handleMenuClick>[0])()
        }
        testIdPrefix="user-setting"
        closeRef={menuButtonRef}
        footer={
          <div className="border-t-0.5 border-border-button p-2">
            <Button
              block
              size="lg"
              variant="transparent"
              onClick={() => {
                setOpen(false);
                logout();
              }}
            >
              <LucideLogOut className="size-[1em]" />
              {t('setting.logout')}
            </Button>
          </div>
        }
      />
    </>
  );
}
