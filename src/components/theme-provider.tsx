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
  /** 解析后的实际明暗:跟随系统时等于系统当前值,供渲染与第三方库使用 */
  theme: ThemeEnum;
  /** 明暗偏好:Light / Dark / System。System 表示跟随系统,不等于实际明暗 */
  themePreference: ThemeEnum;
  /** 设置明暗偏好(可传 System);受当前皮肤允许模式约束 */
  setTheme: (theme: ThemeEnum) => void;
  setThemePreference: (preference: ThemeEnum) => void;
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
  themePreference: ThemeEnum.Light,
  setTheme: () => null,
  setThemePreference: () => null,
  skin: DEFAULT_SKIN_ID,
  setSkin: () => null,
  previewSkin: () => null,
};

const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * 读取系统明暗;环境不支持 matchMedia(SSR / jsdom)时回落到给定偏好。
 * 回落到偏好而非硬编码深色,保证"跟随系统"在无媒体查询环境下可预测。
 */
function resolveSystemTheme(fallback: ThemeEnum): ThemeEnum {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return fallback === ThemeEnum.System ? ThemeEnum.Dark : fallback;
  }

  return window.matchMedia(SYSTEM_DARK_QUERY).matches
    ? ThemeEnum.Dark
    : ThemeEnum.Light;
}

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

  const [themePreference, setThemePreferenceState] = useState<ThemeEnum>(() => {
    const stored = localStorage.getItem(storageKey);
    // 旧版本只写 light/dark;system 是新增档位,非法值一律回落到默认偏好。
    if (
      stored === ThemeEnum.Light ||
      stored === ThemeEnum.Dark ||
      stored === ThemeEnum.System
    ) {
      return stored;
    }
    return defaultTheme;
  });

  // 系统明暗单独存:偏好为 System 时才采用它,不影响已显式选择的偏好。
  const [systemTheme, setSystemTheme] = useState<ThemeEnum>(() =>
    resolveSystemTheme(defaultTheme),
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
  // 预览期间挂起的系统明暗:预览结束后再对齐,避免预览被系统换色打断
  const previewingRef = useRef(false);
  const pendingSystemTheme = useRef<ThemeEnum | null>(null);

  const cancelPendingPreview = useCallback(() => {
    if (previewFrame.current !== null) {
      cancelAnimationFrame(previewFrame.current);
      previewFrame.current = null;
    }
  }, []);

  // 皮肤限定明暗时在这里收敛解析结果,而不改写偏好:
  // 切回全模式皮肤后,用户原先选的"跟随系统"仍然保留。
  const allowedModes = getSkin(skin)?.modes;
  const resolvedTheme =
    themePreference === ThemeEnum.System ? systemTheme : themePreference;
  const theme =
    allowedModes &&
    allowedModes.length > 0 &&
    !allowedModes.includes(resolvedTheme)
      ? allowedModes[0]
      : resolvedTheme;

  useEffect(() => {
    // 已提交皮肤优先:丢弃排队中的预览请求,避免提交后又被预览覆盖。
    cancelPendingPreview();
    // 提交即结束预览态:否则"预览中"标记会一直挂着,系统明暗也会被永久挂起
    previewingRef.current = false;
    const pendingTheme = pendingSystemTheme.current;
    if (pendingTheme !== null) {
      pendingSystemTheme.current = null;
      setSystemTheme(pendingTheme);
    }
    const root = window.document.documentElement;
    root.classList.remove(ThemeEnum.Light, ThemeEnum.Dark);
    root.classList.add(theme);
    // 默认皮肤不落 data-skin,回落到 tailwind.css 的内置取值。
    applySkinToRoot(skin);
    localStorage.setItem(storageKey, themePreference);
    localStorage.setItem(skinStorageKey, skin);
    // 通知运行时插件跟随主题/皮肤切换(src/plugins 契约,HostEventMap.themechange)。
    // 事件里的 theme 是解析后的实际明暗:跟随系统时插件也应拿到真实生效值。
    // 注意:插件仓库(web/agentui)的 theme-provider 副本不含此行,同步源码时保留差异。
    emitHostEvent('themechange', { theme, skin });
  }, [
    cancelPendingPreview,
    skin,
    skinStorageKey,
    storageKey,
    theme,
    themePreference,
  ]);

  // 系统明暗变化只在"跟随系统"档位生效;显式 light/dark 不受系统影响。
  useEffect(() => {
    if (themePreference !== ThemeEnum.System) {
      return;
    }
    if (typeof window.matchMedia !== 'function') {
      return;
    }

    const media = window.matchMedia(SYSTEM_DARK_QUERY);
    const sync = () => {
      const next = media.matches ? ThemeEnum.Dark : ThemeEnum.Light;
      // 预览是临时态且只改 data-skin:此刻换明暗会把预览配色打断,先挂起
      if (previewingRef.current) {
        pendingSystemTheme.current = next;
        return;
      }
      setSystemTheme(next);
    };

    // 进入"跟随系统"时先对齐一次,避免沿用上次缓存值。
    sync();
    media.addEventListener('change', sync);

    return () => media.removeEventListener('change', sync);
  }, [themePreference]);

  useEffect(() => {
    skinRef.current = skin;
  }, [skin]);

  // 对外暴露的切换入口也受皮肤模式约束,避免出现"仅深色皮肤 + 浅色模式"的矛盾态。
  // 入参是偏好:System 表示跟随系统,解析结果由上面的派生逻辑给出。
  const setTheme = useCallback((next: ThemeEnum) => {
    const modes = getSkin(skinRef.current)?.modes;
    if (modes && modes.length > 0 && !modes.includes(next)) {
      return;
    }
    setThemePreferenceState(next);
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

      if (next === null) {
        // 退出预览:把预览期间挂起的系统明暗一次性对齐,避免整段预览停在旧明暗
        previewingRef.current = false;
        const pending = pendingSystemTheme.current;
        if (pending !== null) {
          pendingSystemTheme.current = null;
          setSystemTheme(pending);
        }
      } else {
        previewingRef.current = true;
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
      previewingRef.current = false;
      pendingSystemTheme.current = null;
      applySkinToRoot(skinRef.current);
    },
    [cancelPendingPreview],
  );

  return (
    <ThemeProviderContext.Provider
      {...props}
      value={{
        theme,
        themePreference,
        setTheme,
        // 两个名字同一入口:themePreference 让调用点语义更明确
        setThemePreference: setTheme,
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
