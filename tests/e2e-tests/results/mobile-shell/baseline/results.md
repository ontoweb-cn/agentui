# mobile-shell 执行结果 · baseline

> 构建：`/home/simon/projects/agentui/.tmp/mobile-audit-dist` · 2026-12-10T06:54:45.099Z
> 合计 **PASS 6 / FAIL 37**

| 用例 | 验证点 | 结果 | 说明 |
|---|---|---|---|
| TC-MS-01-01 | 1024px：一级菜单全部完整可见 | FAIL | 导航 296/624px，仅 3/7 完整可见：首页、任务、开发 |
| TC-MS-01-02 | 1280px：一级菜单全部可见且显示字标 | FAIL | 6/7 可见，字标可见 |
| TC-MS-01-03 | 1440px：三段布局与当前栏目高亮 | PASS | 首页高亮「首页」，知识库页高亮「知识」 |
| TC-MS-01-04 | 搜索入口是图标：点击展开并聚焦，再点收起 | FAIL | ERROR 找不到元素：document.querySelector("[data-testid=\"global-search-toggle\"]") |
| TC-MS-01-05 | Ctrl+K 聚焦搜索框 | PASS | 输入框展开并获得焦点 |
| TC-MS-01-06 | 1024px 英文长文案：不换行、当前项可见 | FAIL | 换行无；完整可见 2/7；当前项「Knowledge」被裁（TC-MS-01-06-english-1024.png） |
| TC-MS-02-01 | 390px：顶栏只有菜单按钮、logo、头像 | FAIL | 菜单按钮不存在；内联导航仍显示（118/624px）；顶栏不溢出 |
| TC-MS-02-02 | 打开菜单抽屉：7 个一级菜单带文字、当前项高亮 | FAIL | 没有菜单按钮，无法打开抽屉 |
| TC-MS-02-03 | 抽屉含语言、外观、服务状态、用户设置入口 | FAIL | ERROR 找不到元素：document.querySelector("[data-testid=\"app-menu-button\"]") |
| TC-MS-02-04 | 点「知识」：跳转并关闭抽屉 | FAIL | ERROR 找不到元素：[...document.querySelectorAll("[data-testid=\"app-menu-drawer\"] a, [data-testid |
| TC-MS-02-05 | 抽屉打开时路由变化：自动关闭 | FAIL | 没有菜单按钮 |
| TC-MS-02-06 | 点遮罩关闭；Esc 关闭后焦点回到菜单按钮 | FAIL | 没有菜单按钮 |
| TC-MS-02-07 | 360px：顶栏不溢出，菜单按钮在屏内 | FAIL | 顶栏不溢出；菜单按钮不在屏内 |
| TC-MS-02-08 | 顶栏按钮点击区不小于 44×44 | FAIL | 菜单按钮 —×—，头像 32×32 |
| TC-MS-02-09 | 767/1023px 用抽屉，1024px 起内联 | FAIL | 767：菜单按钮无/导航有；1023：无/有；1024：菜单按钮无/导航有 |
| TC-MS-02-10 | 窄屏调宽：抽屉关闭、内联导航恢复 | FAIL | 抽屉已关闭；内联可见 4/7 |
| TC-MS-03-01 | 首页：页签条带文字，无图标栏，内容区占满 | FAIL | 页签条不存在；侧栏64px（0 项带文字）；内容区 326px（TC-MS-03-01-home-tabs.png） |
| TC-MS-03-02 | 任务：3 个页签，点击后高亮更新 | FAIL | ERROR 找不到元素：[...document.querySelectorAll("[data-testid$=\"-mobile-tabs\"] button, [data-tes |
| TC-MS-03-03 | 知识：5 个页签带文字，内容区占满 | FAIL | 页签 0 个，带文字否；内容区 326px（TC-MS-03-03-knowledge-tabs.png） |
| TC-MS-03-04 | 系统：页签条带文字 | FAIL | 页签条不存在；侧栏 64px |
| TC-MS-03-05 | 767px 仍是页签条，768px 恢复左侧栏 | FAIL | 767：页签无；768：页签无，侧栏 303px（3/3 项带文字） |
| TC-MS-04-01 | 开发：标题栏菜单按钮，抽屉列出专区 | FAIL | 没有菜单按钮；侧栏 64px（0/5 项带文字） |
| TC-MS-04-02 | 门户：抽屉列出全部菜单，点击后跳转并关闭 | FAIL | 没有菜单按钮 |
| TC-MS-04-03 | 资源：抽屉列出资源类型 | FAIL | 没有菜单按钮 |
| TC-MS-04-04 | 用户设置：抽屉列出设置入口、帮助与退出登录 | FAIL | 没有菜单按钮 |
| TC-MS-04-05 | Esc 关闭二级抽屉 | FAIL | 没有菜单按钮 |
| TC-MS-04-06 | 768px：恢复左侧栏 | PASS | 侧栏 303px |
| TC-MS-05-01 | 390px：聊天卡片占满宽度，会话列表默认不显示 | FAIL | 卡片 84px；会话列表显示（296px）（TC-MS-05-01-chat-mobile.png） |
| TC-MS-05-02 | 点「会话」按钮：左侧滑出会话抽屉并列出会话 | FAIL | 没有「会话」按钮 |
| TC-MS-05-03 | 点某个会话：切换并关闭抽屉 | FAIL | ERROR 找不到元素：document.querySelector("[data-testid=\"chat-detail-session-item\"][data-session- |
| TC-MS-05-04 | 点遮罩 / Esc 关闭会话抽屉 | FAIL | ERROR 找不到元素：document.querySelector("[data-testid=\"chat-detail-sessions-toggle\"]") |
| TC-MS-05-05 | 聊天设置：全屏覆盖，点取消关闭 | FAIL | 设置面板宽 440px，position static；取消后关闭（TC-MS-05-05-settings-overlay.png） |
| TC-MS-05-06 | 工作区全屏覆盖；与设置互斥 | FAIL | ERROR 找不到元素：document.querySelector("[data-testid=\"chat-detail-settings-cancel\"]") |
| TC-MS-05-07 | 768px：会话列表内联常驻，无「会话」按钮 | PASS | 会话栏 296px（static） |
| TC-MS-06-01 | 390px：名称加页签条，5 个页签带文字，内容区占满 | FAIL | 页签 0 个；侧栏 256px；内容区 880px（TC-MS-06-01-dataset-tabs.png） |
| TC-MS-06-02 | 点「检索测试」页签：跳转并高亮 | FAIL | ERROR 找不到元素：[...document.querySelectorAll("[data-testid$=\"-mobile-tabs\"] button, [data-tes |
| TC-MS-06-03 | 768px：左侧栏 256px 带文字 | PASS | 侧栏 256px（5 项带文字） |
| TC-MS-08-01 | 构建产物 index.html 含 viewport-fit=cover | FAIL | viewport 缺 viewport-fit=cover |
| TC-MS-08-02 | 产物反查：含菜单抽屉与页签条的新串 | FAIL | 产物缺少：app-menu-button、-mobile-tabs |
| TC-MS-08-03 | 锁定目录 src/components/ui 无改动 | PASS | 无改动 |
| TC-MS-09-01 | Tab 到菜单按钮后回车打开抽屉 | FAIL | 按 6 次 Tab 未到达菜单按钮 |
| TC-MS-09-02 | Esc 关闭后焦点回到菜单按钮 | FAIL | 抽屉未打开（上一项失败） |
| TC-MS-09-03 | 二级菜单按钮：回车打开、Esc 关闭并回焦 | FAIL | 没有二级菜单按钮 |

TC-MS-07（桌面像素回归）需要 `--baseline-dist <改动前构建>`，本次未执行。
