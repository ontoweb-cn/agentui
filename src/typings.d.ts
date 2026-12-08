import '@tanstack/react-table';
declare module 'lodash';

declare global {
  type Nullable<T> = T | null;
}

declare module '@tanstack/react-table' {
  interface ColumnMeta {
    headerClassName?: string;
    headerCellClassName?: string;
    cellClassName?: string;
  }
}

// 品牌构建参数（见 src/utils/brand.ts）
interface ImportMetaEnv {
  /** 品牌标识：default（缺省）| tgc */
  readonly VITE_BRAND?: string;
  /** 覆盖产品名（登录页 logo 旁文字） */
  readonly VITE_BRAND_APP_NAME?: string;
  /** 覆盖顶栏品牌字标（logo 右侧文字） */
  readonly VITE_BRAND_WORDMARK?: string;
  /** 覆盖中文标题 */
  readonly VITE_BRAND_TITLE_ZH?: string;
  /** 覆盖英文标题 */
  readonly VITE_BRAND_TITLE_EN?: string;
  /** aidevops 门户前端基址（iframe 嵌入），缺省 /devops/frontend */
  readonly VITE_AIDEVOPS_PORTAL_BASE?: string;
}
