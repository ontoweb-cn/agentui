# REPORT-W-D-release 管道接回-2026-12-18

> 九步交付(构建轨适配)。范围=上批待办①wave6 四仓提交推送 ②release 管道接回
> (build-rag-go.sh+Jenkinsfile.release 重写:Harbor builder 镜像消费+selfcheck 闸回补,
> v0.42.16 列车目标)。上批主线=REPORT-native-worker-arm64-2026-12-18.md。

## 0. 结论摘要

**W-D release 管道接回=本地全链重放三修三绿闭环**。新 build-rag-go.sh
(Harbor builder 拉取替代节点装配+cmake4 缝+infinity 先行 selfcheck 闸+trixie-slim
运行镜像+成品镜像终闸)在真实树重放台完整走通:CGO=1 worker 五 caps 全真(构建容器闸)
+成品镜像 selfcheck 五 caps 全真+`DeepDoc analyzer ready`(终闸)。重放拦获并修复
**F-WDR-01~03 三枚缺陷**(重放台 symlink/Dockerfile `;` 链吞 wget 失败[v0.42.14 世代
同形状,本闸首拦]/selfcheck 会话上下文)。kb-app 4324113+rag ed7ef14b6 已推 gitee,
生效于 v0.42.16 列车(不影响在飞 v0.42.15)。

| 缺陷 | 级别 | 一句话 | 状态 |
|---|---|---|---|
| F-WDR-01 | P3 | 重放台 symlink 不被 tar 跟随→空树注入 | 已修(真实路径重摆) |
| F-WDR-02 | P1 | selfcheck 会话拆分丢 BPE CWD+模型 env | 已修(cd /src+NATIVE_LIBS_DIR) |
| F-WDR-03 | P1 | Dockerfile `;` 链吞 wget 失败+模型目录布局错位 | 已修(COPY 仓根表+&& 链+W2_MODEL_DIR ENV) |

## 1. 前置与资产

- **B0**:Harbor 工具链镜像 `rag-native-build-arm64:2026-12-18-arm64` 补 **cmake4(/opt/cmake4,
  4.1.2)**+pdfium/ORT 预置(`.build/`),重推同 tag——**新 digest d9fdbb24**。缘由=tokenizer 段
  cmake>=4.0 版本闸(F-NWD-15),旧 digest 缺 cmake4 则 train 必死;pdfium/ORT 预置入镜像消
  train 侧 gh-proxy 依赖(F-NWD-08 教训推广)。
- Task A:四仓 wave6 批已推 gitee——rag cd8092efb(preflight)+700b23384(handoff 附录+gitignore,
  SKIP_GO_GATE=1)/dsl e9e9b7d(mediacache+pipeline)/kb-app dd3b6ee(cutover profile)/agentui
  555abc64(docs)。rag 工作树含 .ragflow-fork gitignore 占位(随本批)。

## 2. 管道重写实录

### 2.1 ci/build-rag-go.sh(v0.42.16 形态,全量重写)

- §1 CGO=0 rag-server 保留(剔除 worker 构建——worker 归 §2 native 轨)
- §2 native worker:builder 镜像 **Harbor pull 替代节点装配**(arm64 节点 dpkg lzma alloc 十轮
  实录的绕开)→源码注入(**--exclude binding/cpp/cmake-build-release=F-NWD-14 固化**)+fork
  注入+词典束(目录形态自侦 v1/rag 两兼容,F-NWD-07)→build-native(PATH+**CMAKE 缝**指向
  /opt/cmake4)→CGO=1 构建(3 重试)→**临时 infinity 先行→/dev/tcp 就绪→selfcheck 五 caps**
  (F-NWD-01 修正序)
- §3 运行镜像:基座 alpine→**debian:trixie-slim**(CGO=1 glibc)+词典束/模型 bake+
  ENV RAGFLOW_DICT_PATH(沿 66368b0 形态)
- §4 终闸=成品镜像 selfcheck(词典束/ENV/二进制三者在件缺一即红)
- 本地重放缝:RAG_GO_SKIP_PUSH=1/CI_REGISTRY_USER 可选(已登录环境复用)/
  RAGFLOW_NATIVE_LIBS_HOME/NATIVE_BUILDER_IMAGE/INF_IMAGE 全 env 化
- **修正 66368b0 潜在 bug**:fork 检出落点=workspace 根 vs 脚本视角=.rag-src 内(路径不一致,
  旧列车死于装配段从未执行到这)——Jenkinsfile 改检出 `.rag-src/.ragflow-fork`

### 2.2 Jenkinsfile.release rag-go 段

- 增 fork GitSCM 预检出(upstream-lock-b05535a8c,显式 URL+gitee-token 凭据+tags refspec,
  RelativeTargetDirectory=.rag-src/.ragflow-fork)
- 其余保留(sh-clone 检出/release-scripts 复制/classic builder env)

## 3. 用例执行(重放三轮实录)

重放台=/Users/simon/workspace/intellect-rag 内脚本副本(.build-rag-go-from-release.sh,
gitignore)+.ragflow-fork→/tmp/ragflow-fork-wd;复跑口令:
`cd intellect-rag && RELEASE_TAG=<tag> REGISTRY=hub.wust.edu.cn RAG_GO_SKIP_PUSH=1 bash .build-rag-go-from-release.sh`
SKIP_PUSH=本地重放口径(CI 不设,真列车照推)。第 1 轮=symlink 假故障(F-WDR-01)、
第 2 轮=闸拦 F-WDR-02、第 3 轮=闸拦 F-WDR-03 后修绿。

| 编号 | 验证点 | 结果 | 证据 |
|---|---|---|---|
| TC-WDR-B0 | 镜像增补重推同 tag | ✅ | digest d9fdbb24 |
| TC-WDR-A1 | 四仓提交推送 | ✅ | gitee ls-remote 对齐(四仓) |
| TC-WDR-S1 | 脚本 bash -n + groovy 括号平衡 | ✅ | SYNTAX-OK/balance=0 |
| TC-WDR-R1 | 本地全链重放(server CGO=0→native→闸→运行镜像→终闸,SKIP_PUSH) | ✅(第 3 轮) | replay 日志 12845/12846/12849/12850 行 |
| TC-WDR-R2 | 构建容器 selfcheck 五 caps | ✅ | caps JSON 全真 |
| TC-WDR-R3 | BPE 表构建期钉值校验 | ✅ | `9b5ad71b…: OK`(sha1 6494e42d) |
| TC-WDR-R4 | 成品镜像终闸(DeepDoc analyzer ready+五 caps) | ✅ | INFO 日志+caps JSON 全真 |
| TC-WDR-G1 | 出图闸 fail-fast 有效性(缺陷注入即红) | ✅ | 第 1/2 轮 exit 1 未产出镜像 |

## 4. 受限注记

- R6-WDR-01:arm64 Jenkins 节点 `${HOME}/ragflow-native-libs`(词典束+模型)固化状态未验证
  ——脚本已 fail-fast+明确指引(manual §12.1);节点首跑前须核验。
- R6-WDR-02(已解除,选项 B 拍板):瘦身版 -full 已推 Harbor(digest ecde9799)并切为
  默认消费镜像(kb-app f3d4bd6);重放第 4 轮实证列车 4:05。
- R6-WDR-03:v0.42.15 列车在飞(CGO=0 轨,tag 已钉)——本批改动入库不影响在飞列车;
  生效于 v0.42.16 起。

## 5. 实施缺陷台账

- **F-WDR-02(实施轮,P1,脚本缺陷,重放轮捕获)**:§2 selfcheck 独立 exec 会话缺两条解析
  上下文——①cl100k BPE 表按 CWD 相对候选解析(仓根 9b5ad71… 文件,须 cd /src);
  ②DeepDoc 模型目录走 NATIVE_LIBS_DIR env(缺省回退 /root/ragflow-native-libs=容器内不存在)。
  缺一即 chunk=false 级联五 caps 全红(装配全或无)。**出图闸按设计 fail-fast(exit 1 未产出
  镜像)=闸有效性实证**。修复=selfcheck exec 补 cd /src+export NATIVE_LIBS_DIR。
  **此坑在 phase E/F 手工轮未暴露的原因**:那两轮 selfcheck 与 build 同会话(cd /src+
  NATIVE_LIBS_DIR 已 export)——重放轮的价值=暴露"会话拆分后上下文丢失"类缺陷。
- **F-WDR-03(实施轮,P1,Dockerfile 缺陷,终闸拦获)**:运行镜像 RUN wget+`;` 链——wget 拉
  cl100k BPE 表失败被**末位 chown 吞掉**(exit code=chown=0)→/app/deps 空镜像照建;且
  DeepDoc 模型目录镜像内 /opt 布局 vs native_register_cgo.go 解析($HOME/ragflow-native-libs
  或 W2_MODEL_DIR env)错位。修复=①BPE 表改 COPY 自 rag 仓根(content sha1=6494e42d 与钉值
  同源,构建期校验;消 openaipublic train 侧网络依赖)②镜像补 `ENV W2_MODEL_DIR=/opt/.../v1`。
  **此 `;` 链形状沿自 v0.42.14 世代 alpine 版 Dockerfile(同潜伏)——v0.42.15 生产靠
  TIKTOKEN_CACHE_DIR=/tmp/tiktoken 运维表掩盖;本闸首拦**。终闸价值二次实证。
- **F-WDR-04(实施轮,P2)**:lean 重建容器未注入 DeepDoc 模型→build-native stage_models
  走转换段(Linux 从未跑过,需 ort-venv)→die。预演版隐含契约=宿主 models 注入触发
  "已存在跳过"——**build-native 对 models 目录是硬依赖(哪怕只为跳过)**。修复=existing
  容器原地注入宿主 models(cargo 产物保留)→重跑(全跳过确认)→缓存清除→commit。
  教训已同步 handoff §8:builder 装配必须带 models 注入。
- **F-WDR-01(实施轮,P3,本地重放台)**:重放台 `.rag-src` 用 symlink——tar `-cf - .` 不跟随
  符号链接→注入空树→`go.mod not found` 假故障循环。修复=重放台改真实路径(脚本副本放
  rag 仓根,模拟 Jenkins `.rag-src` 布局)。**Jenkins 真实布局无此问题**(checkout=真目录);
  此坑限本地重放手法。

### -full 瘦身重建实录（选项 B 拍板后,2026-12-18）——已闭环

**结果**:瘦身版 `rag-native-build-arm64:2026-12-18-full`(**3.96GB**,digest **ecde9799**)推 Harbor;
本机回收 7.77GB(原 10.7GB 废料层);`NATIVE_BUILDER_IMAGE` 默认值切换随 kb-app **f3d4bd6** 推送。

**重放第 4 轮(-full 消费口径,模拟列车)全绿+价值兑现**:
- 五段全跳过实证:分词器静态库就绪(cmake 增量)+office_oxide/pdf_oxide/pdfium/ORT/模型
  **全部"已存在,跳过"**
- 双闸绿:构建容器五 caps 全真+成品镜像终闸 `DeepDoc analyzer ready`+五 caps 全真
- **列车 4:05**(工具链口径 ~15-18min,省 ~70%)
- 回退口径=NATIVE_BUILDER_IMAGE 覆写工具链 tag(脚本零分支)

- **F-WDR-04(实施轮,P2)**:lean 重建容器未注入 DeepDoc 模型→build-native 的 stage_models
  走转换段(Linux 从未跑过,需 ort-venv)→"先跑 stage_ort"die。预演版设计的隐含契约=宿主
  models 注入触发"已存在跳过"——**build-native 对 models 目录是硬依赖(哪怕只为跳过)**。
  修复=existing 容器原地注入宿主 models(cargo 产物保留)→重跑(两 crate 跳过,仅 stage_models
  跳过确认)→缓存清除→commit。教训入 handoff §8:builder 镜像装配必须带 models 注入。

## 6. 遗留建议

- F-WDR-03 同形状排查:combined 镜像(kb-app Dockerfile.combined)/rag Dockerfile.rag-go 的
  tiktoken wget 段若同为 `;` 链,列入后续加固批(本批范围限 rag-go 独立镜像轨)。
- -full 镜像(10.7GB)推送待用户拍板(R6-WDR-02)——推后每列车再省 ~15-25min cargo 段。
- arm64 节点词典束/模型固化核验(R6-WDR-01)——v0.42.16 列车开跑前人工确认。

## 7. 九步闭环声明

九步(构建轨适配)全闭环:①调研=HEAD/66368b0 双版差异分析(修正 fork 检出落点潜在 bug)
②-④runbook/用例=TC-WDR 矩阵⑤执行=Task A 四仓推送+B0 镜像增补+Task B 重写⑥修复=
F-WDR-01~03 三枚(重放驱动,每轮一个根因)⑦构建=本地重放第 3 轮全绿+产物清点
(镜像 1.14GB/rag-server 92MB/worker CGO=1)⑧回归=出图闸缺陷注入即红(G1)→修复后
全绿(R2-R4)⑨终检=本报告+记忆更新。提交:kb-app 4324113/rag ed7ef14b6 已推;
agentui REPORT/outline 随下批 docs 提交。

## 6. 九步闭环声明

(待填)
