# mobile-shell 执行结果 · review

> 构建：`/home/simon/projects/agentui-wt-mobile/.tmp/dist-mobile-shell` · 改动前：`/home/simon/projects/agentui/.tmp/mobile-audit-dist` · 2026-12-10T10:13:02.608Z
> 合计 **PASS 54 / FAIL 3**

| 用例 | 验证点 | 结果 | 说明 |
|---|---|---|---|
| TC-MS-01-01 | 1024px：一级菜单全部完整可见 | PASS | 7/7 可见：首页、任务、开发、知识、系统、资源、门户 |
| TC-MS-01-02 | 1280px：一级菜单全部可见且显示字标 | PASS | 7/7 可见，字标可见 |
| TC-MS-01-03 | 1440px：三段布局与当前栏目高亮 | PASS | 首页高亮「首页」，知识库页高亮「知识」 |
| TC-MS-01-04 | 搜索入口是图标：点击展开并聚焦，再点收起 | PASS | 图标可见；展开后聚焦；再点收起（TC-MS-01-04-search-open.png） |
| TC-MS-01-05 | Ctrl+K 聚焦搜索框 | PASS | 输入框展开并获得焦点 |
| TC-MS-01-06 | 1024px 英文长文案：不换行、当前项可见 | PASS | 5/7 完整可见，无换行，当前项「Knowledge」可见（TC-MS-01-06-english-1024.png） |
| TC-MS-01-07 | 1024px 英文：直接进入最后一个栏目，当前项自动滚入可见范围 | PASS | 当前项「Portal」可见，导航已横向滚动 110px（TC-MS-01-07-english-last-item.png） |
| TC-MS-02-01 | 390px：顶栏只有菜单按钮、logo、头像 | PASS | 菜单按钮可见，无内联导航与搜索入口，顶栏不溢出（宽 390px） |
| TC-MS-02-02 | 打开菜单抽屉：7 个一级菜单带文字、当前项高亮 | FAIL | 抽屉宽 300px；一级菜单 0/7 带文字（首页首页、任务任务、开发开发、知识知识、系统系统、资源资源、门户门户、语言简体中文、Default、服务状态、EEE2E Shell、Close）；当前项「首页」（TC-MS-02-02-drawer.png） |
| TC-MS-02-03 | 抽屉含语言、外观、服务状态、用户设置入口 | PASS | 齐全：INTELLECT AI中台 首页 任务 开发 知识 系统 资源 门户 语言 简体中文 外观 Default 服务状态 E E2E Shell Close |
| TC-MS-02-04 | 点「知识」：跳转并关闭抽屉 | PASS | 跳到 /knowledge/dataset，抽屉已关闭 |
| TC-MS-02-05 | 抽屉打开时路由变化：自动关闭 | PASS | 路由变为 /，抽屉自动关闭 |
| TC-MS-02-06 | 点遮罩关闭；Esc 关闭后焦点回到菜单按钮 | PASS | 遮罩与 Esc 均关闭，焦点回到菜单按钮 |
| TC-MS-02-07 | 360px：顶栏不溢出，菜单按钮在屏内 | PASS | 顶栏 360px 不溢出 |
| TC-MS-02-08 | 顶栏按钮点击区不小于 44×44 | PASS | 菜单按钮 44×44，头像 44×44 |
| TC-MS-02-09 | 767/1023px 用抽屉，1024px 起内联 | PASS | 断点两侧形态正确 |
| TC-MS-02-10 | 窄屏调宽：抽屉关闭、内联导航恢复 | PASS | 抽屉关闭，7/7 项内联可见 |
| TC-MS-02-11 | 调回窄屏：抽屉不会自己弹出 | PASS | 没有残留的抽屉，顶栏恢复为菜单按钮 |
| TC-MS-03-01 | 首页：页签条带文字，无图标栏，内容区占满 | PASS | 2 个页签：知识库知识库、聊天聊天；内容区 390px（TC-MS-03-01-home-tabs.png） |
| TC-MS-03-02 | 任务：3 个页签，点击后高亮更新 | PASS | 3 个页签；点「聊天」后跳到 /tasks/chat，高亮「聊天」（TC-MS-03-02-tasks-chat-tab.png） |
| TC-MS-03-03 | 知识：5 个页签带文字，内容区占满 | PASS | 5 个页签：知识库知识库、知识图谱知识图谱、记忆记忆、文件管理文件管理、搜索搜索；内容区 390px（TC-MS-03-03-knowledge-tabs.png） |
| TC-MS-03-04 | 规则边界：系统只有 3 项但带分组，按规则用抽屉而不是页签条 | PASS | 无页签条；抽屉 4 项：模型专区模型专区、集群专区集群专区、应用专区应用专区、Close |
| TC-MS-03-05 | 767px 仍是页签条，768px 恢复左侧栏 | PASS | 断点两侧形态正确 |
| TC-MS-03-06 | 直接进入最后一个页签：当前页签自动滚入可见范围 | FAIL | 当前页签「搜索」被裁；页签条溢出 598/390px；滚动 0px（TC-MS-03-06-last-tab-revealed.png） |
| TC-MS-04-01 | 开发：标题栏菜单按钮，抽屉列出专区 | PASS | 抽屉 6 项：智能体智能体、深度学习深度学习、知识图谱知识图谱、数据数据、开发管理开发管理、Close（TC-MS-04-01-dev-drawer.png） |
| TC-MS-04-02 | 门户：抽屉列出全部菜单，点击后跳转并关闭 | PASS | 17 项，点「人员管理」跳到 /uid/persons 并关闭（TC-MS-04-02-portal-drawer.png） |
| TC-MS-04-03 | 资源：抽屉列出资源类型 | PASS | 10 项：模型模型、数据数据、智能体智能体、技能技能、工具工具、MCPMCP、解决方案解决方案、APPAPP、我的资源我的资源、Close |
| TC-MS-04-04 | 用户设置：抽屉列出设置入口、帮助与退出登录 | PASS | 11 项，含帮助与退出登录（TC-MS-04-04-setting-drawer.png） |
| TC-MS-04-05 | Esc 关闭二级抽屉 | PASS | 抽屉打开后按 Esc 关闭 |
| TC-MS-04-06 | 768px：恢复左侧栏 | PASS | 侧栏 303px |
| TC-MS-05-01 | 390px：聊天卡片占满宽度，会话列表默认不显示 | PASS | 卡片 380px，会话列表未显示（TC-MS-05-01-chat-mobile.png） |
| TC-MS-05-02 | 点「会话」按钮：左侧滑出会话抽屉并列出当前会话 | PASS | 抽屉宽 320px，1 个会话，无多余提示（TC-MS-05-02-sessions-drawer.png） |
| TC-MS-05-03 | 点当前会话 / 新建会话：抽屉关闭 | PASS | 点当前会话后抽屉关闭（/chat/e2e-shell-s-1?conversationId=e2e-shell-s-1&isNew=true）；新建后切到新会话并关闭 |
| TC-MS-05-04 | 点遮罩 / Esc 关闭会话抽屉 | PASS | 遮罩与 Esc 均关闭 |
| TC-MS-05-05 | 聊天设置：全屏覆盖，点取消关闭 | PASS | 面板宽 390px，取消后关闭（TC-MS-05-05-settings-overlay.png） |
| TC-MS-05-06 | 工作区全屏覆盖，点关闭回到聊天 | PASS | 工作区 390px 覆盖显示，关闭后回到聊天（TC-MS-05-06-workspace-overlay.png） |
| TC-MS-05-07 | 768px：会话列表内联常驻，无「会话」按钮 | PASS | 会话栏 296px（static） |
| TC-MS-05-08 | 1280px：设置与工作区仍是右侧栏，且只能打开一个 | PASS | 工作区 440px；打开设置后工作区关闭、设置 440px；取消后关闭 |
| TC-MS-05-09 | 会话不存在：聊天区显示错误提示，会话抽屉仍可用 | PASS | 显示「会话不存在或已被删除 会话不存在或已被删除 该会…」，会话抽屉可打开（TC-MS-05-09-session-missing.png） |
| TC-MS-06-01 | 390px：名称加页签条，5 个页签带文字，内容区从页签条下方贴左开始 | PASS | 5 个页签：文件列表文件列表、检索测试检索测试、日志日志、配置配置、历史版本历史版本；内容区 x=0、宽 880px（超出视口 390px：页面内固定宽度，属阶段二）（TC-MS-06-01-dataset-tabs.png） |
| TC-MS-06-02 | 点「检索测试」页签：跳转并高亮 | PASS | 跳到 /dataset/retrieval/e2e-shell-kb-1，高亮「检索测试」（TC-MS-06-02-testing-tab.png） |
| TC-MS-06-03 | 768px：左侧栏 256px 带文字 | PASS | 侧栏 256px（5 项带文字） |
| TC-MS-07-home | 1440px 桌面回归：home（/） | PASS | 顶栏以下变化 0%（全图 1.123%）；顶栏几何一致；导航624×48 不变、偏离居中 0px；侧栏几何一致（5 个元素） |
| TC-MS-07-tasks | 1440px 桌面回归：tasks（/tasks） | PASS | 顶栏以下变化 0%（全图 1.109%）；顶栏几何一致；导航624×48 不变、偏离居中 0px；侧栏几何一致（6 个元素，其中 3 个由按钮改为链接，位置尺寸不变） |
| TC-MS-07-knowledge | 1440px 桌面回归：knowledge（/knowledge/dataset） | PASS | 顶栏以下变化 0%（全图 1.108%）；顶栏几何一致；导航624×48 不变、偏离居中 0px；侧栏几何一致（8 个元素，其中 5 个由按钮改为链接，位置尺寸不变） |
| TC-MS-07-dev | 1440px 桌面回归：dev（/dev） | PASS | 顶栏以下变化 0.001%（全图 1.111%）；顶栏几何一致；导航624×48 不变、偏离居中 0px；侧栏几何一致（8 个元素，其中 5 个由按钮改为链接，位置尺寸不变）；差异集中在 (80,160)×1 (120,280)×1 (80,320)×1 (120,400)×1 |
| TC-MS-07-portal | 1440px 桌面回归：portal（/uid/dashboard） | PASS | 顶栏以下变化 0.001%（全图 1.104%）；顶栏几何一致；导航624×48 不变、偏离居中 0px；侧栏几何一致（19 个元素，其中 16 个由按钮改为链接，位置尺寸不变）；差异集中在 (80,120)×1 (120,320)×1 (120,360)×1 (120,400)×1 |
| TC-MS-07-user-setting | 1440px 桌面回归：user-setting（/user-setting/profile） | PASS | 顶栏以下变化 0%（全图 0.86%）；顶栏几何一致；导航624×48 不变、偏离居中 0px；侧栏几何一致（15 个元素） |
| TC-MS-07-chat | 1440px 桌面回归：chat（/chat/e2e-shell-s-1） | PASS | 顶栏以下变化 0%（全图 1.108%）；顶栏几何一致；导航624×48 不变、偏离居中 0px；侧栏几何一致（8 个元素） |
| TC-MS-07-dataset | 1440px 桌面回归：dataset（/dataset/files/e2e-shell-kb-1） | PASS | 顶栏以下变化 0%（全图 1.108%）；顶栏几何一致；导航624×48 不变、偏离居中 0px；侧栏几何一致（7 个元素） |
| TC-MS-08-01 | 构建产物 index.html 含 viewport-fit=cover | PASS | viewport 含 viewport-fit=cover |
| TC-MS-08-02 | 产物反查：含菜单抽屉与页签条的新串 | PASS | 主包含 app-menu-button、-mobile-tabs |
| TC-MS-08-03 | 锁定目录 src/components/ui 无改动 | PASS | 无改动 |
| TC-MS-08-04 | jest：壳层相关套件 | FAIL | gs/chat-setting-schema.test.ts PASS src/layouts/root-layout.test.tsx A worker process has failed to exit gracefully and has been force exited. This is likely caused by tests leaking due to improper teardown. Try running with --detectOpenHandles to find leaks. Active timers can also cause this, ensure that .unref() was called on them.  Test Suites: 21 passed, 21 total Tests:       185 passed, 185 total Snapshots:   0 total Time:        4.45 s, estimated 9 s Force exiting Jest: Have you considered using `--detectOpenHandles` to detect async operations that kept running after all tests finished?  |
| TC-MS-09-01 | Tab 到菜单按钮后回车打开抽屉 | PASS | 回车后抽屉打开 |
| TC-MS-09-02 | Esc 关闭后焦点回到菜单按钮 | PASS | 抽屉关闭，焦点回到菜单按钮 |
| TC-MS-09-03 | 二级菜单按钮：回车打开、Esc 关闭并回焦 | PASS | 打开、关闭、回焦均正常 |
