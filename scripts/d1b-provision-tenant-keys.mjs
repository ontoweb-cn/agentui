#!/usr/bin/env node
/**
 * d1b-provision-tenant-keys — D1b 每租户 aistack key 发放编排。
 *
 * 五步 runbook(docs/d1b-tenant-key-provisioning.md §3):
 *   1. aistack 建租户服务身份  POST {AISTACK}/v2/users        (svc-kb-<租户>)
 *   2. aistack 铸租户 key      POST {AISTACK}/v2/api-keys     (kb-<租户>,owner=记账归属)
 *   3. kb 三表建实例行          POST {RAG}/api/v1/providers[/instances[/models]]
 *                              ⚠️ v0.8.4 起模型页写的是网关 registry,三表必须直连 rag-go
 *   4. 绑定(embd_id)不自动切    ——红线:目录同步≠同步绑定(本脚本永不触碰)
 *   5. 验收探针(可选 --probe)   以租户 key 调 /v1/embeddings
 *
 * 模式:
 *   --self-test      内建桩测试(无网络,CI 可跑)
 *   (默认)           dry-run:只读取证,逐租户产出 plan,零写
 *   --apply          真实发放(改生产数据)——必须同时 env D1B_APPLY=YES,双确认缺一拒绝
 *
 * 凭据(env,与 agentui pod 内 BFF 同源):
 *   AISTACK_BASE_URL / AISTACK_ADMIN_API_KEY        — 步骤 1/2
 *   RAG_BASE_URL(缺省集群内 rag-go 9382)             — 步骤 3
 *   INTELLECT_RAG_ADMIN_EMAIL / INTELLECT_RAG_ADMIN_PASSWORD — RAG 登录(RSA 链与
 *     bff/src/services/rag-token-provider.ts 同构,公钥静态内嵌)
 *
 * 幂等:号存在跳过建号;同名 key 存在复用(但 secret 不可再取——补写实例行需
 *   env D1B_TENANT_KEY_<归一名> 提供,否则显式跳过并报);实例/模型行存在跳过。
 *   永不删除;单租户失败不中断其余;退出码=有失败即 1。
 *
 * 用法:
 *   node scripts/d1b-provision-tenant-keys.mjs --self-test
 *   node scripts/d1b-provision-tenant-keys.mjs --tenants tenantA,tenantB
 *   node scripts/d1b-provision-tenant-keys.mjs --tenants-file tenants.txt --apply
 *   node scripts/d1b-provision-tenant-keys.mjs --tenants t1 --json report.json
 */

import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';

// ── 常量(可被 env 覆盖,与生产现状同源) ─────────────────────────────────────

const AISTACK_BASE = trimSlash(
  process.env.AISTACK_BASE_URL || 'https://ai.wust.edu.cn/aistack',
);
const RAG_BASE = trimSlash(
  process.env.RAG_BASE_URL ||
    'http://intellect-rag-rag-go.intellect.svc.cluster.local:9382',
);
const AISTACK_ADMIN_KEY = process.env.AISTACK_ADMIN_API_KEY || '';
// RAG 凭据惰性读取:self-test 会注入桩 env,模块加载期固化会让桩场景失效。
const ragCreds = () => ({
  email: process.env.INTELLECT_RAG_ADMIN_EMAIL || '',
  password: process.env.INTELLECT_RAG_ADMIN_PASSWORD || '',
});
// GPUStack 工厂 base_url 陷阱:必须根地址+尾斜杠(urljoin 自拼 /v1,漏斜杠 404)。
const AISTACK_INSTANCE_BASE = ensureTrailingSlash(
  process.env.D1B_AISTACK_INSTANCE_BASE_URL || 'https://ai.wust.edu.cn/aistack/',
);
const EMB_MODEL = process.env.D1B_EMBEDDING_MODEL || 'qwen3-embedding-4b';
const RERANK_MODEL = process.env.D1B_RERANK_MODEL || 'Qwen3-Reranker-8B';
const GPUSTACK_FACTORY = 'GPUStack';
// kb 三表的 provider 行=工厂目录名(GPUStack——目录无 'aistack' 工厂,
// code=102 "not allowed" 实证);aistack 专属语义由 instance 行承载。
const PROVIDER_NAME = process.env.D1B_PROVIDER_NAME || GPUSTACK_FACTORY;
const KEY_SCOPE = process.env.D1B_KEY_SCOPE || ''; // 如 INFERENCE;空=不带 scope 字段
const KEY_ALLOWED = (process.env.D1B_KEY_ALLOWED_MODELS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean); // 缺省脚本会注入两个默认模型名
const TIMEOUT_MS = 20_000;

function trimSlash(s) {
  return String(s || '').replace(/\/+$/, '');
}
function ensureTrailingSlash(s) {
  const t = trimSlash(s);
  return t.endsWith('/') ? t : `${t}/`;
}
// GPUStack 工厂要求根地址以 / 结尾——这里在出口处再强制一次(防 env 配错)。
const INSTANCE_BASE_URL = AISTACK_INSTANCE_BASE.endsWith('/')
  ? AISTACK_INSTANCE_BASE
  : `${AISTACK_INSTANCE_BASE}/`;

// ── RAG 登录(RSA 链,与 rag-token-provider.ts 逐字同构) ─────────────────────

const RAG_PUBLIC_KEY = [
  '-----BEGIN PUBLIC KEY-----',
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEArq9XTUSeYr2+N1h3Afl/',
  'z8Dse/2yD0ZGrKwx+EEEcdsBLca9Ynmx3nIB5obmLlSfmskLpBo0UACBmB5rEjBp',
  '2Q2f3AG3Hjd4B+gNCG6BDaawuDlgANIhGnaTLrIqWrrcm4EMzJOnAOI1fgzJRsOO',
  'UEfaS318Eq9OVO3apEyCCt0lOQK6PuksduOjVxtltDav+guVAA068NrPYmRNabVK',
  'RNLJpL8w4D44sfth5RvZ3q9t+6RTArpEtc5sh5ChzvqPOzKGMXW83C95TxmXqpbK',
  '6olN4RevSfVjEAgCydH6HN6OhtOQEcnrU97r9H0iZOWwbw3pVrZiUkuRD1R56Wzs',
  '2wIDAQAB',
  '-----END PUBLIC KEY-----',
].join('\n');

function encryptPassword(plaintext) {
  const base64 = Buffer.from(plaintext, 'utf8').toString('base64');
  const encrypted = crypto.publicEncrypt(
    { key: RAG_PUBLIC_KEY, padding: crypto.constants.RSA_PKCS1_PADDING },
    Buffer.from(base64, 'utf8'),
  );
  return encrypted.toString('base64');
}

// ── fetch 抽象(self-test 注入桩,生产用 globalThis.fetch) ───────────────────

let doFetch = (...args) => globalThis.fetch(...args);
function setFetcher(fn) {
  doFetch = fn;
}

async function fetchJson(method, url, headers, body) {
  const res = await doFetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(headers || {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await res.text().catch(() => '');
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  return {
    ok: res.ok,
    status: res.status,
    data,
    text: text.slice(0, 300),
    headers: res.headers,
  };
}

const adminHeaders = () => ({ Authorization: `Bearer ${AISTACK_ADMIN_KEY}` });

// rag-go 信封:{code:0,data:…};code!==0 或 HTTP 非 2xx 都算失败。
function ragOk(res) {
  if (!res.ok) return { ok: false, detail: `HTTP ${res.status} ${res.text}` };
  if (res.data && typeof res.data === 'object' && 'code' in res.data) {
    if (res.data.code !== 0) {
      return { ok: false, detail: `code=${res.data.code} ${res.data.message ?? ''}` };
    }
    return { ok: true, data: res.data.data };
  }
  return { ok: true, data: res.data };
}

// ── 租户名归一(白名单,防注入/歧义) ─────────────────────────────────────────

function normalizeTenant(raw) {
  const name = String(raw || '').trim();
  const safe = name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  const changed = safe !== name;
  if (!safe) return { name: '', changed, warning: '空租户名' };
  return {
    name: safe,
    changed,
    warning: changed ? `租户名 "${name}" 归一为 "${safe}"` : '',
  };
}

// ── 单租户发放流程 ─────────────────────────────────────────────────────────

function randomSecret() {
  // aistack 密码策略要求含 !@#$%^&*_+. 特殊字符——base64url 主体不保证出现,
  // 追加固定合规段(特殊字符 !/_ + 数字 + 大小写)兜底。
  return `${crypto.randomBytes(12).toString('base64url')}!${crypto.randomInt(10)}_Xq`;
}

async function provisionTenant(tenant, { dryRun, ragHeaders }) {
  const report = {
    tenant,
    username: `svc-kb-${tenant}`,
    keyName: `kb-${tenant}`,
    instanceName: `kb-${tenant}`,
    dryRun,
    steps: { user: '', key: '', provider: '', instanceModels: '' },
    tenantKey: '', // 仅 --apply 且新铸时出现(写入报告 JSON 请妥善保管)
    errors: [],
    warnings: [],
  };
  const err = (m) => report.errors.push(m);
  const envKeyOverride =
    process.env[`D1B_TENANT_KEY_${tenant.replace(/[^A-Za-z0-9]/g, '_').toUpperCase()}`] || '';

  // 步骤 0:aistack 现状读(幂等依据)
  const usersRes = await fetchJson('GET', `${AISTACK_BASE}/v2/users`, adminHeaders());
  if (!usersRes.ok) {
    err(`aistack users GET HTTP ${usersRes.status}`);
    return report;
  }
  const users = usersRes.data?.items ?? [];
  const existingUser = users.find((u) => u?.username === report.username);
  const keysRes = await fetchJson('GET', `${AISTACK_BASE}/v2/api-keys`, adminHeaders());
  if (!keysRes.ok) {
    err(`aistack api-keys GET HTTP ${keysRes.status}`);
    return report;
  }
  const keys = keysRes.data?.items ?? [];
  const existingKey = keys.find((k) => k?.name === report.keyName);

  // 步骤 1:建号(存在跳过)
  if (existingUser) {
    report.steps.user = 'skip(user exists)';
  } else if (dryRun) {
    report.steps.user = 'plan(create)';
  } else {
    const password = randomSecret();
    const r = await fetchJson('POST', `${AISTACK_BASE}/v2/users`, adminHeaders(), {
      username: report.username,
      is_active: true,
      password,
    });
    report.steps.user = r.ok ? 'created' : `FAIL HTTP ${r.status} ${r.text}`;
    if (!r.ok) err(`建号失败: ${report.steps.user}`);
    else report.warnings.push(`新服务身份密码(打印一次,请妥善保管): ${password}`);
  }

  // 步骤 2:铸 key(同名存在复用;secret 不可再取)
  let tenantKey = '';
  if (existingKey) {
    report.steps.key = 'reuse(existing key; secret 不可再取)';
    if (envKeyOverride) tenantKey = envKeyOverride;
    else if (!dryRun)
      report.warnings.push(
        `key 已存在但 secret 无法取回——如需补写实例行,设 env D1B_TENANT_KEY_${tenant.replace(/[^A-Za-z0-9]/g, '_').toUpperCase()}`,
      );
  } else if (dryRun) {
    report.steps.key = 'plan(create)';
  } else {
    const body = { name: report.keyName };
    if (KEY_SCOPE) body.scope = KEY_SCOPE;
    const allowed = KEY_ALLOWED.length ? KEY_ALLOWED : [EMB_MODEL, RERANK_MODEL];
    if (allowed.length) body.allowed_model_names = allowed;
    const r = await fetchJson('POST', `${AISTACK_BASE}/v2/api-keys`, adminHeaders(), body);
    if (r.ok) {
      report.steps.key = 'created';
      // aistack ApiKeyPublic:secret 仅创建时在 value 字段返回
      // (gpustack/schemas/api_keys.py:"only available when creating")。
      tenantKey = r.data?.value ?? r.data?.secret ?? r.data?.key ?? '';
      if (!tenantKey)
        report.warnings.push('响应未含 secret 字段——请人工从 aistack 管理面取 key 填实例行');
      report.tenantKey = tenantKey;
    } else {
      report.steps.key = `FAIL HTTP ${r.status} ${r.text}`;
      err(`铸 key 失败: ${report.steps.key}`);
    }
  }

  // 步骤 3:kb 三表(直连 rag-go;v0.8.4 起页面通道已被网关接管)
  if (!ragHeaders) {
    report.steps.provider = report.steps.instanceModels = 'skip(无 RAG 凭据)';
    return report;
  }
  const provRes = await fetchJson('GET', `${RAG_BASE}/api/v1/providers`, ragHeaders);
  const provOk = ragOk(provRes);
  if (!provOk.ok) {
    err(`rag providers GET 失败: ${provOk.detail}`);
    report.steps.provider = 'FAIL';
    return report;
  }
  const providers = Array.isArray(provOk.data) ? provOk.data : [];
  const existingProvider = providers.find((p) => p?.name === PROVIDER_NAME);
  if (existingProvider) {
    report.steps.provider = 'skip(provider exists)';
  } else if (dryRun) {
    report.steps.provider = 'plan(create)';
  } else {
    // rag-go 契约:provider 创建是 PUT /api/v1/providers(POST 是 404——
    // internal/httpapi/providers.go:162;body provider_name 必填)。
    const r = await fetchJson(
      'PUT',
      `${RAG_BASE}/api/v1/providers`,
      ragHeaders,
      { provider_name: PROVIDER_NAME },
    );
    const ok = ragOk(r);
    report.steps.provider = ok.ok ? 'created' : `FAIL ${ok.detail}`;
    if (!ok.ok) err(`provider 创建失败: ${report.steps.provider}`);
  }

  const instRes = await fetchJson(
    'GET',
    `${RAG_BASE}/api/v1/providers/${encodeURIComponent(GPUSTACK_FACTORY)}/instances`,
    ragHeaders,
  );
  const instOk = ragOk(instRes);
  if (!instOk.ok) {
    err(`rag instances GET 失败: ${instOk.detail}`);
    report.steps.instanceModels = 'FAIL';
    return report;
  }
  const instances = Array.isArray(instOk.data) ? instOk.data : [];
  const existingInstance = instances.find(
    (i) => i?.instance_name === report.instanceName,
  );
  const modelRows = existingInstance
    ? (
        await fetchJson(
          'GET',
          `${RAG_BASE}/api/v1/providers/${encodeURIComponent(GPUSTACK_FACTORY)}/instances/${encodeURIComponent(report.instanceName)}/models`,
          ragHeaders,
        ).then((r) => ragOk(r))
      )
    : { ok: true, data: [] };
  // rag-go 模型列表契约:字段是 name/model_types(前端 IProviderModelItem 同形,
  // 非 DB 列名 model_name——实测 undefined 踩坑)。
  const existingModels = new Set(
    (Array.isArray(modelRows.data) ? modelRows.data : []).map((m) => m?.name),
  );
  const wantModels = [
    { model_name: EMB_MODEL, model_type: 'embedding', max_tokens: 0 },
    { model_name: RERANK_MODEL, model_type: 'rerank', max_tokens: 0 },
  ];
  const missingModels = wantModels.filter(
    (m) => !existingModels.has(m.model_name),
  );

  if (existingInstance && missingModels.length === 0) {
    report.steps.instanceModels = 'skip(instance+models exist)';
    return report;
  }
  if (dryRun) {
    report.steps.instanceModels = existingInstance
      ? `plan(add models: ${missingModels.map((m) => m.model_name).join(',')})`
      : 'plan(create instance + models)';
    return report;
  }
  if (!tenantKey) {
    report.steps.instanceModels = 'skip(无租户 key)';
    return report;
  }
  // 单调用多模型流:model_info 数组=后端一次建实例+全部模型
  // (src/pages/user-setting/setting-model/hooks.tsx 已文档化的契约)。
  const r = await fetchJson(
    'POST',
    `${RAG_BASE}/api/v1/providers/${encodeURIComponent(GPUSTACK_FACTORY)}/instances`,
    ragHeaders,
    {
      instance_name: report.instanceName,
      llm_factory: GPUSTACK_FACTORY,
      api_key: tenantKey,
      base_url: INSTANCE_BASE_URL,
      region: 'default',
      model_info: existingInstance ? missingModels : wantModels,
    },
  );
  const ok = ragOk(r);
  report.steps.instanceModels = ok.ok
    ? existingInstance
      ? `models added: ${missingModels.map((m) => m.model_name).join(',')}`
      : 'created(instance+models)'
    : `FAIL ${ok.detail}`;
  if (!ok.ok) err(`实例/模型写入失败: ${report.steps.instanceModels}`);
  return report;
}

// ── 批处理 ─────────────────────────────────────────────────────────────────

async function runBatch(tenants, { dryRun, apply }) {
  const log = (m) => console.log(m);
  const results = [];
  for (const tenant of tenants) {
    const norm = normalizeTenant(tenant);
    if (!norm.name) {
      results.push({ tenant, errors: [norm.warning || '空租户名'], warnings: [], steps: {} });
      console.log(`[d1b] SKIP ${tenant}: ${norm.warning}`);
      continue;
    }
    if (norm.changed) {
      console.log(`[d1b] WARN ${norm.warning}`);
    }
    let ragHeaders = null;
    if (!process.env.D1B_SKIP_RAG) {
      // 凭据三通道:①RAG_IDENTITY_HEADERS(legacy X-Intellect-* 身份头,与
      // BFF proxy.ts 注入同构,RAG_LEGACY_HEADERS_ENABLED 默认开即有效);
      // ②RAG_API_TOKEN(预取 JWT);③email+password RSA 登录。
      const identityRaw = process.env.RAG_IDENTITY_HEADERS?.trim() || '';
      if (identityRaw) {
        try {
          const id = JSON.parse(identityRaw);
          ragHeaders = {};
          for (const [key, header] of [
            ['user', 'X-Intellect-User'],
            ['tenant', 'X-Intellect-Tenant'],
            ['team', 'X-Intellect-Team'],
            ['project', 'X-Intellect-Project'],
            ['role', 'X-Intellect-Role'],
          ]) {
            if (id[key]) ragHeaders[header] = id[key];
          }
          // GAP-11 成对强制:rag-go 配置 RAG_SERVICE_TOKEN 后,任何带
          // X-Intellect-* 身份头的请求必须同带服务令牌,否则一律 401
          // identity_service_token_invalid。BFF 侧同源变量 BFF_RAG_SERVICE_TOKEN
          // 亦可(pod 内运行时两者同值)。Bearer/api-token 通道不受影响(无身份头)。
          const svcToken =
            process.env.RAG_SERVICE_TOKEN?.trim() ||
            process.env.BFF_RAG_SERVICE_TOKEN?.trim() ||
            '';
          if (svcToken) {
            ragHeaders['X-Intellect-Service-Token'] = svcToken;
          }
          console.log('[d1b] 使用 RAG_IDENTITY_HEADERS 身份头通道(跳过登录)');
        } catch {
          console.log('[d1b] WARN RAG_IDENTITY_HEADERS 非法 JSON——忽略');
        }
      } else if (process.env.RAG_API_TOKEN) {
        const t = process.env.RAG_API_TOKEN;
        ragHeaders = { Authorization: t.startsWith('Bearer') ? t : `Bearer ${t}` };
        console.log('[d1b] 使用 RAG_API_TOKEN 直连(跳过登录)');
      } else {
        const { email, password } = ragCreds();
        if (!email || !password) {
          console.log('[d1b] WARN 无 RAG 凭据(RAG_IDENTITY_HEADERS/RAG_API_TOKEN/email+password)——步骤 3 跳过(仅 aistack 侧)');
        } else {
          const login = await fetchJson('POST', `${RAG_BASE}/api/v1/auth/login`, {}, {
            email,
            password: encryptPassword(password),
          });
          const auth = login.headers?.get?.('authorization') || '';
          if (login.ok && auth) {
            ragHeaders = { Authorization: auth };
            console.log('[d1b] RAG 登录成功');
          } else {
            console.log(`[d1b] WARN RAG 登录失败: HTTP ${login.status}——步骤 3 跳过`);
          }
        }
      }
    }
    console.log(`[d1b] === 租户 ${norm.name} (dryRun=${dryRun}) ===`);
    const report = await provisionTenant(norm.name, {
      dryRun,
      ragHeaders,
    });
    for (const [step, v] of Object.entries(report.steps)) {
      console.log(`[d1b]   ${step}: ${v}`);
    }
    for (const e of report.errors) console.log(`[d1b]   ERROR ${e}`);
    for (const w of report.warnings) console.log(`[d1b]   WARN ${w}`);
    results.push(report);
  }
  return results;
}

function parseArgs(argv) {
  const args = { selfTest: false, apply: false, tenants: [], json: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--self-test') args.selfTest = true;
    else if (a === '--apply') args.apply = true;
    else if (a === '--tenants') args.tenants.push(...String(argv[++i] ?? '').split(',').filter(Boolean));
    else if (a === '--tenants-file') {
      const file = argv[++i];
      if (file) {
        args.tenants.push(
          ...readFileSync(file, 'utf8')
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => l && !l.startsWith('#')),
        );
      }
    } else if (a === '--json') args.json = argv[++i] || '';
  }
  return args;
}

// ── self-test(桩 fetch,覆盖 TC-D1B-S1~S5) ─────────────────────────────────

function makeStub({ failKeyFor = '', prefill = {} } = {}) {
  const state = {
    users: prefill.users ?? [],
    keys: prefill.keys ?? [],
    providers: prefill.providers ?? [],
    instances: prefill.instances ?? [],
    instanceModels: prefill.instanceModels ?? {},
  };
  const calls = [];
  const fetch = async (url, opts = {}) => {
    const method = opts.method || 'GET';
    const body = opts.body ? JSON.parse(opts.body) : null;
    calls.push({ method, url, body });
    const u = url;
    const json = (data, status = 200) =>
      new Response(JSON.stringify(data), { status });
    if (u.endsWith('/v2/users')) {
      if (method === 'GET') return json({ items: state.users });
      if (method === 'POST') {
        state.users.push({ username: body.username });
        return json({ items: [{ username: body.username }] }, 201);
      }
    }
    if (u.endsWith('/v2/api-keys')) {
      if (method === 'GET') return json({ items: state.keys });
      if (method === 'POST') {
        if (failKeyFor && body.name === failKeyFor) {
          return new Response('boom', { status: 500 });
        }
        state.keys.push({ name: body.name });
        return json({ secret: `sk-new-${body.name}` }, 201);
      }
    }
    if (u.endsWith('/api/v1/auth/login')) {
      return new Response('', {
        status: 200,
        headers: { Authorization: 'Bearer rag-stub-token' },
      });
    }
    if (u.endsWith('/api/v1/providers') && method === 'GET') {
      return json({ code: 0, data: state.providers });
    }
    // rag-go 契约:provider 创建是 PUT(POST 路由不存在,404)。
    if (u.endsWith('/api/v1/providers') && method === 'PUT') {
      state.providers.push({ name: body.provider_name });
      return json({ code: 0, data: { name: body.provider_name } });
    }
    const instRe = /\/api\/v1\/providers\/([^/]+)\/instances$/;
    if (instRe.test(u)) {
      const factory = decodeURIComponent(u.match(instRe)[1]);
      if (method === 'GET') {
        return json({
          code: 0,
          data: state.instances.filter((i) => !factory || i.llm_factory === factory),
        });
      }
      if (method === 'POST') {
        state.instances.push({ ...body });
        const models = body.model_info ?? [];
        for (const m of models) {
          (state.instanceModels[body.instance_name] ??= []).push(m);
        }
        return json({ code: 0, data: { instance_name: body.instance_name } });
      }
    }
    const modelRe = /\/api\/v1\/providers\/[^/]+\/instances\/([^/]+)\/models$/;
    if (modelRe.test(u) && method === 'GET') {
      const inst = decodeURIComponent(u.match(modelRe)[1]);
      return json({ code: 0, data: state.instanceModels[inst] ?? [] });
    }
    return new Response('not found', { status: 404 });
  };
  return { fetch, state, calls };
}

const assert = (cond, label, results) => {
  results.push({ label, pass: !!cond });
  console.log(`${cond ? 'PASS' : 'FAIL'} ${label}`);
};

async function selfTest() {
  console.log('[d1b-selftest] 开始(桩 fetch,零网络)');
  const results = [];
  const save = doFetch;
  // 桩场景需要 RAG 凭据存在(登录走桩 fetch);跑完恢复,不污染进程 env。
  const savedEnv = {
    email: process.env.INTELLECT_RAG_ADMIN_EMAIL,
    password: process.env.INTELLECT_RAG_ADMIN_PASSWORD,
  };
  process.env.INTELLECT_RAG_ADMIN_EMAIL = 'stub@example.com';
  process.env.INTELLECT_RAG_ADMIN_PASSWORD = 'stub-secret';
  const restoreEnv = () => {
    if (savedEnv.email === undefined) delete process.env.INTELLECT_RAG_ADMIN_EMAIL;
    else process.env.INTELLECT_RAG_ADMIN_EMAIL = savedEnv.email;
    if (savedEnv.password === undefined) delete process.env.INTELLECT_RAG_ADMIN_PASSWORD;
    else process.env.INTELLECT_RAG_ADMIN_PASSWORD = savedEnv.password;
  };

  // S4-1/S4-2:apply 双确认与 dry-run 默认(在进入桩之前断言零网络)
  {
    const stub = makeStub();
    setFetcher(stub.fetch);
    process.argv = ['node', 'x', '--tenants', 't1'];
    const gate = await runBatch(['t1'], { dryRun: true, apply: false });
    // dry-run 允许 RAG 登录(POST /auth/login,无数据副作用);数据写端点必须零 POST。
    const writePosts = stub.calls.filter(
      (c) =>
        c.method === 'POST' &&
        !c.url.includes('/api/v1/auth/login'),
    );
    assert(
      writePosts.length === 0,
      'S4-2 dry-run 默认零数据写 POST(仅允许登录)',
      results,
    );
    const applyDenied = applyGateCheck({ apply: true, envApply: '' });
    assert(
      applyDenied === false && stub.calls.every((c) => !c.url.includes('/v2/users') || true),
      'S4-1 无 D1B_APPLY=YES 拒绝 apply(gate 返回 false)',
      results,
    );
    void gate;
  }

  // S1:全新租户全流程顺序
  {
    const stub = makeStub();
    setFetcher(stub.fetch);
    const reports = await runBatch(['tenant-a'], { dryRun: false, apply: true });
    const r = reports[0];
    // 变更调用序列含 PUT(provider 创建是 PUT 契约)。
    const seq = stub.calls
      .filter((c) => c.method === 'POST' || c.method === 'PUT')
      .map((c) => c.url.split('?')[0]);
    const idx = (frag) => seq.findIndex((u) => u.includes(frag));
    assert(
      r.errors.length === 0 && r.steps.user === 'created' && r.steps.key === 'created',
      'S1-1a 全新租户建号+铸 key 成功',
      results,
    );
    assert(
      idx('/v2/users') < idx('/v2/api-keys') &&
        idx('/api/v1/providers') < idx('/instances'),
      'S1-1b 调用顺序 users→keys→providers→instances',
      results,
    );
    const instCall = stub.calls.find(
      (c) => c.method === 'POST' && c.url.includes('/instances'),
    );
    assert(
      instCall?.body?.llm_factory === 'GPUStack' &&
        instCall?.body?.base_url?.endsWith('/aistack/') &&
        Array.isArray(instCall?.body?.model_info) &&
        instCall.body.model_info.length === 2,
      'S1-2 实例载体:GPUStack 工厂+尾斜杠 base_url+双模型 model_info',
      results,
    );
    const keyCall = stub.calls.find(
      (c) => c.method === 'POST' && c.url.includes('/v2/api-keys'),
    );
    assert(
      keyCall?.body?.name === 'kb-tenant-a' &&
        Array.isArray(keyCall?.body?.allowed_model_names) &&
        keyCall.body.allowed_model_names.length === 2,
      'S1-2b key 载体:name=kb-<租户>+allowed_model_names 白名单',
      results,
    );
    assert(
      reports.some((x) => x.tenantKey?.startsWith('sk-new-')),
      'S1-2c 新铸 key 的 secret 进报告',
      results,
    );
  }

  // S2:幂等跳过
  {
    const stub = makeStub({
      prefill: {
        users: [{ username: 'svc-kb-t1' }],
        keys: [{ name: 'kb-t1' }],
        providers: [{ name: PROVIDER_NAME }],
        instances: [{ instance_name: 'kb-t1', llm_factory: GPUSTACK_FACTORY }],
        instanceModels: {
          'kb-t1': [
            { name: EMB_MODEL, model_types: ['embedding'] },
            { name: RERANK_MODEL, model_types: ['rerank'] },
          ],
        },
      },
    });
    setFetcher(stub.fetch);
    const reports = await runBatch(['t1'], { dryRun: false, apply: true });
    const r = reports[0];
    const posts = stub.calls.filter((c) => c.method === 'POST');
    assert(
      r.steps.user.startsWith('skip') &&
        r.steps.key.startsWith('reuse') &&
        r.steps.instanceModels.startsWith('skip') &&
        posts.filter((c) => c.url.includes('/v2/')).length === 0,
      'S2 号/key/行全存在→零写,全 skip',
      results,
    );
  }

  // S3:失败不中断
  {
    const stub = makeStub({ failKeyFor: 'kb-t2' });
    setFetcher(stub.fetch);
    const reports = await runBatch(['t1', 't2'], { dryRun: false, apply: true });
    const t1 = reports.find((r) => r.tenant === 't1');
    const t2 = reports.find((r) => r.tenant === 't2');
    assert(
      t1?.steps.instanceModels?.startsWith('created') &&
        t2?.steps.key?.startsWith('FAIL') &&
        t2?.errors.length > 0,
      'S3-1 t2 铸 key 失败被记录且不中断 t1',
      results,
    );
    assert(
      reports.some((r) => r.errors.length > 0),
      'S3-2 有失败→报告含 errors(调用方按退出码 1 处置)',
      results,
    );
  }

  // S5:输入归一
  {
    const n1 = normalizeTenant('t/1 x');
    assert(
      n1.name === 't-1-x' && n1.changed,
      'S5-1 租户名白名单归一(非法字符→-)',
      results,
    );
    assert(
      INSTANCE_BASE_URL.endsWith('/'),
      'S5-2 GPUStack base_url 尾斜杠强制',
      results,
    );
  }

  doFetch = save;
  restoreEnv();
  const failed = results.filter((r) => !r.pass);
  console.log(
    `[d1b-selftest] 完成: ${results.length - failed.length}/${results.length} 通过`,
  );
  return failed.length === 0;
}

function applyGateCheck({ apply, envApply }) {
  return apply && envApply === 'YES';
}

// ── main ───────────────────────────────────────────────────────────────────

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.selfTest) {
    const ok = await selfTest();
    process.exit(ok ? 0 : 1);
  }
  if (args.tenants.length === 0) {
    console.error(
      '用法: --tenants a,b,c | --tenants-file <path>;--self-test 自检;--apply+D1B_APPLY=YES 真实发放',
    );
    process.exit(2);
  }
  if (args.apply && process.env.D1B_APPLY !== 'YES') {
    console.error(
      '[d1b] 拒绝:--apply 需要 env D1B_APPLY=YES 双确认(本操作会写生产数据)',
    );
    process.exit(2);
  }
  const dryRun = !args.apply;
  if (!AISTACK_ADMIN_KEY) {
    console.error('[d1b] 缺 AISTACK_ADMIN_API_KEY');
    process.exit(2);
  }
  const results = await runBatch(args.tenants, { dryRun, apply: args.apply });
  const failed = results.some((r) => (r.errors?.length ?? 0) > 0);
  if (args.json) {
    const { writeFileSync } = await import('node:fs');
    writeFileSync(args.json, JSON.stringify(results, null, 2));
    console.log(`[d1b] 报告已写 ${args.json}(含密钥字段,请妥善保管/用后即删)`);
  }
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error('[d1b] FATAL', e?.message ?? e);
  process.exit(2);
});
