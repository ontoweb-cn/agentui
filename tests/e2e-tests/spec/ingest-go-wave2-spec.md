# 摄取域 wave2(连接器 runner 活体化+对拍)——Spec(2026-12-17)

> 依据=REPORT-ingest-go-wave1 §5 wave2 待办;用户指令"继续调用九步交付技能实施wave2"=已批准。

## 1. 范围

runner 骨架(ConfigFactory 裸配置路径,免 DB)+密封 WebDAV fixture 测试+双面对拍+wave1 遗留(TC-IGW-S3-02/03)补跑。**生产翻转/rag-go 接线/te.* 排班=wave3**(显式边界)。

## 2. 执行结果(dsl main=020ae79,远端复核✅)

- runner:`internal/syncer/runner.go` DefaultRunner/SyncOnce(Validate 前置→OpenSync→NextBatch io.EOF 排空→FetchRef 懒取可选);**ConfigFactory 裸配置路径=免 DB**(dao.F/rag-go 接线=wave3)。
- 密封活体(TC-IGW2-S1-01):x/net/webdav MemFS+httptest→SyncOnce=4 文档集合+`.bin` 白名单过滤,全对。
- 测试缝:`SetConnectorAllowLoopbackForTest`(module 内可见;生产 strict 守卫默认不受影响)——上游 ssrf_test 同款机制的外露形态。
- 双面对拍(TC-IGW2-S2-01):**PARITY-OK**——webdavfixture(Go,x/net/webdav 挂种子目录,manifest 黄金源)↔python slim 快照(webdav4,rag uv 环境)↔Go SyncOnce,三者文件名集合一致(4 文档,`.bin` 两面同过滤)。
- wave1 遗留:TC-IGW-S3-02/03 补跑✅(=本 wave S1-01/S2-01)。

## 3. 缺陷/适配台账

| 编号 | 内容 | 处置 |
|---|---|---|
| D-IGW-07 | SSRF 守卫拒 loopback→runner 活体不可达 | 补模块内测试缝(见 §2),生产守卫不变 |
| D-IGW-08 | MemFS O_CREATE 不隐式 mkdir | 测试先建父目录 |
| **D-IGW-09(P1,环境)** | **rag 仓 uv 链注入 HTTP(S)_PROXY=127.0.0.1:7890——python 对拍流量经代理→回环 fixture 502/超时**(webdav4/httpx trust_env;curl/stdlib 直连 207) | 驱动脚本 NO_PROXY='*' 绕过(夹具口径);已实证 trust_env=False 直连 207 |
| D-IGW-10 | 上游 entity 无 DisplayName(SourceDocument 命名=SemanticIdentifier);懒取引用=FetchRef 字段(非 Locator) | runner/测试按上游真实契约修正 |

## 4. 受限注记(R6)

- R6-W2-01:registry 全量实例化(S1-02)仅 webdav 实证+其余按上游 builtin 注册表覆盖(需外部凭据的连接器构造即成功,Validate 才探活)——全量活体留 wave3。
- R6-W2-02:parity 口径=文件名集合与数量(字节级/存储写入 parity 留 wave3)。
- R6-W2-03:上游 builtin.go 亦注册 webdav(源名列表含 39 族),未逐一打开。

## 5. wave3 待办(登记)

runner 接 rag-go(SetDB+MigrateConnectorT6Columns bootstrap+dao.F 路径)→te.* 生产排班评审(R6-DEP-04)→parse 链同步(ingestion/component 189)→三缺口连接器适配。

## 6. 质量与安全评审(2026-12-17,对 020ae79+7104395)

**安全:无 P0/P1 可利用项**:
- 测试缝 SetConnectorAllowLoopbackForTest=module 内可见(internal/ 不可外部导入)+**仅放行 loopback**(非全守卫旁路)+restore 返回式;调用方扫描=仅 runner_test.go,生产代码零调用;生产镜像构建=显式三命令(kb-platform/rag-server/migrate),webdavfixture(internal 包 main)不入镜像。
- 密封测试零外部依赖(x/net/webdav MemFS+httptest);parity 凭据=占位 dummy;驱动无凭据落日志。
- 新增第三方依赖=0(x/net 已在);go vet 净;gofmt 已收敛(注:上游原样文件 azure_blob 等保持不重排)。
- 防回归证据:SSRF strict 守卫在未开缝时默认拒绝 loopback(测试首跑实证"URL resolves to a non-public address"拒绝),缝开启仅回环白名单形态。

**发现项**:
- **D-IGW-11(P2,wave3 前置)**:runner FetchBodies 聚合体常驻内存,无聚合总量上限(单文件上限由连接器 size 策略把关,如 webdav syncSizeLimit 在列举侧已滤大文件)。wave3 接 rag-go 前按批次落存储/流式化+聚合上限。已注记进 FetchBodies 文档。
- P3 webdavfixture 非回环绑定仅告警不拒绝(已加 WARN;fixture 工具属性,可接受)。
- P3 run_parity.sh PY_OUT 经 ''' 插值进 python -c(测试工具,输出源=本仓驱动;如加固改用文件传递)。
- ✅ 已修:runner.go FetchBodies 文档注记+fixture 绑定告警(7104395)。

**质量**:runner 复用上游 registry.OpenFromConfig(零重造);批耗尽=io.EOF 上游惯例;Close 尽力释放(nolint 注明);791+新增测试全绿;imports 单向无环。

## 7. 修复轮(2026-12-17,按 §6 评审意见——dsl 8121750 已推远端复核)

| 评审项 | 修复 | 证据 |
|---|---|---|
| D-IGW-11(P2) | `SyncOnceOptions.MaxTotalBytes`(0=不限,生产必显式)+`ErrTotalBytesExceeded` fail-fast;SizeHint 预扣+实际回填双段计数 | 2 例自测:越限 150<300 报错/不限 300B 全取 PASS |
| P3 webdavfixture 绑定 | WARN 升格 Fatal(评审后判定:WARN 不足以守住无认证种子目录);仅 127.0.0.1/localhost 可绑 | 构建绿;重跑 PARITY-OK |
| P3 parity 插值 | PY_OUT/GOLD 改文件传递(py_names.json/gold_names.json,argv 注入路径),消除 shell/python 双层插值面 | 加固后复跑 PARITY-OK |
| 手册 | §7 修复增补(MaxTotalBytes 口径/绑定守卫/代理坑复述) | docs/ingest-go-wave2-manual.md §7 |

回归:syncer 1.96s/connector/dao/entity 全绿;PARITY-OK 复验。
