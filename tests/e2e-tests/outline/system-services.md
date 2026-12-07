# system-services 测试大纲（九步交付 · 步骤 4）

- 模块：系统服务配置与认证
- 目标环境：本机 BFF `127.0.0.1:9390` + 前端 `localhost:9391`
- 手册：[system-services-manual.md](../../../docs/system-services-manual.md)
- 调研：[system-services-research.md](./system-services-research.md)
- 截图目录：`tests/e2e-tests/results/system-services/2026-12-07/`
- 隔离：仅操作本机注册表；用例结束恢复默认基线（team/kb-app/aistack 启用，rag/dsl/mem/aidevops 停用）；不使用共享数据
- 夹具：本模块无文件上传，无需 fixtures（R2 不触发）
- 浏览器：需登录态；无测试账号时 UI 组标注 R6 受限，改用只读 DOM/接口契约对照

## 用例矩阵

| 组 | 主题 | 用例 | 优先级 | 执行方式 |
|---|---|---|---|---|
| A | 权限与只读 | TC-SYS-A-01 ~ 03 | P0 | UI + BFF 单测 |
| B | 配置读写与校验 | TC-SYS-B-01 ~ 04 | P0 | UI + BFF 单测 |
| C | Audience 能力校验 | TC-SYS-C-01 ~ 03 | P0 | UI + BFF 单测 |
| D | 健康语义 | TC-SYS-D-01 ~ 03 | P1 | UI + 接口只读 |
| E | kb 组身份模型 | TC-SYS-E-01 ~ 02 | P1 | 配置 + 静态校验 |
| F | 门户门控 | TC-SYS-F-01 | P2 | R6（缺密钥） |

## 五轴覆盖

- 正常：A-01、B-01、C-01、D-01
- 边界：B-03（超时上下限）、C-03（白名单边界）
- 错误：B-02（非法地址）、C-02（非法 aud）、D-03（5xx）
- 跨模块联动：E-01、E-02（注册表 ↔ signer/kb-app 契约）、F-01（门户）
- 直达入口：`/applications/services` 直接访问

## 执行顺序

1. BFF 单测与类型检查（基线）
2. 前端 Jest
3. 浏览器 UI（A→B→C→D）
4. 静态配置核对（E）
5. 门户（F，受限）
6. 全量回归（步骤 8）
