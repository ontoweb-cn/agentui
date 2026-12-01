/**
 * BFF 基址（部署形态可配）
 *
 * 背景：前端原先在 24 个文件里硬编码 `/api/bff/*`。这在「单实例、根路径」部署下
 * 成立，但 tgc-aihub 要挂到 `ai.wust.edu.cn/tgc` 且与现有门户**同域共存**——
 * 浏览器打到根 `/api/bff` 会命中现有门户的 BFF，不是 tgc 实例的。
 *
 * 解法：所有 BFF 请求的路径前缀从本模块取。
 *
 * - 缺省 `/api/bff`：**现有部署行为完全不变**（构建不传 VITE_BFF_BASE 即可）
 * - tgc 子路径构建传 `VITE_BFF_BASE=/tgc/api/bff`
 *
 * 两种形态都由「同一套 nginx 配置」服务：Pod 内 nginx 同时监听
 * `/api/bff/*`（根路径形态）与 `/<SUBPATH>/api/bff/*`（子路径形态）。
 *
 * 实现注意：
 * 1. 用**函数**而非常量导出——`import.meta.env` 在模块求值时读取，函数式可让
 *    单测在设置 env 后调用，也避免模块级缓存把测试之间的赋值串起来。
 * 2. 尾部斜杠一律去掉，调用方统一写 `${bffBase()}/xxx`。
 */

/** 去掉尾部斜杠，保证拼接不产生 `//`。 */
function trimTrailingSlash(p: string): string {
  return p.replace(/\/+$/, '');
}

/**
 * 返回 BFF 基址（不含尾部斜杠）。
 *
 * 优先级：VITE_BFF_BASE > '/api/bff'
 */
export function bffBase(): string {
  const raw =
    (import.meta.env?.VITE_BFF_BASE as string | undefined) ??
    '/api/bff';
  const trimmed = trimTrailingSlash(String(raw).trim());
  return trimmed === '' ? '/api/bff' : trimmed;
}

/** 拼一个 BFF 子路径。`join('/tgc-aihub/api/v1/x')` → `/api/bff/tgc-aihub/api/v1/x` */
export function bffPath(path: string): string {
  if (!path) return bffBase();
  return `${bffBase()}${path.startsWith('/') ? path : `/${path}`}`;
}

/**
 * 应用子路径前缀（部署在 `/tgc` 时用于拼接公开 URL，如 OAuth 回调、静态资源）。
 *
 * 与 BFF 基址**独立**：BFF 基址可以不是「子路径 + /api/bff」的形状
 * （例如反代把 /api/bff 单独路由）。
 *
 * - 缺省 `''`（根路径部署）
 * - tgc 子路径构建传 `VITE_APP_BASE_PATH=/tgc`
 */
export function appBasePath(): string {
  const raw = (import.meta.env?.VITE_APP_BASE_PATH as string | undefined) ?? '';
  return trimTrailingSlash(String(raw).trim());
}

/** 拼接公开绝对路径：`appUrl('/login-next')` → `/tgc/login-next`（根路径部署时 `/login-next`） */
export function appUrl(path: string): string {
  const base = appBasePath();
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${base}${p}`;
}
