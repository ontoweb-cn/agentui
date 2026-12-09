#!/usr/bin/env node
/**
 * check-locale-en — 英文语言包纯净性守卫(spec 015 §7,合并事故跟进)。
 *
 * 背景:830f5d8 曾把 src/locales/en.ts 整包误替换为中文值(英文用户全量看到
 * 中文 UI),且不报任何构建错误。本守卫固化不变量:
 *   en.ts(英文包)的键值不得包含中文字符(zh.ts 才是中文包)。
 *
 * 用法:node scripts/check-locale-en.mjs
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.resolve(__dirname, '..', 'src', 'locales', 'en.ts');
const cjk = /[\u4e00-\u9fff]/;

const lines = readFileSync(FILE, 'utf8').split('\n');
const offenders = [];
for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  if (!cjk.test(line)) continue;
  const s = line.trim();
  if (s.startsWith('//')) continue; // 注释允许
  // 值行:单行键值 或 纯字符串行(折行值)
  const isValueLine =
    /^\s*(?:'[^']*'|[A-Za-z_$][A-Za-z0-9_$-]*)\s*:\s*['"`]/.test(line) ||
    /^\s*['"`]/.test(line);
  if (isValueLine) {
    offenders.push(`en.ts:${i + 1}: ${s.slice(0, 70)}`);
  }
}

if (offenders.length > 0) {
  console.error(
    `[locale-en] ❌ 英文语言包中出现 ${offenders.length} 个中文值(应为英文,中文值属于 zh.ts):\n  ${offenders.join('\n  ')}`,
  );
  process.exit(1);
}
console.log('[locale-en] ✅ en.ts 零中文值');
