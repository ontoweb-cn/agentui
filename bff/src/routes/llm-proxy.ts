// LLM Gateway 透明反向代理 — 将模型管理请求转发到 intellect-team
// (providers CRUD 等,与通用 proxy 不同,不走 intellect-rag)。

import { Hono, type Context } from 'hono';

import { resolveMemberInfoFromContext } from '../services/member-id-resolver';

const INTELLECT_LLM_HOST = process.env.INTELLECT_TEAM_HOST || 'localhost';
const INTELLECT_LLM_PORT = process.env.INTELLECT_TEAM_PORT || '9091';

/**
 * 拼接 gateway 上游根地址。现网 Rust gateway 按 base path 分流
 * （INTELLECT_BASE_PATH=/intellect-gateway，根路径全 404，2026-12-13 活体实证），
 * 前缀经 INTELLECT_TEAM_BASE_PATH 注入，缺省=根路径直连（旧形态兼容）。
 */
export function buildLlmBase(
  host: string,
  port: string,
  basePath?: string,
): string {
  const bp = (basePath ?? '').trim().replace(/\/+$/, '');
  return `http://${host}:${port}${bp}`;
}

export const LLM_BASE = buildLlmBase(
  INTELLECT_LLM_HOST,
  INTELLECT_LLM_PORT,
  process.env.INTELLECT_TEAM_BASE_PATH,
);

// intellect-team 共享 enterprise + llm endpoint,
// 鉴权使用 API_SERVER_KEY (与 HARNESS_INTELLECT_ENTERPRISE_API_SERVER_KEY 同值)
const LLM_API_KEY =
  process.env.INTELLECT_LLM_API_KEY ||
  process.env.HARNESS_INTELLECT_ENTERPRISE_API_SERVER_KEY ||
  '';

// 写门控角色口径(2026-12-16 代码评审登记项修复):与 proxy.ts 模型管理写门控
// (MODEL_MANAGEMENT_PATH_RE)完全一致——admin/owner,与 llm-auth.ts、
// MemberRole(domain.ts) 同口径;fail-closed:角色解析失败按非 admin 处理。
// 读(GET/HEAD)保持任何有效会话可用——模型选择器(聊天页等)依赖 /models。
const ADMIN_ROLES = new Set(['admin', 'owner']);

const resolveRoleSafe = async (c: Context): Promise<string | undefined> => {
  try {
    return (await resolveMemberInfoFromContext(c))?.role;
  } catch {
    return undefined;
  }
};

type GatewayProviderRecord = Record<string, unknown>;

const normalizeModelTypes = (provider: GatewayProviderRecord): string[] => {
  const rawTypes =
    provider.model_types ?? provider.model_type ?? provider.model_type_list;
  const values = Array.isArray(rawTypes)
    ? rawTypes
    : typeof rawTypes === 'string'
      ? rawTypes.split(/[,\s/|]+/)
      : [];
  const normalized = values.map((type) => String(type).trim()).filter(Boolean);
  return Array.from(new Set(normalized.length > 0 ? normalized : ['chat']));
};

const normalizeProviderList = (providers: unknown): unknown => {
  if (!Array.isArray(providers)) return providers;
  return providers.map((item) => {
    if (!item || typeof item !== 'object') return item;

    const provider = item as GatewayProviderRecord;
    const name =
      provider.name ??
      provider.display_name ??
      provider.id ??
      provider.provider_name ??
      '';
    const baseUrl = provider.base_url;
    const url =
      provider.url ??
      (typeof baseUrl === 'string' && baseUrl
        ? { default: baseUrl }
        : { default: '' });

    return {
      ...provider,
      name: String(name),
      model_types: normalizeModelTypes(provider),
      url,
    };
  });
};

const isLegacyInstanceListPath = (path: string): boolean =>
  /^\/v1\/admin\/providers\/[^/]+\/instances$/.test(path);

const isLegacyInstanceModelsPath = (path: string): boolean =>
  /^\/v1\/admin\/providers\/[^/]+\/instances\/[^/]+\/models$/.test(path);

// ---------------------------------------------------------------------------
// Gateway 模式下的 /proxy/v1/models 聚合(docs/aistack-model-consumption-analysis.md
// §8.3,2026-12-16 评审整改)。RAG 语义下该路径是"已添加模型全量列表"
// (useFetchAllAddedModels);若不补网关语义,Gateway 源下页面已添加区会静默
// 回落 RAG 数据。网关侧没有全局模型端点,只能按 provider 逐个聚合
// /v1/admin/providers/{id}/models(inference_models),并改写成前端
// IAddedModel 形态。网关无实例概念,instance_* 以 provider 行填充。
// 仅 source=gateway 挂载,默认 'rag' 模式零影响;/proxy/v1/models/default 与
// 其它子路径不入 llmPaths,仍走 RAG 通用代理——网关侧没有"默认模型"语义,
// 租户绑定走 /api/tenants/{tid}/model-config。
// ---------------------------------------------------------------------------

export type GatewayModelRecord = {
  id?: unknown;
  display_name?: unknown;
  context_length?: unknown;
  supports_vision?: unknown;
  enabled?: unknown;
};

// provider id 是上游(admin API)返回的字符串,入 Map 前先清控制字符——
// 它会进日志行,防日志注入;URL 场景另有 encodeURIComponent 兜底。
const sanitizeLogToken = (token: string): string =>
  // eslint-disable-next-line no-control-regex -- 本正则的目的就是清除控制字符(日志注入防护)
  token.replace(/[\r\n\t\x00-\x1f]/g, ' ');

export const aggregateGatewayModels = (
  providers: unknown[],
  modelsByProviderId: Map<string, GatewayModelRecord[]>,
): unknown[] => {
  const aggregated: unknown[] = [];
  for (const raw of providers) {
    if (!raw || typeof raw !== 'object') continue;
    const provider = raw as GatewayProviderRecord;
    const providerId = String(provider.id ?? '');
    if (!providerId) continue;
    const providerName = String(provider.display_name ?? provider.id);
    for (const model of modelsByProviderId.get(providerId) ?? []) {
      const name = String(model.id ?? '');
      if (!name) continue;
      const modelTypes = ['chat'];
      if (model.supports_vision === true) modelTypes.push('vision');
      aggregated.push({
        name,
        model_type: modelTypes,
        provider_id: providerId,
        provider_name: providerName,
        // 网关无实例概念——以 provider 行占位,保持 IAddedModel 契约完整。
        instance_id: providerId,
        instance_name: providerName,
        enabled: model.enabled !== false,
        status: model.enabled === false ? '0' : '1',
        context_length: model.context_length ?? 0,
      });
    }
  }
  return aggregated;
};

const gatewayAuthHeaders = (): Headers => {
  const headers = new Headers();
  if (LLM_API_KEY) {
    headers.set('Authorization', `Bearer ${LLM_API_KEY}`);
  }
  return headers;
};

// ---------------------------------------------------------------------------
// kb 目录类型富化(2026-12-21 模型页三缺陷批)。网关 registry 无模型类型列
// (admin ModelRequest 不收 metadata),聚合只能硬编码 ['chat'],模型页
// Embedding/VLM/Rerank 等分类恒空;而 wave2 kb 三表目录(rag-go /api/v1/models)
// 带正确 model_type(实测 embedding/rerank 行在库)。按模型名 join 补类型:
// 只富化两侧同名的行,**不追加 kb-only 行**——聊天执行面走网关,kb-only 模型
// 无网关执行绑定,混入聊天选择器会产生不可执行选项。
// 数据通道与 aistack-sync wave2 ragFetch 同构:RAG_IDENTITY_HEADERS 静态身份头
// (生产在配);读取失败仅告警并跳过富化,列表照常返回。
// ---------------------------------------------------------------------------

const KB_CATALOG_BASE = () =>
  (process.env.KB_PLATFORM_RAG_URL || '').trim().replace(/\/+$/, '');

// kb model_type 词汇(routeModelType 产 embedding/rerank/image/llm)→ 前端
// LlmModelType 词汇(ModelTypeMap 过滤词 chat/image2text/embedding/rerank/…)。
const KB_TYPE_TO_FRONTEND: Record<string, string> = {
  llm: 'chat',
  chat: 'chat',
  image: 'image2text',
  image2text: 'image2text',
  embedding: 'embedding',
  rerank: 'rerank',
  speech2text: 'speech2text',
  tts: 'tts',
};

export const buildKbTypeIndex = (rows: unknown[]): Map<string, string[]> => {
  const index = new Map<string, string[]>();
  for (const raw of rows) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;
    const name = typeof row.name === 'string' ? row.name : '';
    if (!name) continue;
    const rawTypes = Array.isArray(row.model_type) ? row.model_type : [];
    const mapped = Array.from(
      new Set(
        rawTypes
          .map((t) => KB_TYPE_TO_FRONTEND[String(t)])
          .filter((t): t is string => !!t),
      ),
    );
    if (mapped.length > 0) index.set(name, mapped);
  }
  return index;
};

export const mergeKbModelTypes = (
  models: unknown[],
  kbTypesByName: Map<string, string[]>,
): void => {
  for (const row of models) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as Record<string, unknown>;
    const types = kbTypesByName.get(String(rec.name ?? ''));
    if (!types || types.length === 0) continue;
    rec.model_type = types;
  }
};

const kbIdentityHeaders = (): Headers => {
  const headers = new Headers();
  const raw = (process.env.RAG_IDENTITY_HEADERS || '').trim();
  if (raw) {
    try {
      const id = JSON.parse(raw) as Record<string, string>;
      // 与 aistack-sync ragFetch 同构:user/tenant/role 三头;缺 tenant 的配置
      // 会被 rag-go 拒(401),富化按失败跳过,不影响主列表。
      if (id.user) headers.set('X-Intellect-User', id.user);
      if (id.tenant) headers.set('X-Intellect-Tenant', id.tenant);
      if (id.role) headers.set('X-Intellect-Role', id.role);
    } catch {
      console.warn('[llm-proxy] RAG_IDENTITY_HEADERS 非法 JSON——类型富化跳过');
    }
  }
  return headers;
};

const fetchKbTypeIndex = async (): Promise<Map<string, string[]>> => {
  const base = KB_CATALOG_BASE();
  if (!base) return new Map();
  try {
    const res = await fetch(`${base}/api/v1/models`, {
      headers: kbIdentityHeaders(),
      signal: AbortSignal.timeout(GATEWAY_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.warn(
        `[llm-proxy] kb catalog types fetch failed HTTP ${res.status}, enrichment skipped`,
      );
      return new Map();
    }
    const body = (await res.json().catch(() => null)) as {
      code?: unknown;
      data?: unknown;
    } | null;
    const rows =
      body && body.code === 0 && Array.isArray(body.data) ? body.data : [];
    return buildKbTypeIndex(rows);
  } catch (err) {
    console.warn(
      `[llm-proxy] kb catalog types fetch error: ${(err as Error).message}, enrichment skipped`,
    );
    return new Map();
  }
};

// 与网关自身 verify 的 10s 对齐;通用转发路径无超时是历史形态,聚合分支
// 是 N+1 读,必须逐请求兜底,避免慢上游拖死页面。
const GATEWAY_FETCH_TIMEOUT_MS = 10_000;

const fetchGatewayJson = async (
  url: string,
): Promise<{ ok: true; data: unknown } | { ok: false; status: number }> => {
  const upstream = await fetch(url, {
    headers: gatewayAuthHeaders(),
    signal: AbortSignal.timeout(GATEWAY_FETCH_TIMEOUT_MS),
  });
  if (!upstream.ok) {
    return { ok: false, status: upstream.status };
  }
  try {
    return { ok: true, data: await upstream.json() };
  } catch {
    return { ok: true, data: null };
  }
};

export const llmProxyRoutes = new Hono();

// 匹配 LLM 专用路径,转发到 intellect-team :9091
// 路径前缀 /proxy/v1 映射到 intellect-team /v1
// /proxy/v1/providers/* 覆盖 providers CRUD + key + verify + models
// /proxy/v1/health/keys 覆盖 key 健康摘要(GatewayProviderPanel 使用)
// /proxy/v1/models 覆盖已添加模型列表(Gateway 聚合语义,见上方注释块;
// 仅精确路径,models/default 等子路径仍走 RAG 通用代理)
const llmPaths = [
  '/proxy/v1/providers',
  '/proxy/v1/providers/*',
  '/proxy/v1/health/keys',
  '/proxy/v1/models',
];

for (const p of llmPaths) {
  llmProxyRoutes.all(p, async (c) => {
    const start = Date.now();
    const method = c.req.method;

    // 写门控(见 ADMIN_ROLES 注释):providers/keys/models 的 CRUD 与 verify
    // 一律要求 admin/owner;OPTIONS 无 preflight 实际到达,按写处理(与
    // proxy.ts isReadMethod 口径一致)。
    const isReadMethod = method === 'GET' || method === 'HEAD';
    if (!isReadMethod) {
      const role = await resolveRoleSafe(c);
      if (!ADMIN_ROLES.has(role ?? '')) {
        return c.json(
          { code: 403, message: 'Model management write requires admin role' },
          403,
        );
      }
    }

    // Gateway 聚合分支(见 aggregateGatewayModels 注释块):先拉 providers,
    // 再并行拉各 provider 的 models(allSettled);单个 provider 列举失败只
    // 降级跳过,不炸整个列表。
    if (method === 'GET' && c.req.path === '/proxy/v1/models') {
      try {
        const providersRes = await fetchGatewayJson(
          `${LLM_BASE}/v1/admin/providers`,
        );
        if (!providersRes.ok) {
          return c.json(
            {
              code: providersRes.status,
              data: null,
              message: `Gateway providers list failed: HTTP ${providersRes.status}`,
            },
            providersRes.status as any,
          );
        }
        const providersRaw =
          providersRes.data && typeof providersRes.data === 'object'
            ? (providersRes.data as Record<string, unknown>).providers
            : null;
        const providers: unknown[] = Array.isArray(providersRaw)
          ? providersRaw
          : [];
        const providerIds = providers
          .map((raw) =>
            raw && typeof raw === 'object'
              ? String((raw as GatewayProviderRecord).id ?? '')
              : '',
          )
          .filter((id) => id !== '');
        // 作用域收敛(2026-12-16 代码评审登记项):该接口同时供模型选择器
        // (聊天页)与模型页消费,读保持会话可用,但**非 admin 只见 enabled
        // 模型**——registry 的草稿/停用模型不再暴露给普通成员;admin/owner
        // 全量可见(页面管理需要)。角色解析失败按非 admin 处理(fail-closed)。
        const isAdmin = ADMIN_ROLES.has((await resolveRoleSafe(c)) ?? '');
        // Map 而非裸对象:providerId 来自上游响应,裸对象键会踩 __proto__ 赋值。
        const modelsByProviderId = new Map<string, GatewayModelRecord[]>();
        await Promise.allSettled(
          providerIds.map(async (providerId) => {
            const modelsRes = await fetchGatewayJson(
              `${LLM_BASE}/v1/admin/providers/${encodeURIComponent(providerId)}/models`,
            );
            if (!modelsRes.ok) {
              console.warn(
                `[llm-proxy] models aggregate: provider ${sanitizeLogToken(providerId)} listing failed HTTP ${modelsRes.status}, skipped`,
              );
              return;
            }
            const modelsRaw =
              modelsRes.data && typeof modelsRes.data === 'object'
                ? (modelsRes.data as Record<string, unknown>).models
                : null;
            let models = Array.isArray(modelsRaw)
              ? (modelsRaw as GatewayModelRecord[])
              : [];
            if (!isAdmin) {
              models = models.filter((m) => m?.enabled !== false);
            }
            modelsByProviderId.set(providerId, models);
          }),
        );
        const aggregated = aggregateGatewayModels(
          providers,
          modelsByProviderId,
        );
        // kb 目录类型富化(best-effort:fetch 失败回落 ['chat'],主列表不炸)
        const kbTypes = await fetchKbTypeIndex();
        if (kbTypes.size > 0) {
          mergeKbModelTypes(aggregated, kbTypes);
        }
        return c.json({
          code: 0,
          data: aggregated,
          message: 'success',
        });
      } catch (err) {
        console.error(
          `[llm-proxy] ERROR models aggregate → ${LLM_BASE} - ${(err as Error).message}`,
        );
        return c.json(
          {
            code: 502,
            data: null,
            message: `LLM gateway upstream error: ${(err as Error).message}`,
          },
          502,
        );
      }
    }

    // 路径映射:/proxy/v1/providers... → /v1/admin/providers...
    // intellect-team LLM Gateway 的 admin 端点均在 /v1/admin/ 下
    const upstreamPath = c.req.path.replace('/proxy/v1/', '/v1/admin/');
    const query = c.req.url.includes('?') ? '?' + c.req.url.split('?')[1] : '';
    const url = `${LLM_BASE}${upstreamPath}${query}`;

    if (
      method === 'GET' &&
      (isLegacyInstanceListPath(upstreamPath) ||
        isLegacyInstanceModelsPath(upstreamPath))
    ) {
      return c.json({ code: 0, data: [], message: 'success' });
    }

    // 始终使用 BFF 的 admin token 与 Rust gateway 通信，不透传前端的 JWT/cookie。
    // Rust gateway 的 auth 体系独立(intellect-team profile token / imt_* member token)，
    // 不认识 intellect-rag 签发的 JWT。
    const headers = new Headers();
    if (LLM_API_KEY) {
      headers.set('Authorization', `Bearer ${LLM_API_KEY}`);
    }

    let body: BodyInit | undefined;
    if (method !== 'GET' && method !== 'HEAD') {
      headers.set('Content-Type', 'application/json');
      body = await c.req.arrayBuffer();
    }

    try {
      const upstream = await fetch(url, { method, headers, body });
      if (!upstream.ok) {
        // 错误响应不透明传 — 改为标准 {code, data, message} 信封格式，
        // 避免前端 axios 拦截器收到 {error:{code,message}} 时 data.code === undefined。
        let errorMessage = `Upstream returned ${upstream.status}`;
        try {
          const errData = (await upstream.json()) as Record<string, unknown>;
          const err = errData.error as Record<string, unknown> | undefined;
          if (err?.message) errorMessage = String(err.message);
        } catch {
          // 非 JSON 响应体：尝试读文本
          try {
            errorMessage = await upstream.text().catch(() => '');
          } catch {
            /**/
          }
        }
        return c.json(
          { code: upstream.status, data: null, message: errorMessage },
          upstream.status as any,
        );
      }

      // 安全解析 JSON body:空 body(204)或非 JSON 响应会在这里安全降级
      let upstreamData: unknown = null;
      const contentLength = upstream.headers.get('content-length');
      if (contentLength !== '0') {
        try {
          upstreamData = await upstream.json();
        } catch {
          // 非 JSON 成功响应视为 null data
        }
      }
      // intellect-team Rust gateway 返回 {providers:[...], models:[...]} 等扁平对象，
      // 但前端 hooks 期望 data 直接是数组（与 intellect-rag {code:0,data:[...]} 对齐）。
      // 仅对列表端点提取数组(避免 /health/keys 等含 providers 字段的非列表响应被误提取)。
      let data: unknown = upstreamData;
      const isListEndpoint =
        method === 'GET' &&
        (upstreamPath === '/v1/admin/providers' ||
          upstreamPath.endsWith('/models'));
      if (
        isListEndpoint &&
        typeof upstreamData === 'object' &&
        upstreamData !== null
      ) {
        for (const key of ['providers', 'models']) {
          if (Array.isArray((upstreamData as Record<string, unknown>)[key])) {
            data = (upstreamData as Record<string, unknown>)[key];
            break;
          }
        }
      }
      if (method === 'GET' && upstreamPath === '/v1/admin/providers') {
        data = normalizeProviderList(data);
      }
      return c.json({ code: 0, data, message: 'success' });
    } catch (err) {
      const elapsed = Date.now() - start;
      console.error(
        `[llm-proxy] ERROR ${method} ${upstreamPath} → ${url} - ${(err as Error).message} ` +
          `(${elapsed}ms, req ${c.req.path})`,
      );
      return c.json(
        {
          code: 502,
          message: `LLM gateway upstream error: ${(err as Error).message}`,
        },
        502,
      );
    }
  });
}
