import { ThemeEnum } from '@/constants/common';
import { emitHostEvent } from '@/plugins/host-global';
import { DEFAULT_SKIN_ID, getSkin, SKINS } from '@/skins';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

type ThemeProviderProps = {
  children: React.ReactNode;
  defaultTheme?: ThemeEnum;
  /** 默认皮肤 id;缺省为内置默认皮肤(manifest.defaultSkinId) */
  defaultSkin?: string;
  storageKey?: string;
};

type ThemeProviderState = {
  theme: ThemeEnum;
  setTheme: (theme: ThemeEnum) => void;
  /** 当前皮肤 id:只决定配色,不影响明暗模式语义 */
  skin: string;
  setSkin: (skin: string) => void;
  /**
   * 悬停预览:临时把根节点的 data-skin 指向目标皮肤。
   * 不写 storage、不发 themechange;传 null 回到已提交皮肤。
   */
  previewSkin: (skin: string | null) => void;
};

const initialState: ThemeProviderState = {
  theme: ThemeEnum.Light,
  setTheme: () => null,
  skin: DEFAULT_SKIN_ID,
  setSkin: () => null,
  previewSkin: () => null,
};

/** 皮肤落到根节点:默认皮肤不写属性,回落到 tailwind.css 的内置取值 */
function applySkinToRoot(skin: string) {
  const root = window.document.documentElement;
  if (skin === DEFAULT_SKIN_ID) {
    root.removeAttribute('data-skin');
  } else {
    root.setAttribute('data-skin', skin);
  }
}

const ThemeProviderContext = createContext<ThemeProviderState>(initialState);

export function ThemeProvider({
  children,
  defaultTheme = ThemeEnum.Dark,
  defaultSkin = DEFAULT_SKIN_ID,
  storageKey = 'vite-ui-theme',
  ...props
}: ThemeProviderProps) {
  // 皮肤沿用同一 storageKey 前缀,避免与明暗模式互相覆盖。
  const skinStorageKey = `${storageKey}-skin`;

  const [theme, setThemeState] = useState<ThemeEnum>(
    () => (localStorage.getItem(storageKey) as ThemeEnum) || defaultTheme,
  );

  const [skin, setSkinState] = useState<string>(() => {
    const stored = localStorage.getItem(skinStorageKey);
    if (getSkin(stored)) {
      return stored as string;
    }
    return getSkin(defaultSkin) ? defaultSkin : DEFAULT_SKIN_ID;
  });

  // 供事件回调读取"最新皮肤"的引用,使 setTheme 保持稳定引用,
  // 避免下游依赖 setTheme 的 effect(如 useSyncThemeFromParams)被反复触发。
  const skinRef = useRef(skin);

  // 预览请求的 rAF 句柄:同一帧内多次悬停/移出只落一次 DOM 写入。
  const previewFrame = useRef<number | null>(null);

  const cancelPendingPreview = useCallback(() => {
    if (previewFrame.current !== null) {
      cancelAnimationFrame(previewFrame.current);
      previewFrame.current = null;
    }
  }, []);

  useEffect(() => {
    // 已提交皮肤优先:丢弃排队中的预览请求,避免提交后又被预览覆盖。
    cancelPendingPreview();
    const root = window.document.documentElement;
    root.classList.remove(ThemeEnum.Light, ThemeEnum.Dark);
    root.classList.add(theme);
    // 默认皮肤不落 data-skin,回落到 tailwind.css 的内置取值。
    applySkinToRoot(skin);
    localStorage.setItem(storageKey, theme);
    localStorage.setItem(skinStorageKey, skin);
    // 通知运行时插件跟随主题/皮肤切换(src/plugins 契约,HostEventMap.themechange)。
    // 注意:插件仓库(web/agentui)的 theme-provider 副本不含此行,同步源码时保留差异。
    emitHostEvent('themechange', { theme, skin });
  }, [
    cancelPendingPreview,
    skin,
    skinStorageKey,
    storageKey,
    theme,
  ]);

  // 皮肤限定明暗模式时(如仅深色),切到该皮肤后把模式收敛到允许值。
  // 放在 effect 里而非 setSkin 内,是为了覆盖"外部写入 storage/默认皮肤"等所有入口。
  useEffect(() => {
    skinRef.current = skin;
    const modes = getSkin(skin)?.modes;
    if (modes && modes.length > 0 && !modes.includes(theme)) {
      setThemeState(modes[0]);
    }
  }, [skin, theme]);

  // 对外暴露的切换入口也受皮肤模式约束,避免出现"仅深色皮肤 + 浅色模式"的矛盾态。
  const setTheme = useCallback((next: ThemeEnum) => {
    const modes = getSkin(skinRef.current)?.modes;
    if (modes && modes.length > 0 && !modes.includes(next)) {
      return;
    }
    setThemeState(next);
  }, []);

  const setSkin = useCallback((next: string) => {
    const nextSkin = getSkin(next);
    if (!nextSkin) {
      return;
    }
    setSkinState(nextSkin.id);
  }, []);

  // 预览只动 DOM 属性,不落 storage、不发事件:离开后必须原样回到已提交皮肤。
  // 用 rAF 合并:快速划过一排卡片时不必每次触发全文档样式重算。
  const previewSkin = useCallback(
    (next: string | null) => {
      cancelPendingPreview();
      // 目标必须是已知皮肤,否则保持现状(避免脏 id 把根节点写成空皮肤)
      if (next !== null && !getSkin(next)) {
        return;
      }
      previewFrame.current = requestAnimationFrame(() => {
        previewFrame.current = null;
        applySkinToRoot(next === null ? skinRef.current : next);
      });
    },
    [cancelPendingPreview],
  );

  // 预览是临时态:卸载时兜底回到已提交皮肤,避免离开页面后残留配色。
  useEffect(
    () => () => {
      cancelPendingPreview();
      applySkinToRoot(skinRef.current);
    },
    [cancelPendingPreview],
  );

  return (
    <ThemeProviderContext.Provider
      {...props}
      value={{
        theme,
        setTheme,
        skin,
        setSkin,
        previewSkin,
      }}
    >
      {children}
    </ThemeProviderContext.Provider>
  );
}

export const useTheme = () => {
  const context = useContext(ThemeProviderContext);

  if (context === undefined)
    throw new Error('useTheme must be used within a ThemeProvider');

  return context;
};

/** 皮肤相关的便捷入口:切换 UI 与预览色块统一从这里取清单 */
export const useSkin = () => {
  const { skin, setSkin, previewSkin } = useTheme();

  return {
    skin,
    setSkin,
    previewSkin,
    skins: SKINS,
    defaultSkinId: DEFAULT_SKIN_ID,
  };
};

export const useIsDarkTheme = () => {
  const { theme } = useTheme();

  return theme === ThemeEnum.Dark;
};

export function useSwitchToDarkThemeOnMount() {
  const { setTheme } = useTheme();

  useEffect(() => {
    setTheme(ThemeEnum.Dark);
  }, [setTheme]);
}

export function useSyncThemeFromParams(theme: string | null) {
  const { setTheme } = useTheme();

  useEffect(() => {
    if (theme && (theme === ThemeEnum.Light || theme === ThemeEnum.Dark)) {
      setTheme(theme as ThemeEnum);
    }
  }, [theme, setTheme]);
}
