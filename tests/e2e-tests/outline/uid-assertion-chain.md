# 测试大纲 — uid-assertion-chain（#22 伴签链闭环，2026-12-21）

- 截图目录：`results/uid-assertion-chain/`
- 前置依赖：S-OV 本地栈（BFF 9390+vite 9391+三中继，simon SSO 登录态）+ 产线部署变更
- 隔离声明：R3/R5——不制造业务数据；投影补齐行=身份配置数据（非业务数据），留产线并在报告登记
- R6 现状口径：断言只能由 BFF 用真实会话换取（无法离线铸造），验签级取证以「真实 SSO 流量」为准；MEM_ADMIN_KEY 代码项的部署生效随列车窗口（本批只交付代码+单测）

## 用例矩阵

| 编号 | 主题 | 轴 | 级别 | 优先级 |
|---|---|---|---|---|
| TC-01 | rag-go 验签键生效：带断言真实流量过数据面（datasets 页 200+rag-go 无 identity 拒绝日志） | UI（联动轴） | 浏览器 | P0 |
| TC-02 | kb-platform 面验签生效：memories 页 200（kb+mem 双层链） | UI（联动轴） | 浏览器 | P0 |
| TC-03 | JWKS 通道：kb-platform KB_UID_JWKS_URL 拉键成功（启动日志+内存 KeyRing 非空） | 诊断（边界轴） | 日志检视 | P1 |
| TC-04 | 投影补齐：0000 租户行+12 membership 行插入，重放 identity 校验通过 | 数据（错误轴） | psql+curl | P0 |
| TC-05 | mem-go 身份闸回开：MEM_IDENTITY_SOURCE=db 重启后 UI memories+重放全通 | UI+诊断（回归轴） | 浏览器 | P0 |
| TC-06 | 负路径：带断言请求对未配键服务仍 401（mem 先行期对照,已由 #21 实证,登记不重跑） | 边界轴 | R6 注记 | P2 |
| TC-07 | MEM_ADMIN_KEY 代码：kb-app client admin 路径专用键（单测+构建绿;部署随列车） | 单元（联动轴） | go test | P1 |
| TC-08 | 契约文档落位：docs/uid-assertion-chain-manual.md 四面矩阵完整 | 文档 | 检视 | P0 |
| TC-09 | 全量回归：模型页三缺陷修复面+错误文案面不受本批影响 | 回归轴 | 浏览器 | P1 |

## 执行顺序

S7 部署后按 TC-01→02→03→04→05→07→08→09；TC-06 静态登记。
