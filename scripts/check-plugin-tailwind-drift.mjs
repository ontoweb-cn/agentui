#!/usr/bin/env node
/**
 * 插件 Tailwind 主题令牌漂移哨兵(中期评审 #14 的触发器,2026-10-14)。
 *
 * 自包含插件形态下,主题令牌靠拷贝同步(插件 tailwind config 是宿主的副本)
 * ——漂移会使插件在暗色/语义色上与宿主不一致。本脚本对比两侧「映射到 CSS
 * 变量的令牌面所引用的变量名集合」,diff 非空即退出码 1。
 *
 * v4 迁移说明(feat/react19-tailwind4):宿主主题已迁入 tailwind.css 的
 * `@theme inline`(tailwind.config.js 已删除)。对比口径从「令牌键集合」
 * 改为「令牌引用的 --变量名集合」——同一份拷贝在 v3(config 形态)与
 * v4(@theme 形态)下引用的变量名天然一致,两侧格式可不对称。
 *
 * 采集口径(两侧一致):
 *   宿主:tailwind.css @theme inline 块内 `--color-*: var(--xxx)` 形态
 *   插件:v3 config 中 `'x': 'var(--xxx)'` / `x: 'var(--xxx)'` 形态
 *   (未用 var() 引用的字面值令牌不参与对比,与旧口径一致)
 *
 * 用法:
 *   node scripts/check-plugin-tailwind-drift.mjs [--plugin <config路径>] [--host <css路径>]
 * 默认 host=./tailwind.css,plugin 依次探测
 * ../cognitive-wargame/web/agentui、../cognitive-wargame/web/qwenpaw。
 * 建议接入插件仓库 CI 与宿主 CI。
 */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** 提取 v3 JS config 中主题令牌引用的 CSS 变量名集合(全文件 var() 引用;
 * v3 config 的 var() 只出现在 theme 值里,与旧的「键: var()」口径相比,
 * 补齐了 rgb(var())/hsl(var()) 嵌套形态的盲区)。 */
function extractV3ConfigVarNames(configPath) {
  const source = readFileSync(configPath, 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
  const names = new Set();
  const re = /var\(\s*--([a-zA-Z0-9-]+)/g;
  let m;
  while ((m = re.exec(source))) {
    names.add(m[1]);
  }
  return names;
}

/**
 * 运行时变量(非主题令牌):tailwind-scrollbar 的 @utility 移植版引用的
 * scrollbar-* 变量由插件运行时消费方(或浏览器)提供,不属于两侧拷贝
 * 同步的令牌契约,排除以免永久性假漂移。
 */
const EXCLUDED_VARS = new Set([
  'scrollbar-track',
  'scrollbar-thumb',
  'scrollbar-width',
  'scrollbar-height',
]);

/**
 * 提取 tailwind.css 令牌生成块(@theme inline、@keyframes、@utility)中
 * `var(--xxx)` 引用的变量名集合。:root/.dark 的变量定义块不属于令牌映射,
 * 不采集。@utility/@keyframes 与 v3 config 的 borderRadius/fontSize/
 * boxShadow/letterSpacing/transitionDuration/backdropBlur/keyframes 段
 * 同源,保证与插件侧 v3 正则的采集口径一致。
 */
function extractV4ThemeVarNames(cssPath) {
  const source = readFileSync(cssPath, 'utf-8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
  if (!/@theme\s+inline\s*\{/.test(source)) {
    return null; // 无 @theme:宿主还是 v3 形态
  }
  const names = new Set();

  /** 从 from 起找 `selector {` 的平衡块体 */
  const blockBody = (from, selectorRe) => {
    const start = source.slice(from).search(selectorRe);
    if (start < 0) return -1;
    const open = source.indexOf('{', from + start);
    let depth = 0;
    for (let i = open; i < source.length; i++) {
      if (source[i] === '{') depth++;
      if (source[i] === '}') {
        depth--;
        if (depth === 0) return [open + 1, i];
      }
    }
    return -1;
  };

  // @theme inline 块
  const [t0, t1] = blockBody(0, /@theme\s+inline\s*\{/);
  if (t0 < 0) return null;
  const scopes = [[t0, t1]];
  // 全部 @keyframes 与 @utility 块
  let cursor = 0;
  for (;;) {
    const next = source.slice(cursor).search(/@(keyframes|utility)\s/);
    if (next < 0) break;
    const [b0, b1] = blockBody(cursor + next, /@(keyframes|utility)\s/);
    if (b0 < 0) break;
    scopes.push([b0, b1]);
    cursor = b1;
  }

  const re = /var\(\s*--([a-zA-Z0-9-]+)/g;
  for (const [a, b] of scopes) {
    const block = source.slice(a, b);
    let m;
    while ((m = re.exec(block))) {
      if (!EXCLUDED_VARS.has(m[1])) {
        names.add(m[1]);
      }
    }
  }
  return names;
}

const hostPath = path.resolve(argValue('--host') ?? 'tailwind.css');
const pluginCandidates = [
  argValue('--plugin'),
  '../cognitive-wargame/web/agentui/tailwind.config.cjs',
  '../cognitive-wargame/web/agentui/tailwind.config.js',
  '../cognitive-wargame/web/qwenpaw/tailwind.config.cjs',
  '../cognitive-wargame/web/qwenpaw/tailwind.config.js',
].filter(Boolean);
const pluginPath = pluginCandidates.map((p) => path.resolve(p)).find((p) => existsSync(p));

if (!existsSync(hostPath)) {
  console.error(`[tailwind-drift] 宿主配置不存在: ${hostPath}`);
  process.exit(2);
}
if (!pluginPath) {
  console.error(
    '[tailwind-drift] 未找到插件 tailwind 配置(可用 --plugin 指定);跳过对比(退出 0)',
  );
  process.exit(0);
}

const hostTokens = extractV4ThemeVarNames(hostPath);
if (hostTokens === null) {
  console.error(`[tailwind-drift] 宿主 ${hostPath} 未找到 @theme inline 块`);
  process.exit(2);
}
const pluginTokens = extractV3ConfigVarNames(pluginPath);
const missingInPlugin = [...hostTokens].filter((k) => !pluginTokens.has(k)).sort();
const extraInPlugin = [...pluginTokens].filter((k) => !hostTokens.has(k)).sort();

console.log(
  `[tailwind-drift] host=${hostPath} (${hostTokens.size} 个变量引用) | plugin=${pluginPath} (${pluginTokens.size} 个变量引用)`,
);
if (missingInPlugin.length === 0 && extraInPlugin.length === 0) {
  console.log('[tailwind-drift] ✅ 令牌零漂移');
  process.exit(0);
}
if (missingInPlugin.length > 0) {
  console.error(`[tailwind-drift] ❌ 插件缺失宿主变量引用 ${missingInPlugin.length} 个:\n  --${missingInPlugin.join('\n  --')}`);
}
if (extraInPlugin.length > 0) {
  console.error(`[tailwind-drift] ⚠️ 插件多出变量引用 ${extraInPlugin.length} 个(需评估是否回灌宿主):\n  --${extraInPlugin.join('\n  --')}`);
}
process.exit(1);
