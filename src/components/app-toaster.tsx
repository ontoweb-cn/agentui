import { useTheme } from '@/components/theme-provider';
import { Toaster } from '@/components/ui/sonner';
import { ThemeEnum } from '@/constants/common';

/**
 * 应用级 Toast。
 *
 * `ui/sonner` 自带的明暗来自 next-themes,本项目没有对应的 Provider,拿不到值时会回落成
 * "跟随系统"。这里从本项目的 ThemeProvider 取**实际生效**的明暗后显式传入,Toast 才会
 * 跟着用户选择(含"跟随系统"的解析结果)走。
 */
export function AppToaster({ ...props }: React.ComponentProps<typeof Toaster>) {
  const { theme } = useTheme();

  return (
    <Toaster theme={theme === ThemeEnum.Dark ? 'dark' : 'light'} {...props} />
  );
}
