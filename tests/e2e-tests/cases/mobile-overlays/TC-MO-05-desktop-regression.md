# TC-MO-05 · 桌面/平板回归（像素）

> 模块：`mobile-overlays` · 2026-12-11 · 手册 §4「悬停设备行为不变」
> 执行：`--dist <改动后> --baseline-dist .tmp/dist-86d6069 --only TC-MO-05`（需两份产物）
> 判定：整图 ≤0.02%（Lab 色差 ≥2.3 记变化）；同一份桩数据；截图前禁用动画

| 页面 | 路由 | 1440×900 | 1024×900 | 768×1000 |
|---|---|---|---|---|
| 知识库列表 | `/knowledge/dataset` | TC-MO-05-datasets-1440 | …-1024 | …-768 |
| 聊天会话 | `/chat/e2e-shell-s-1` | … | … | … |
| 安装向导 | `/wizard` | … | … | … |
| 搜索 | `/search` | … | … | … |
| 管理后台 | `/admin` | … | … | … |
| 记忆 | `/knowledge/memory` | … | … | … |
| 模板页 | `/dev/agents/templates` | … | … | … |

证据：`results.md`（差异占比）；截图前后各一张。
