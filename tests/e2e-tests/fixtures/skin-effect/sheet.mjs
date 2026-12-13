#!/usr/bin/env node
/**
 * 改动前后对照图:把两轮回归的首页截图拼成「皮肤 × 改动前/改动后」的对照表。
 *
 * 用法(仓库根目录执行;先启动带远程调试端口的无头 Chrome):
 *   node tests/e2e-tests/fixtures/skin-effect/sheet.mjs \
 *     --before .tmp/skin-effect-shots/baseline --after .tmp/skin-effect-shots/final \
 *     --out tests/e2e-tests/results/skin-effect/final
 *
 * 输出 before-after-light.png / before-after-dark.png。做法是生成一个静态页面,
 * 交给无头浏览器渲染后整页截图(零依赖)。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Cdp,
  screenshot,
  setViewport,
  sleep,
  startStubServer,
} from './lib.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../..');
const BEFORE = path.resolve(ROOT, option('--before', ''));
const AFTER = path.resolve(ROOT, option('--after', ''));
const OUT = path.resolve(ROOT, option('--out', '.tmp/sheet-out'));
const CDP_HTTP =
  option('--cdp', process.env.CDP_HTTP) || 'http://127.0.0.1:9333';
const PAGE = option('--page', 'home');

const SKINS = [
  ['default', 'Default'],
  ['ocean', 'Ocean'],
  ['graphite', 'Graphite'],
  ['tgc', 'TGC'],
];
const MODES = [
  ['light', '浅色'],
  ['dark', '深色'],
];
const COLS = [
  ['before', BEFORE, '改动前'],
  ['after', AFTER, '改动后'],
];

const SHEET_DIR = path.join(ROOT, '.tmp/skin-effect-sheet');
fs.rmSync(SHEET_DIR, { recursive: true, force: true });
fs.mkdirSync(SHEET_DIR, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const esc = (text) =>
  String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;');

const cell = (skin, mode, label, file, tag) =>
  fs.existsSync(file)
    ? `<figure><img src="./${tag}-${skin}-${mode}.png" alt="${esc(label)}"><figcaption>${esc(label)}</figcaption></figure>`
    : `<figure class="missing">缺截图<br>${esc(path.relative(ROOT, file))}</figure>`;

const pages = MODES.map(([mode, modeLabel]) => {
  const rows = SKINS.map(([skin, name]) => {
    const figures = COLS.map(([tag, dir, title]) => {
      const file = path.join(dir, `TC-SE-02-${PAGE}-${mode}-${skin}.png`);
      if (fs.existsSync(file)) {
        fs.copyFileSync(
          file,
          path.join(SHEET_DIR, `${tag}-${skin}-${mode}.png`),
        );
      }
      return cell(skin, mode, `${name} · ${title}`, file, tag);
    }).join('');
    return `<section><h2>${esc(name)}</h2><div class="pair">${figures}</div></section>`;
  }).join('');
  return `<h1>首页 · ${modeLabel}：四套皮肤，改动前 / 改动后</h1>${rows}`;
}).join('<hr>');

fs.writeFileSync(
  path.join(SHEET_DIR, 'index.html'),
  `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
    body { margin: 0; padding: 24px; background: #e9e9ec; color: #161618;
           font: 14px/1.5 "Microsoft YaHei", "PingFang SC", sans-serif; }
    h1 { font-size: 20px; margin: 0 0 12px; }
    h2 { font-size: 15px; margin: 0 0 6px; }
    section { margin: 0 0 16px; }
    .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    figure { margin: 0; }
    figcaption { font-size: 13px; color: #444; padding: 2px 0 6px; }
    img { display: block; width: 100%; border: 1px solid #b9b9c0; }
    .missing { display: grid; place-items: center; height: 300px; border: 1px dashed #999; color: #666; }
    hr { border: 0; border-top: 2px solid #b9b9c0; margin: 24px 0; }
  </style></head><body>${pages}</body></html>`,
);

const server = await startStubServer({ dist: SHEET_DIR });
const cdp = await Cdp.connect(CDP_HTTP);
try {
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await setViewport(cdp, 1440, 900);
  await cdp.send('Page.navigate', { url: server.origin });
  await cdp.waitFor(
    `document.readyState === 'complete' && [...document.images].every((img) => img.complete)`,
    {
      timeout: 20000,
    },
  );
  await sleep(300);
  // 按分隔线把两块分别截出来
  const bounds = await cdp
    .eval(
      `JSON.stringify([...document.querySelectorAll('h1')].map((h, index, all) => {
      const next = all[index + 1];
      const top = h.getBoundingClientRect().top + scrollY - 24;
      const bottom = (next ? next.getBoundingClientRect().top + scrollY - 24 : document.documentElement.scrollHeight);
      return { top: Math.round(top), height: Math.round(bottom - top) };
    }))`,
      { awaitPromise: false },
    )
    .then(JSON.parse);
  for (const [index, [mode]] of MODES.entries()) {
    const bound = bounds[index];
    await setViewport(cdp, 1440, bound.height);
    await cdp.eval(`window.scrollTo(0, ${bound.top})`, { awaitPromise: false });
    await sleep(200);
    const file = path.join(OUT, `before-after-${mode}.png`);
    await screenshot(cdp, file);
    console.log(`${path.relative(ROOT, file)}  ${bound.height}px`);
  }
} finally {
  await cdp.close();
  await server.close();
}
