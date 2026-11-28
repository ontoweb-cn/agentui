#!/usr/bin/env node
/**
 * 1b-residual 批 2 管理端 E2E（CDP，真实 UI）
 *
 * 覆盖：
 *  - A3 log_levels：登录后经 BFF 读写（无 UI 入口，属契约级验证）
 *  - A4 沙箱页：5 provider 单选 + local 真实执行测试 + 非法 endpoint 的后端校验文案
 *  - A5 用户删除：新建 e2e 用户 → 停用 → 删除 → 列表消失（全程 UI）
 *
 * 用法（与 e2e-admin-g5.mjs 相同的环境变量）：
 *   CDP_URL=http://127.0.0.1:9333 APP_URL=http://localhost:9392 \
 *   E2E_OUT=<截图目录> node scripts/e2e-admin-sandbox-users.mjs
 *
 * 前置：BFF 的 KB_PLATFORM_URL 必须指向 kb-platform（Go），否则证据会落到 Flask。
 */
import fs from 'node:fs';
import path from 'node:path';

import WebSocket from 'ws';

const CDP_URL = process.env.CDP_URL || 'http://127.0.0.1:9333';
const APP_URL = (process.env.APP_URL || 'http://localhost:9392').replace(/\/+$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? '';
if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  throw new Error(
    'ADMIN_EMAIL / ADMIN_PASSWORD 必须显式传入：脚本不内置管理员凭据。',
  );
}
const OUT =
  process.env.E2E_OUT ||
  '/Users/simon/workspace/intellect-kb-app/docs/superpowers/deliveries/1b-residual/results';
const E2E_EMAIL = process.env.E2E_USER || 'e2e-1bres-del@example.com';
const E2E_PASSWORD = process.env.E2E_PASSWORD || 'e2e-1bres-pass-123';

fs.mkdirSync(OUT, { recursive: true });

const targets = await (await fetch(`${CDP_URL}/json/list`)).json();
const page = targets.find((t) => t.type === 'page');
if (!page) throw new Error(`no page target on ${CDP_URL}`);

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve) => ws.once('open', resolve));

let seq = 0;
const pending = new Map();
const net = [];
ws.on('message', (raw) => {
  const msg = JSON.parse(raw.toString());
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg.result);
    pending.delete(msg.id);
  } else if (msg.method === 'Network.responseReceived') {
    const url = msg.params.response.url;
    if (url.includes('/api/v1/admin/')) net.push(`${msg.params.response.status} ${url.replace(APP_URL, '')}`);
  }
});

const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });

const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  fs.writeFileSync(path.join(OUT, name), Buffer.from(data, 'base64'));
  console.log('SHOT', name);
};

const goto = async (p, wait = 6000) => {
  await send('Page.navigate', { url: `${APP_URL}${p}` });
  await sleep(wait);
};

const fill = (selector, value, root = 'document') =>
  ev(`(() => {
    const scope = ${root === 'dialog' ? 'document.querySelector(\'[role="dialog"]\') || document' : 'document'};
    const el = scope.querySelector(${JSON.stringify(selector)});
    if (!el) return 'missing';
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return el.value;
  })()`);

const clickText = (text, root = 'document', tagList = 'button, [role="radio"], label, [role="menuitem"], [role="option"]') =>
  ev(`(() => {
    const scope = ${root === 'dialog' ? 'document.querySelector(\'[role="dialog"]\') || document' : 'document'};
    const el = [...scope.querySelectorAll(${JSON.stringify(tagList)})].find((b) => new RegExp(${JSON.stringify(text)}, 'i').test(b.textContent || ''));
    if (!el) return 'missing';
    el.click();
    return 'clicked';
  })()`);

const dialogText = () =>
  ev(`(document.querySelector('[role="dialog"]')?.innerText || '').replace(/\\n/g, ' | ').slice(0, 500)`);

await send('Page.enable');
await send('Runtime.enable');
await send('Network.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1200, deviceScaleFactor: 1, mobile: false });

// ---- 登录（必须走 UI，Go 会话与 Flask 会话不通用）------------------------
await goto('/admin/logout', 3000);
await ev('localStorage.clear(); sessionStorage.clear(); document.cookie = "kb_admin_session=; Max-Age=0; path=/"; "cleared"');
await goto('/admin', 5000);
await fill('input[name="email"]', ADMIN_EMAIL);
await fill('input[name="password"]', ADMIN_PASSWORD);
await sleep(400);
await clickText('登录|Sign in|Login');
await sleep(8000);
console.log('LOGIN_PATH', await ev('location.pathname'));

// ---- A3 log_levels（无 UI 入口，契约级；鉴权头取 admin 登录写入的 Authorization）--
const authHeader = `(localStorage.getItem('Authorization') || '')`;
console.log(
  'A3_GET',
  await ev(`(async () => { const r = await fetch('/api/v1/admin/log_levels', { headers: { Authorization: ${authHeader} } }); return r.status + ' ' + (await r.text()).slice(0, 200); })()`),
);
console.log(
  'A3_PUT_INVALID',
  await ev(`(async () => {
    const r = await fetch('/api/v1/admin/log_levels', { method: 'PUT', headers: {'Content-Type':'application/json', Authorization: ${authHeader}}, body: JSON.stringify({ pkg_name: 'kb-platform', level: 'TRACE' }) });
    return r.status + ' ' + (await r.text()).slice(0, 200);
  })()`),
);
console.log(
  'A3_PUT_VALID',
  await ev(`(async () => {
    const r = await fetch('/api/v1/admin/log_levels', { method: 'PUT', headers: {'Content-Type':'application/json', Authorization: ${authHeader}}, body: JSON.stringify({ pkg_name: 'kb-platform', level: 'DEBUG' }) });
    return r.status + ' ' + (await r.text()).slice(0, 200);
  })()`),
);
console.log(
  'A3_GET_AFTER',
  await ev(`(async () => { const r = await fetch('/api/v1/admin/log_levels', { headers: { Authorization: ${authHeader} } }); return r.status + ' ' + (await r.text()).slice(0, 200); })()`),
);
// 还原为 INFO，避免把共享环境留在 DEBUG
console.log(
  'A3_RESTORE',
  await ev(`(async () => {
    const r = await fetch('/api/v1/admin/log_levels', { method: 'PUT', headers: {'Content-Type':'application/json', Authorization: ${authHeader}}, body: JSON.stringify({ pkg_name: 'kb-platform', level: 'INFO' }) });
    return r.status;
  })()`),
);

// ---- A4 沙箱页 ----------------------------------------------------------
await goto('/admin/sandbox-settings', 8000);
console.log('A4_PROVIDER_RADIOS', await ev(`document.querySelectorAll('[role="radio"]').length`));
await shot('TC-RES-A4-01-sandbox-providers.png');

console.log(
  'A4_PICK_LOCAL',
  await ev(`(() => {
    const radios = [...document.querySelectorAll('[role="radio"]')];
    const labelOf = (r) => (document.querySelector('label[for="' + r.id + '"]') || r.closest('label'));
    const textOf = (r) => (labelOf(r)?.innerText || r.getAttribute('aria-label') || r.parentElement?.innerText || '').trim();
    const local = radios.find((r) => /^local\\b/i.test(textOf(r)));
    if (!local) return 'missing:' + radios.map(textOf).join('|');
    if (local.getAttribute('aria-checked') === 'true' || local.dataset.state === 'checked') return 'already-local';
    (labelOf(local) || local).click();
    return 'clicked';
  })()`),
);
await sleep(2500);
console.log('A4_LOCAL_FIELDS', await ev(`[...document.querySelectorAll('form input, form textarea')].map((i) => i.id).join(',')`));
console.log('A4_TEST_LOCAL', await clickText('测试连接|Test [Cc]onnection'));
await sleep(7000);
console.log('A4_TEST_LOCAL_RESULT', await dialogText());
await shot('TC-RES-A4-02-test-local.png');
await clickText('关闭|Close', 'dialog');
await sleep(1000);

console.log(
  'A4_PICK_SELF',
  await ev(`(() => {
    const radios = [...document.querySelectorAll('[role="radio"]')];
    const labelOf = (r) => (document.querySelector('label[for="' + r.id + '"]') || r.closest('label'));
    const textOf = (r) => (labelOf(r)?.innerText || r.getAttribute('aria-label') || r.parentElement?.innerText || '').trim();
    const self = radios.find((r) => /^self/i.test(textOf(r)));
    if (!self) return 'missing:' + radios.map(textOf).join('|');
    if (self.getAttribute('aria-checked') === 'true' || self.dataset.state === 'checked') return 'already-self-managed';
    (labelOf(self) || self).click();
    return 'clicked';
  })()`),
);
await sleep(2500);
console.log('A4_FILL_ENDPOINT', await fill('input#endpoint', 'ftp://nope'));
await sleep(400);
console.log('A4_TEST_SELF', await clickText('测试连接|Test [Cc]onnection'));
await sleep(7000);
console.log('A4_TEST_SELF_RESULT', await dialogText());
await shot('TC-RES-A4-03-test-invalid-endpoint.png');
await clickText('关闭|Close', 'dialog');
await sleep(1000);

// ---- A5 用户删除 --------------------------------------------------------
await goto('/admin/users', 7000);
const rowText = () =>
  ev(`(() => {
    const row = [...document.querySelectorAll('tbody tr')].find((r) => /${E2E_EMAIL}/.test(r.innerText || ''));
    return row ? row.innerText.replace(/\\n/g, ' | ') : 'missing-row';
  })()`);

// 可重复运行：先按邮箱搜索，行存在就跳过创建
await fill('input[placeholder]', E2E_EMAIL);
await sleep(3500);
console.log('A5_PRE_EXISTING', await rowText());

if ((await rowText()) === 'missing-row') {
  console.log('A5_OPEN_CREATE', await clickText('新建用户|New [Uu]ser|创建用户'));
  await sleep(1500);
  console.log(
    'A5_CREATE_FIELDS',
    await ev(`[...document.querySelectorAll('[role="dialog"] input')].map((i) => i.name || i.id || i.type).join(',')`),
  );
  console.log(
    'A5_CREATE_FILLED',
    await ev(`(() => {
      const d = document.querySelector('[role="dialog"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      const inputs = [...d.querySelectorAll('input')].filter((i) => !i.disabled && i.type !== 'checkbox');
      const values = [${JSON.stringify(E2E_EMAIL)}, ${JSON.stringify(E2E_PASSWORD)}, ${JSON.stringify(E2E_PASSWORD)}];
      inputs.forEach((input, idx) => {
        setter.call(input, values[idx] ?? values[values.length - 1]);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('blur', { bubbles: true }));
      });
      return inputs.length + ':' + inputs.map((i) => i.value).join(',');
    })()`),
  );
  await sleep(400);
  // 直接 requestSubmit：点击 Dialog 底部按钮不会冒泡到 react-hook-form 的 submit
  console.log(
    'A5_SUBMIT_CREATE',
    await ev(`(() => {
      const d = document.querySelector('[role="dialog"]');
      const form = d?.querySelector('form');
      const btn = [...(d?.querySelectorAll('button') || [])].find((b) => /确认|Confirm/.test(b.textContent || ''));
      if (!form || !btn) return 'no-form-or-btn';
      form.requestSubmit(btn);
      return 'submitted';
    })()`),
  );
  await sleep(5000);
  console.log('A5_CREATE_DIALOG', await ev(`document.querySelector('[role="dialog"]') ? 'still-open' : 'closed'`));
  if ((await ev(`document.querySelector('[role="dialog"]') ? 'open' : 'x'`)) === 'open') {
    console.log('A5_CREATE_DIALOG_TEXT', await dialogText());
  }
  await fill('input[placeholder]', E2E_EMAIL);
  await sleep(3500);
}
console.log('A5_FOUND', await rowText());
await shot('TC-RES-A5-01-user-row.png');

// 停用：点行内状态 Select，选 Inactive
console.log(
  'A5_OPEN_STATUS',
  await ev(`(() => {
    const row = [...document.querySelectorAll('tbody tr')].find((r) => /${E2E_EMAIL}/.test(r.innerText || ''));
    if (!row) return 'missing-row';
    const trigger = [...row.querySelectorAll('[role="combobox"], button')].find((b) => /Active|Inactive|启用|停用/.test(b.textContent || ''));
    if (!trigger) return 'no-trigger';
    trigger.click();
    return 'clicked';
  })()`),
);
await sleep(1200);
console.log(
  'A5_PICK_INACTIVE',
  await ev(`(() => {
    const opt = [...document.querySelectorAll('[role="option"]')].find((o) => /Inactive|已停用|停用|禁用/.test(o.textContent || ''));
    if (!opt) return 'no-option:' + [...document.querySelectorAll('[role="option"]')].map((o) => o.textContent).join('|');
    opt.click();
    return 'clicked';
  })()`),
);
await sleep(4000);
console.log('A5_AFTER_DEACTIVATE', await rowText());
await shot('TC-RES-A5-02-deactivated.png');

// 删除：行内最后一个 icon 按钮（LucideTrash2）→ 确认
console.log(
  'A5_OPEN_DELETE',
  await ev(`(() => {
    const row = [...document.querySelectorAll('tbody tr')].find((r) => /${E2E_EMAIL}/.test(r.innerText || ''));
    if (!row) return 'missing-row';
    const buttons = [...row.querySelectorAll('button')];
    const danger = buttons[buttons.length - 1];
    if (!danger) return 'no-button';
    danger.click();
    return 'clicked:' + buttons.length;
  })()`),
);
await sleep(1500);
console.log('A5_DELETE_DIALOG', await dialogText());
await shot('TC-RES-A5-03-delete-confirm.png');
console.log('A5_CONFIRM_DELETE', await clickText('删除|Delete', 'dialog'));
await sleep(5000);
console.log('A5_AFTER_DELETE', await rowText());
await shot('TC-RES-A5-04-after-delete.png');

console.log('NET_ADMIN', net.slice(-14).join(' ; '));
ws.close();
