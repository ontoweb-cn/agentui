#!/usr/bin/env node
/**
 * 1b-residual 管理端 E2E（CDP 驱动，真实 UI，不调接口造数）
 *
 * 覆盖：
 *  - G1 服务列表 + 服务详情富 message（MySQL 分支）
 *  - G2 运行时配置页（系统变量 / 运行环境 / 服务配置脱敏）
 *  - G3 系统变量编辑弹窗（A6）：错误文案原样回显 + 成功后刷新可见 + 还原
 *  - G4 用户列表服务端分页（每页条数切换、翻页、搜索）
 *
 * 用法：
 *   CDP_URL=http://127.0.0.1:9333 APP_URL=http://localhost:9392 \
 *   ADMIN_EMAIL=<管理员邮箱> ADMIN_PASSWORD=<口令> \
 *   E2E_OUT=<截图目录> node scripts/e2e-admin-g5.mjs
 *
 * 前置：headless Chrome 已开 --remote-debugging-port=9333，Vite/BFF/Go 已启动。
 * 数据约定：本脚本不创建任何业务数据；A6 只对既有 `mail.timeout` 做
 * 「改成非法值 → 改成 11 → 还原 10」的往返，末尾一定还原。
 * 凭据约定：管理员账号只从环境变量读取，脚本不内置默认口令。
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
const EDIT_TARGET = { name: 'mail.timeout', original: '10', changed: '11', invalid: 'abc' };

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
    if (url.includes('/api/v1/admin/')) {
      net.push(`${msg.params.response.status} ${url.replace(APP_URL, '')}`);
    }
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
  if (r.exceptionDetails) {
    throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  }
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

const fill = (selector, value) =>
  ev(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return 'missing';
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return el.value;
  })()`);

const rowCount = (tableIndex) =>
  ev(`document.querySelectorAll('table')[${tableIndex}]?.querySelectorAll('tbody tr').length ?? -1`);

const usersTableState = () =>
  ev(`(() => {
    const rows = [...document.querySelectorAll('tbody tr')].map((r) => (r.innerText || '').split('\\n')[0]);
    return rows.length + ':' + rows.slice(0, 3).join(',');
  })()`);

const clickButtonByText = (text) =>
  ev(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => new RegExp(${JSON.stringify(text)}, 'i').test(x.textContent || ''));
    if (!b) return 'missing';
    b.click();
    return 'clicked';
  })()`);

await send('Page.enable');
await send('Runtime.enable');
await send('Network.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1200, deviceScaleFactor: 1, mobile: false });

// ---- 登录 ---------------------------------------------------------------
await goto('/admin', 3000);
await ev('localStorage.clear(); sessionStorage.clear(); "cleared"');
await goto('/admin', 5000);
await fill('input[name="email"]', ADMIN_EMAIL);
await fill('input[name="password"]', ADMIN_PASSWORD);
await sleep(400);
await clickButtonByText('登录|Sign in|Login');
await sleep(8000);
console.log('LOGIN_PATH', await ev('location.pathname'));

// ---- G1 服务列表 + MySQL 详情 -------------------------------------------
await goto('/admin/services', 8000);
console.log('G1_SERVICE_ROWS', await rowCount(0));
await shot('TC-RES-G1-01-service-list.png');
const mysqlOpened = await ev(`(() => {
  const row = [...document.querySelectorAll('tr')].find((r) => /mysql/i.test(r.innerText || ''));
  if (!row) return 'no-mysql-row';
  const btn = row.querySelector('button');
  if (!btn) return 'no-button';
  btn.click();
  return 'clicked';
})()`);
console.log('G1_DETAIL_CLICK', mysqlOpened);
await sleep(2500);
console.log(
  'G1_DETAIL_TEXT',
  (await ev(`(document.querySelector('[role="dialog"]')?.innerText || '').replace(/\\n/g, ' | ').slice(0, 400)`)),
);
await shot('TC-RES-G1-02-service-detail-mysql.png');
await ev(`(() => {
  const d = document.querySelector('[role="dialog"]');
  if (!d) return 'no-dialog';
  const close = [...d.querySelectorAll('button')].find((b) => /关闭|Close|取消|Cancel/i.test(b.textContent || ''));
  close && close.click();
  return 'closed';
})()`);
await sleep(800);

// ---- G2 运行时配置页 ----------------------------------------------------
await goto('/admin/runtime-config', 8000);
console.log('G2_NAV_ENTRY', await ev(`[...document.querySelectorAll('a')].some((a) => /运行时配置/.test(a.textContent || ''))`));
console.log('G2_VARIABLE_ROWS', await rowCount(0));
console.log('G2_ENV_ROWS', await rowCount(1));
console.log('G2_CONFIG_ROWS', await rowCount(2));
console.log(
  'G2_CONFIG_SECRET_REDACTED',
  await ev(`(() => {
    const text = document.querySelectorAll('table')[2]?.innerText || '';
    return /ontoweb_intellect_rag|es-secret/.test(text) ? 'LEAK' : 'redacted';
  })()`),
);
await shot('TC-RES-G2-01-runtime-config.png');

// ---- G3 系统变量编辑（A6）-----------------------------------------------
const openEditor = () =>
  ev(`(() => {
    const btn = document.querySelector('button[aria-label="编辑 ${EDIT_TARGET.name}"]');
    if (!btn) return 'no-edit-button';
    btn.click();
    return 'opened';
  })()`);

const dialogValue = () =>
  ev(`(() => {
    const d = document.querySelector('[role="dialog"]');
    if (!d) return 'no-dialog';
    return [...d.querySelectorAll('input')].map((i) => i.value).join('|');
  })()`);

const dialogError = () =>
  ev(`(() => {
    const d = document.querySelector('[role="dialog"]');
    if (!d) return '';
    const p = [...d.querySelectorAll('p')].find((x) => /Invalid|失败/.test(x.textContent || ''));
    return p ? p.textContent : '';
  })()`);

console.log('G3_OPEN', await openEditor());
await sleep(1000);
console.log('G3_DIALOG_INPUTS', await dialogValue());

// 3a 错误路径：integer 列填 abc → 后端文案原样回显
await ev(`(() => {
  const d = document.querySelector('[role="dialog"]');
  const inputs = [...d.querySelectorAll('input')];
  const target = inputs[inputs.length - 1];
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(target, ${JSON.stringify(EDIT_TARGET.invalid)});
  target.dispatchEvent(new Event('input', { bubbles: true }));
  return target.value;
})()`);
await sleep(300);
await clickButtonByText('保存|Save');
await sleep(2500);
console.log('G3_ERROR_TEXT', await dialogError());
await shot('TC-RES-G3-01-variable-edit-invalid.png');

// 3b 成功路径：填 11 → 保存 → 刷新后表格显示 11
await ev(`(() => {
  const d = document.querySelector('[role="dialog"]');
  const inputs = [...d.querySelectorAll('input')];
  const target = inputs[inputs.length - 1];
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(target, ${JSON.stringify(EDIT_TARGET.changed)});
  target.dispatchEvent(new Event('input', { bubbles: true }));
  return target.value;
})()`);
await sleep(300);
await clickButtonByText('保存|Save');
await sleep(2500);
console.log('G3_DIALOG_OPEN_AFTER_SAVE', await ev(`document.querySelector('[role="dialog"]') ? 'open' : 'closed'`));
await clickButtonByText('刷新|Refresh');
await sleep(2500);
console.log(
  'G3_TABLE_VALUE_AFTER_REFRESH',
  await ev(`(() => {
    const row = [...document.querySelectorAll('tbody tr')].find((r) => /${EDIT_TARGET.name}/.test(r.innerText || ''));
    return row ? row.innerText.replace(/\\n/g, ' | ') : 'missing-row';
  })()`),
);
await shot('TC-RES-G3-02-variable-edit-saved.png');

// 3c 还原为原值，避免污染共享配置
console.log('G3_REOPEN_FOR_RESTORE', await openEditor());
await sleep(1000);
await ev(`(() => {
  const d = document.querySelector('[role="dialog"]');
  const inputs = [...d.querySelectorAll('input')];
  const target = inputs[inputs.length - 1];
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(target, ${JSON.stringify(EDIT_TARGET.original)});
  target.dispatchEvent(new Event('input', { bubbles: true }));
  return target.value;
})()`);
await sleep(300);
await clickButtonByText('保存|Save');
await sleep(2500);
await clickButtonByText('刷新|Refresh');
await sleep(2500);
console.log(
  'G3_TABLE_VALUE_RESTORED',
  await ev(`(() => {
    const row = [...document.querySelectorAll('tbody tr')].find((r) => /${EDIT_TARGET.name}/.test(r.innerText || ''));
    return row ? row.innerText.replace(/\\n/g, ' | ') : 'missing-row';
  })()`),
);

// ---- G4 用户列表分页 ----------------------------------------------------
await goto('/admin/users', 6000);
console.log('G4_PAGE1', await usersTableState());
await shot('TC-RES-G4-01-users-page1.png');
const switchPageSize = await ev(`(() => {
  const trigger = [...document.querySelectorAll('button, [role="combobox"]')].find((e) => /条\\/页|\\/ page/.test(e.textContent || ''));
  if (!trigger) return 'no-size-trigger';
  trigger.click();
  return 'opened';
})()`);
await sleep(800);
const picked = await ev(`(() => {
  const opt = [...document.querySelectorAll('[role="option"], [data-radix-collection-item]')].find((e) => /^5/.test((e.textContent || '').trim()));
  if (!opt) return 'no-option';
  opt.click();
  return 'picked';
})()`);
await sleep(2500);
console.log('G4_PAGE_SIZE', switchPageSize, picked, await usersTableState());
const nextPage = await ev(`(() => {
  const b = document.querySelector('button[aria-label="Go to next page"]');
  if (!b) return 'no-next';
  if (b.disabled) return 'disabled';
  b.click();
  return 'clicked';
})()`);
await sleep(2000);
console.log('G4_PAGE2', nextPage, await usersTableState());
await shot('TC-RES-G4-02-users-page2.png');
await fill('input[placeholder]', 'admin');
await sleep(2500);
console.log('G4_SEARCH', await usersTableState());
await shot('TC-RES-G4-03-users-search.png');

console.log('NET_ADMIN', net.slice(-10).join(' ; '));
ws.close();
