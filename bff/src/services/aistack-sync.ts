// aistack-model-catalog syncer — D2 wave1(docs/aistack-model-consumption-analysis.md §7.2,
// 2026-12-17 用户批准立项):单向 aistack → 网关 DB registry 的幂等 reconcile。
//
// 职责(wave1 范围,刻意收缩):
//   1. 拉 aistack /v2/model-routes(Admin key)→ 只取 ready_targets>0 且路由名
//      过字符白名单的平台路由(跨 Org `<owner>/<route>` 与含 @/空白的名跳过);
//   2. 确保网关侧 provider(AISTACK_SYNC_PROVIDER_ID,缺则 PUT 创建);key 仅在
//      创建轮写一次(AISTACK_API_KEY——与静态腿同一把消费 key,不新增凭据面;
//      每轮覆盖会回滚运维手工换的 key,故不入常规同步);
//   3. 逐模型 PUT upsert(幂等);ready=0 的路由只记 standby,**不写不删**
//      (评审设计要求 1/2:delete 分级 + 状态过滤);
//   4. dry-run(AISTACK_SYNC_DRY_RUN,默认 true)只产 diff 报告不写。
//
// 边界(红线与评审要求):
//   - 同步目录 ≠ 同步绑定:租户 embd_id/llm_id/任务级 llm_id 永远不由本模块触碰;
//   - 只认 provider_id=AISTACK_SYNC_PROVIDER_ID 一个 provider,其他 provider
//     (操作员手工录入)永不触碰;wave1 无 delete 语义;
//   - aistack 侧只读(/v2/model-routes),不做任何 aistack 写操作。
//
// 熔断:连续失败 ≥ AISTACK_SYNC_CONSECUTIVE_FAILURE_LIMIT 次 → 静默跳过等量
// 周期后再试(参照 BFF aistack 代理 3 次/30s 形态的周期级放大)。

import { LLM_BASE } from '../routes/llm-proxy';

const AISTACK_SYNC_PROVIDER_ID =
  process.env.AISTACK_SYNC_PROVIDER_ID?.trim() || 'aistack';
const AISTACK_BASE =
  process.env.AISTACK_BASE_URL?.trim() || 'https://ai.wust.edu.cn/aistack';
const AISTACK_SYNC_PROVIDER_BASE_URL =
  process.env.AISTACK_SYNC_PROVIDER_BASE_URL?.trim() || `${AISTACK_BASE}/v1`;
const AISTACK_SYNC_INTERVAL_MINUTES = Number(
  process.env.AISTACK_SYNC_INTERVAL_MINUTES || '30',
);
const AISTACK_SYNC_CONSECUTIVE_FAILURE_LIMIT = Number(
  process.env.AISTACK_SYNC_CONSECUTIVE_FAILURE_LIMIT || '3',
);
const GATEWAY_FETCH_TIMEOUT_MS = 15_000;
const AISTACK_FETCH_TIMEOUT_MS = 20_000;

// 模型路由名进入网关 model id 的白名单:跨 Org 前缀(owner/route)跳过,含 @/
// 空白的名字与 kb 复合 ID 解析冲突,跳过(评审设计要求 5)。
const ROUTE_NAME_OK = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;

export interface AistackRoute {
  name?: unknown;
  categories?: unknown;
  ready_targets?: unknown;
  targets?: unknown;
  meta?: unknown;
}

export interface SyncPlanEntry {
  name: string;
  context_length: number;
  supports_vision: boolean;
}

export interface SyncPlan {
  providerId: string;
  providerBaseUrl: string;
  createProvider: boolean;
  upsertModels: SyncPlanEntry[];
  standby: string[];
  skipped: string[];
}

export type GatewayModelRecord = {
  id?: unknown;
  enabled?: unknown;
};

// 归一化 aistack 路由→同步条目;不合法(无名/跨 Org/字符白名单外)返回 null。
export function normalizeAistackRoute(
  route: AistackRoute,
): SyncPlanEntry | null {
  const name = typeof route.name === 'string' ? route.name.trim() : '';
  if (!name || !ROUTE_NAME_OK.test(name)) return null;
  if (Number(route.ready_targets) <= 0) return null; // standby:调用方决定记档或禁用
  const categories = Array.isArray(route.categories)
    ? route.categories.map(String)
    : [];
  const supportsVision = categories.some((c) => c.toLowerCase() === 'image');
  const meta =
    route.meta && typeof route.meta === 'object'
      ? (route.meta as Record<string, unknown>)
      : {};
  const maxLen = Number(meta.max_model_len) || 0;
  return { name, context_length: maxLen, supports_vision: supportsVision };
}

export function buildSyncPlan(
  routes: unknown[],
  providerExists: boolean,
): SyncPlan {
  const plan: SyncPlan = {
    providerId: AISTACK_SYNC_PROVIDER_ID,
    providerBaseUrl: AISTACK_SYNC_PROVIDER_BASE_URL,
    createProvider: !providerExists,
    upsertModels: [],
    standby: [],
    skipped: [],
  };
  for (const raw of routes) {
    if (!raw || typeof raw !== 'object') continue;
    const route = raw as AistackRoute;
    const name = typeof route.name === 'string' ? route.name.trim() : '';
    const normalized = normalizeAistackRoute(route);
    if (!normalized) {
      if (name && Number(route.ready_targets) > 0) plan.skipped.push(name);
      else if (name) plan.standby.push(name);
      continue;
    }
    plan.upsertModels.push(normalized);
  }
  return plan;
}

const sanitizeLogToken = (token: string): string =>
  // eslint-disable-next-line no-control-regex -- 本正则的目的就是清除控制字符(日志注入防护)
  token.replace(/[\r\n\t\x00-\x1f]/g, ' ');

async function fetchJson(
  url: string,
  apiKey: string,
  timeoutMs: number,
): Promise<{ ok: true; data: unknown } | { ok: false; status: number }> {
  const upstream = await fetch(url, {
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!upstream.ok) return { ok: false, status: upstream.status };
  try {
    return { ok: true, data: await upstream.json() };
  } catch {
    return { ok: true, data: null };
  }
}

async function putGatewayJson(
  url: string,
  apiKey: string,
  body: unknown,
): Promise<
  { ok: true; data: unknown } | { ok: false; status: number; message: string }
> {
  const upstream = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: apiKey ? `Bearer ${apiKey}` : '',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(GATEWAY_FETCH_TIMEOUT_MS),
  });
  if (!upstream.ok) {
    let message = `HTTP ${upstream.status}`;
    try {
      const err = (await upstream.json()) as { error?: { message?: unknown } };
      if (err?.error?.message) message = String(err.error.message);
    } catch {
      /* 非 JSON 响应体保持默认 */
    }
    return { ok: false, status: upstream.status, message };
  }
  try {
    return { ok: true, data: await upstream.json() };
  } catch {
    return { ok: true, data: null };
  }
}

export interface SyncCycleDeps {
  aistackAdminKey: string;
  gatewayApiKey: string;
  providerKey: string;
  dryRun: boolean;
  fetchAistack: (
    url: string,
  ) => Promise<{ ok: true; data: unknown } | { ok: false; status: number }>;
  gatewayGet: (
    url: string,
  ) => Promise<{ ok: true; data: unknown } | { ok: false; status: number }>;
  gatewayPut: (
    url: string,
    body: unknown,
  ) => Promise<
    { ok: true; data: unknown } | { ok: false; status: number; message: string }
  >;
}

export interface SyncCycleReport {
  dryRun: boolean;
  routesSeen: number;
  /** 本轮开始时网关侧是否已登记目标 provider。 */
  providerExisted: boolean;
  createProvider: boolean;
  /** 将要(或已)upsert 的新模型=目录 ready 且 registry 缺行。 */
  upsertModels: SyncPlanEntry[];
  /** registry 已存在而跳过的模型名(存在即不动,保留人工 enabled 状态)。 */
  skippedExisting: string[];
  standby: string[];
  skipped: string[];
  errors: string[];
}

// 单周期 reconcile:plan(纯函数)→(非 dry-run)网关 PUT 序列。
// 顺序=GET 判 provider 存在 → 缺则 createProvider 并**仅创建轮**写 key →
// 只 PUT registry 缺行的新模型(存在即不动:人工 enabled/停用状态不被同步
// 回写,评审要求 3 的最小落地);单模型失败不中断整轮(下轮幂等重试)。
// 网关读失败 fail-closed——宁可整轮不写,也不盲 PUT 覆盖人工状态。
export async function runSyncCycle(
  deps: SyncCycleDeps,
): Promise<SyncCycleReport> {
  const report: SyncCycleReport = {
    dryRun: deps.dryRun,
    routesSeen: 0,
    providerExisted: false,
    createProvider: false,
    upsertModels: [],
    skippedExisting: [],
    standby: [],
    skipped: [],
    errors: [],
  };
  const routesRes = await deps.fetchAistack(
    `${AISTACK_BASE}/v2/model-routes?page=1&page_size=500`,
  );
  if (!routesRes.ok) {
    report.errors.push(`aistack model-routes HTTP ${routesRes.status}`);
    return report;
  }
  const items =
    routesRes.data && typeof routesRes.data === 'object'
      ? (routesRes.data as Record<string, unknown>).items
      : null;
  const routes: unknown[] = Array.isArray(items) ? items : [];
  report.routesSeen = routes.length;

  // 网关现状:provider 是否已登记 + 已有哪些模型行(F-1 修复:此前硬编码
  // providerExists=true 导致 createProvider 永不触发,gatewayGet 成死依赖)。
  const provRes = await deps.gatewayGet(`${LLM_BASE}/v1/admin/providers`);
  if (!provRes.ok) {
    report.errors.push(`gateway providers GET HTTP ${provRes.status}`);
    return report;
  }
  const provData =
    provRes.data && typeof provRes.data === 'object'
      ? (provRes.data as Record<string, unknown>)
      : null;
  const provList = Array.isArray(provData?.providers)
    ? (provData.providers as unknown[])
    : [];
  const providerExisted = provList.some(
    (p) =>
      !!p &&
      typeof p === 'object' &&
      (p as Record<string, unknown>).id === AISTACK_SYNC_PROVIDER_ID,
  );
  report.providerExisted = providerExisted;
  let existingNames = new Set<string>();
  if (providerExisted) {
    const modelsRes = await deps.gatewayGet(
      `${LLM_BASE}/v1/admin/providers/${encodeURIComponent(AISTACK_SYNC_PROVIDER_ID)}/models`,
    );
    if (!modelsRes.ok) {
      report.errors.push(
        `gateway models GET HTTP ${modelsRes.status}(fail-closed,本轮不写)`,
      );
      return report;
    }
    const modelsData =
      modelsRes.data && typeof modelsRes.data === 'object'
        ? (modelsRes.data as Record<string, unknown>)
        : null;
    const rows = Array.isArray(modelsData?.models)
      ? (modelsData.models as unknown[])
      : [];
    existingNames = new Set(
      rows
        .map((m) =>
          m && typeof m === 'object' ? (m as Record<string, unknown>).id : null,
        )
        .filter((id): id is string => typeof id === 'string'),
    );
  }

  const plan = buildSyncPlan(routes, providerExisted);
  report.standby = plan.standby;
  report.skipped = plan.skipped;
  report.skippedExisting = plan.upsertModels
    .filter((m) => existingNames.has(m.name))
    .map((m) => m.name);
  const toUpsert = plan.upsertModels.filter((m) => !existingNames.has(m.name));
  report.upsertModels = toUpsert;

  if (deps.dryRun) {
    console.log(
      `[aistack-sync] dry-run plan: provider=${sanitizeLogToken(plan.providerId)} existed=${providerExisted} newModels=[${toUpsert.map((m) => m.name).join(',')}] keepModels=${report.skippedExisting.length} standby=[${plan.standby.join(',')}] skipped=[${plan.skipped.join(',')}]`,
    );
    return report;
  }
  if (toUpsert.length === 0 && !plan.createProvider) {
    return report;
  }
  if (plan.createProvider) {
    const put = await deps.gatewayPut(`${LLM_BASE}/v1/admin/providers`, {
      id: plan.providerId,
      display_name: 'AIStack (model catalog sync)',
      base_url: plan.providerBaseUrl,
      api_mode: 'chat_completions',
      enabled: true,
    });
    if (!put.ok) {
      report.errors.push(`provider PUT HTTP ${put.status}: ${put.message}`);
      return report;
    }
    report.createProvider = true;
    // key 只在创建轮写一次:每轮覆盖会把运维手工换的 key 打回旧值
    // (设计要求 4:key 不入每轮同步范围)。
    if (deps.providerKey) {
      const keyPut = await deps.gatewayPut(
        `${LLM_BASE}/v1/admin/providers/${encodeURIComponent(plan.providerId)}/key`,
        { api_key: deps.providerKey, label: 'aistack-sync' },
      );
      if (!keyPut.ok) {
        report.errors.push(
          `provider key PUT HTTP ${keyPut.status}: ${keyPut.message}`,
        );
      }
    }
  }
  for (const model of toUpsert) {
    const put = await deps.gatewayPut(
      `${LLM_BASE}/v1/admin/providers/${encodeURIComponent(plan.providerId)}/models/${encodeURIComponent(model.name)}`,
      {
        display_name: model.name,
        context_length: model.context_length,
        supports_vision: model.supports_vision,
        enabled: true,
      },
    );
    if (!put.ok) {
      report.errors.push(
        `model ${model.name} PUT HTTP ${put.status}: ${put.message}`,
      );
    }
  }
  return report;
}

const CONSECUTIVE = { failures: 0, skippedCycles: 0 };

export interface LastSyncSnapshot {
  finishedAt: string;
  report: SyncCycleReport | null;
  consecutiveFailures: number;
  skipping: boolean;
}

let lastSnapshot: LastSyncSnapshot = {
  finishedAt: '',
  report: null,
  consecutiveFailures: 0,
  skipping: false,
};

export function getLastSyncSnapshot(): LastSyncSnapshot {
  return lastSnapshot;
}

async function runGuardedCycle(
  gatewayApiKey: string,
  providerKey: string,
  dryRun: boolean,
): Promise<void> {
  if (CONSECUTIVE.skippedCycles > 0) {
    CONSECUTIVE.skippedCycles -= 1;
    console.warn(
      `[aistack-sync] 熔断跳过本轮(剩余 ${CONSECUTIVE.skippedCycles} 轮;连续失败 ${CONSECUTIVE.failures})`,
    );
    return;
  }
  const deps: SyncCycleDeps = {
    aistackAdminKey: process.env.AISTACK_ADMIN_API_KEY || '',
    gatewayApiKey,
    providerKey,
    dryRun,
    fetchAistack: (url) =>
      fetchJson(
        url,
        process.env.AISTACK_ADMIN_API_KEY || '',
        AISTACK_FETCH_TIMEOUT_MS,
      ),
    gatewayGet: (url) =>
      fetchJson(url, gatewayApiKey, GATEWAY_FETCH_TIMEOUT_MS),
    gatewayPut: (url, body) => putGatewayJson(url, gatewayApiKey, body),
  };
  try {
    const report = await runSyncCycle(deps);
    CONSECUTIVE.failures = 0;
    lastSnapshot = {
      finishedAt: new Date().toISOString(),
      report,
      consecutiveFailures: 0,
      skipping: false,
    };
    console.log(
      `[aistack-sync] cycle done dryRun=${report.dryRun} routes=${report.routesSeen} models=${report.upsertModels.length} standby=${report.standby.length} skipped=${report.skipped.length} errors=${report.errors.length}`,
    );
    for (const err of report.errors) console.warn(`[aistack-sync] ${err}`);
  } catch (err) {
    CONSECUTIVE.failures += 1;
    lastSnapshot = {
      finishedAt: new Date().toISOString(),
      report: null,
      consecutiveFailures: CONSECUTIVE.failures,
      skipping: CONSECUTIVE.failures >= AISTACK_SYNC_CONSECUTIVE_FAILURE_LIMIT,
    };
    console.error(`[aistack-sync] cycle error: ${(err as Error).message}`);
    if (lastSnapshot.skipping) {
      console.error(
        `[aistack-sync] 连续失败 ${CONSECUTIVE.failures} ≥ 上限,熔断 ${AISTACK_SYNC_CONSECUTIVE_FAILURE_LIMIT} 轮后再试`,
      );
      CONSECUTIVE.skippedCycles = AISTACK_SYNC_CONSECUTIVE_FAILURE_LIMIT;
    }
  }
}

export function startAistackSyncScheduler(): void {
  const enabled =
    (process.env.AISTACK_SYNC_ENABLED || '').trim().toLowerCase() === 'true';
  if (!enabled) return;
  const dryRun =
    (process.env.AISTACK_SYNC_DRY_RUN || 'true').trim().toLowerCase() !==
    'false';
  const intervalMs = Math.max(5, AISTACK_SYNC_INTERVAL_MINUTES) * 60_000;
  const gatewayApiKey =
    process.env.INTELLECT_LLM_API_KEY ||
    process.env.HARNESS_INTELLECT_ENTERPRISE_API_SERVER_KEY ||
    '';
  const providerKey =
    process.env.AISTACK_SYNC_PROVIDER_KEY || process.env.AISTACK_API_KEY || '';
  console.log(
    `[aistack-sync] scheduler on: interval=${AISTACK_SYNC_INTERVAL_MINUTES}min dryRun=${dryRun} provider=${sanitizeLogToken(AISTACK_SYNC_PROVIDER_ID)} base=${sanitizeLogToken(AISTACK_SYNC_PROVIDER_BASE_URL)}`,
  );
  const firstTimer = setTimeout(() => {
    runGuardedCycle(gatewayApiKey, providerKey, dryRun);
  }, 30_000);
  firstTimer.unref();
  const timer = setInterval(() => {
    runGuardedCycle(gatewayApiKey, providerKey, dryRun);
  }, intervalMs);
  timer.unref();
}
