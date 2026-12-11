import { useState } from 'react';
import { Outlet } from 'react-router';
import { SideBar } from './sidebar';
import { MobileSettingNav } from './sidebar/mobile-nav';

import { useIsMobile } from '@/components/hooks/use-mobile';
import { cn } from '@/lib/utils';

const UserSetting = () => {
  const [collapsed, setCollapsed] = useState(false);
  // 侧栏只在 768px 及以上出现;更窄时是标题栏 + 菜单抽屉
  const isMobile = useIsMobile();

  return (
    <section
      className={cn(
        'pt-0.5 size-full flex flex-col min-w-0',
        'md:grid md:grid-cols-[4rem_minmax(0,1fr)] md:grid-rows-1',
        !collapsed && 'md:grid-cols-[303px_minmax(0,1fr)]',
      )}
    >
      <SideBar collapsed={collapsed} onToggle={() => setCollapsed((v) => !v)} />

      {isMobile && <MobileSettingNav />}

      {/* 内容区间距对齐 chat 页:上 2px/左右 10px/下 10px */}
      <div className="px-2.5 pt-0.5 pb-2.5 flex flex-1 min-w-0 min-h-0 rounded-lg overflow-hidden">
        <Outlet />
      </div>
    </section>
  );
};

export default UserSetting;
