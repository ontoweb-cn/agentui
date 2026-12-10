import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useChangeLanguage } from '@/hooks/logic-hooks';
import { cn } from '@/lib/utils';
import { supportedLanguages } from '@/locales/config';
import { LucideChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * 语言切换入口。
 * - icon:顶栏图标按钮,按钮与菜单都用简称压缩占位;title/aria-label 保留全名供提示
 * - row:窄屏菜单抽屉里的整行按钮,显示「语言」与当前语言全名
 */
export function LanguageMenu({
  variant = 'icon',
  className,
}: {
  variant?: 'icon' | 'row';
  className?: string;
}) {
  const { t } = useTranslation();
  const changeLanguage = useChangeLanguage();

  // 语言按钮以 i18n 当前语言为准,而非后端用户资料(userInfo.language)——
  // 后者仅在 profile 同步时更新,切换语言后不会立即变化,曾导致按钮显示错语言。
  const { i18n } = useTranslation();
  const currentLanguage =
    supportedLanguages.find((x) => x.code === i18n.language) ??
    supportedLanguages.find(
      (x) => x.code.split('-')[0] === i18n.language.split('-')[0],
    );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {variant === 'row' ? (
          <Button
            variant="ghost"
            className={cn(
              'h-11 w-full justify-between gap-3 px-3 text-base',
              className,
            )}
            aria-label={`Language: ${currentLanguage?.displayName ?? ''}`}
          >
            <span className="text-text-secondary">{t('header.language')}</span>
            <span className="flex items-center gap-1">
              {currentLanguage?.displayName}
              <LucideChevronDown className="size-[1em]" />
            </span>
          </Button>
        ) : (
          <Button
            className={cn('flex items-center gap-1 min-w-[3.25rem]', className)}
            variant="ghost"
            aria-label={`Language: ${currentLanguage?.displayName ?? ''}`}
          >
            {currentLanguage?.shortName ?? currentLanguage?.displayName}
            <LucideChevronDown className="size-[1em]" />
          </Button>
        )}
      </DropdownMenuTrigger>

      <DropdownMenuContent>
        {supportedLanguages.map((x) => (
          <DropdownMenuItem key={x.code} onClick={() => changeLanguage(x.code)}>
            {/* 简称徽标 + 全称:徽标样式与横幅 System 标签同源(backgroundCoreWeak) */}
            <span className="inline-flex h-5 min-w-8 items-center justify-center rounded-sm bg-background-core-weak px-1 text-xs font-semibold">
              {x.shortName}
            </span>
            <span>{x.displayName}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
