// 测试默认关闭 imt_ 画布/agents 开关，避免 authMiddleware fail-closed
// 把既有「Authorization: Bearer test」用例打成 401。
// 需要验证默认开启行为的用例须自行 delete / 设为 'true'，并在 finally 里恢复 'false'。
process.env.BFF_ENABLE_IMT_CANVAS_AGENTS = 'false';

// 2026-12-03：把 BFF 运行时数据目录重定向到系统临时目录。
// 此前 wizard 的 setup 用例会真的写 bff/data/sso-config.json（enabled=true），
// 同一进程里随后运行的 auth 用例读它就会拿到「SSO 已启用」，把
// 「sso 未启用 → 渠道空」的断言打成失败，并且污染工作区。
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.BFF_DATA_DIR ??= mkdtempSync(join(tmpdir(), 'bff-test-data-'));
