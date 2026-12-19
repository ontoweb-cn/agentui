# REPORT-W-D-native-worker-arm64-本机实施-2026-12-18

> 九步交付(构建轨适配):评审两文档(handoff/wave6 v2)→修正版 runbook→本机 arm64 出图轨实施。
> 调研产物=tests/e2e-tests/outline/native-worker-arm64-research.md(评审缺陷清单 F-NWD-01~09)。

## 0. 结论摘要

**W-D 出图轨 arm64 本机实施=全绿闭环**。CGO=1 rag-worker(linux/arm64,128MB,含 wave6
preflight 子命令)经 selfcheck 出图闸 **五 caps 全真**(parse/chunk/embed/index/index_tasks),
DeepDoc analyzer ready,产物落 `.rag-go-out/rag-worker-cgo1-arm64`;builder 镜像双形态封存
(纯工具链 2.92GB 已按 handoff §5 规范 tag 推 Harbor=digest de23dfad;全量版 10.7GB 本机留存)。

| 缺陷 | 级别 | 一句话 | 状态 |
|---|---|---|---|
| F-NWD-01~09 | P0×2/P1×4/P2×3 | handoff 文档评审缺陷(runbook 五处必踩坑) | 全部规避/修正落档 |
| F-NWD-10 | P2 | set -e 缺失+rmi 误删 | 已修 |
| F-NWD-11 | P2 | rustup shim RUSTUP_HOME+commit env 不持久 | 已修(--change ENV) |
| F-NWD-12 | P2 | commit 继承 Entrypoint+空数组 change 畸形 | 已修(真实数组) |
| F-NWD-13 | P1 | commit 路线丢 WORKDIR→tar 注入全炸 | 已修(mkdir 前置) |
| F-NWD-14 | P1 | darwin 残留 Mach-O .a 触发 skip→ELF 链接 undefined | 已修(入容器前剔除) |
| F-NWD-15 | P1 | tokenizer 需 cmake>=4.0(trixie=3.31) | 已修(cmake4 缝+预下载) |

## 1. 评审结论(两文档)

见 outline 调研笔记 §评审缺陷清单:handoff=P0×2/P1×4/P2×3/P3×1;wave6 v2=W1-W3(已修)。
handoff 文档已补 §7 勘误附录(rag 仓,未提交)。

## 2. 实施实录

### 阶段 B 宿主资产预下载 ✅(TC-NWD-B)

- pcre2-10.47.tar.gz(2.8M)+pdfium-linux-arm64-static.tgz(chromium/7809,15M)
  +onnxruntime-v1.29.0-linux-aarch64.zip(11.6M)——gh-proxy.com 宿主侧全通(~30s)
- 佐证 F-NWD-08:宿主预下载通畅,容器内 gh-proxy 才不稳

### 阶段 C fork 检出 ✅(TC-NWD-C)

- `git clone --depth 1 --branch upstream-lock-b05535a8c`(F-NWD-04 修正形态)→HEAD=b05535a8c ✅
- fork 树含 internal/binding(build-native.sh `git archive -- internal/binding/cpp` 的供料源)

### 阶段 D native-builder 装配

- **F-NWD-10(实施轮缺陷,P2)**:首跑两处操作缺陷——①脚本缺 `set -e`,断言失败未中断即 commit;
  ②恢复时 `docker rmi $(docker images $IMG -q | tail -1)` 把唯一 tag 镜像误删。修复=脚本补 -e+
  删除清理行+镜像内验证步纳入脚本本体。
- **F-NWD-11(实施轮缺陷,P2)**:rustup shim 双重 env 依赖——①`/usr/local/cargo/bin/cargo` 是
  rustup 代理,需 `RUSTUP_HOME` 才能定位 `/usr/local/rustup` 下的 toolchain;仅 PATH 指到 cargo/bin
  不够("no default configured");②exec 会话内 export 的 env **不随 docker commit 持久化**,镜像层
  须用 `docker commit --change ENV ...` 落配置(Dockerfile 路线靠 ENV 指令天然规避,run+exec+commit
  路线必走 --change——两路线行为差异点,预演脚本未覆盖此坑)。修复=断言块与镜像 commit 双侧补 env。
- 基座探测(F-NWD-03 修正生效):daocloud trixie 在 OrbStack arm64 上 apt 整段正常(lzma alloc
  未复现)——旁证快照漂移是 Jenkins 节点环境问题非架构问题。

- **F-NWD-12(实施轮缺陷,P2)**:run+exec+commit 继承探测容器的 `Entrypoint=/bin/sh`+CMD——
  后续 `docker run IMG bash -c` 实际执行 `/bin/sh /bin/bash -c`(把 ELF 当脚本,"ELF…: not found");
  且 `--change 'ENTRYPOINT []'` 空 JSON 数组生成畸形 config(第二次 exec 报 cannot execute binary file)。
  修复=`--change 'ENTRYPOINT ["/bin/bash"]' --change 'CMD ["-c","exec sleep infinity"]'`(真实数组值),
  验证通过。教训:commit 镜像消费方一律显式 --entrypoint;空数组 change 不可用。

### 阶段 D 完成 ✅(TC-NWD-D1/D2)

- 工具链总断言 TOOLCHAIN-OK:cargo/rustc 1.100.1@rsproxy/go1.27.5 linux-arm64/clang+LLD 19.1.7/
  cmake 3.31.6/libsimde-dev+libpcre2-dev 在册
- pcre2 10.47 覆盖式静态安装落 /usr/lib/aarch64-linux-gnu(F-NWD-06 修正生效,ar t 头对象实证)
- 镜像 rag-native-build-arm64:2026-12-18(e49bd3a8…,2.92GB)就绪
- **F-NWD-03 旁证落档**:daocloud 基座在 OrbStack arm64 全程无 lzma alloc——快照漂移系
  Jenkins 节点环境问题,非架构问题(评审勘误成立)

### 阶段 E 构建+出图闸

(进行中)

## 3. 用例执行

| 编号 | 验证点 | 结果 | 证据 |
|---|---|---|---|
| TC-NWD-B1 | 宿主资产预下载(pcre2/pdfium-arm64/ORT-aarch64) | ✅ | ~/.wd-assets 三件(gh-proxy ~30s) |
| TC-NWD-C1 | fork tag 检出 HEAD=b05535a8c | ✅ | rev-parse 输出 |
| TC-NWD-A1 | 基座探测(daocloud 首选即过) | ✅ | phaseD.log(OrbStack arm64 无 lzma alloc) |
| TC-NWD-D1 | 工具链总断言 | ✅ | TOOLCHAIN-OK(go1.27.5/clang-LLD19/rust1.100.1/cmake) |
| TC-NWD-D2 | pcre2 10.47 覆盖 aarch64 路径 | ✅ | ar t 头对象+aarch64 libdir |
| TC-NWD-E1 | build-native 五依赖产物齐 | ✅ | 五 .a/.so 就绪日志+CGO_LDFLAGS 全路径 |
| TC-NWD-E2 | CGO=1 二进制+selfcheck 五 caps 全真 exit0 | ✅ | caps JSON+DeepDoc analyzer ready |
| TC-NWD-E3 | infinity 临时容器先行(selfcheck index=true) | ✅ | wdnet+wd-infinity 23817 在听 |
| TC-NWD-F1 | Harbor push 规范 tag | ✅ | digest de23dfad(2026-12-18-arm64) |

## 4. 受限注记

- R6-NWD-01:本轨产物=本机构建验证(CGO=1 五 caps 闸),非 release 出图;Harbor push 与
  Jenkinsfile 接回=发版窗口动作(需 RELEASE_TAG 节奏配合)。
- R6-NWD-02:rag 工作树含未提交 wave6 批(preflight)——本轨构建从工作树取源,preflight 随车
  进产物二进制;发版构建须先提交 wave6 批。

## 5. 遗留建议

1. **-full 镜像推 Harbor 待拍板**:10.7GB(工具链+cmake4+五依赖预装),后续列车可跳 15-25min
   装配段;文档外新增工件,推前须用户确认(层去重后实际增量有限)。
2. **handoff 文档 §2/§3 回写**:builder 清单补 cmake4 资产;runbook 以本文+outline 修正版为准
   (§7 勘误附录已指向)。
3. **release 管道接回**:Jenkinsfile.release rag-go 段改拉 Harbor builder 镜像(绕开 Jenkins
   节点 lzma alloc)+selfcheck 闸前移回补(66368b0 历史版为骨架)——随 v0.42.16 列车。
4. **wave6 批提交顺序**:rag 工作树 preflight 未提交——发版构建走 git ref,preflight 随车前
   须先提交 wave6 批(本轨产物二进制已含,自本机工作树构建)。

## 6. 九步闭环声明

九步(构建轨适配)全闭环:①调研=两文档技术评审(F-NWD-01~09)②-④手册/检视/用例=outline
修正版 runbook+TC-NWD 矩阵⑤执行=阶段 B/C/D/E/F 实录⑥修复=F-NWD-10~15 六枚当场修⑦构建
=selfcheck 五 caps 全真+产物落袋⑧回归=修复项逐条复验(剔除残留→重跑→闸绿;cmake4→重跑→闸绿)
⑨终检=本报告+outline 同步+handoff §7 附录+记忆更新。R6 现状注记=REPORT §4 两条。

## 6. 九步闭环声明

(待填)

### 阶段 F tokenizer 修复+出图闸(进行中)

- **F-NWD-14 修复执行**:容器内剔除 darwin 残留 `cmake-build-release`(skip 判存在被 Mach-O ar
  容器误触发)→重跑 build-native(office_oxide/pdf_oxide 容器层复用跳过,省 ~15min)
- **F-NWD-15(实施轮缺陷,P1)**:tokenizer 段要求 **cmake>=4.0**(build-native.sh L180 版本闸),
  trixie 自带 3.31.6 必死——台账 §18 十八轮实录未记载此坑(amd64 预演的 cmake4 供给方式未入档)。
  修复=宿主预下载 cmake-4.1.2-linux-aarch64 官方二进制(gh-proxy 57MB)→docker cp→/opt/cmake4→
  `CMAKE=/opt/cmake4/bin/cmake` 缝注入(build-native L177 原生 seam)。**建议回写 handoff §2
  builder 清单:+cmake4 二进制资产**(Dockerfile 路线同需)。

### 阶段 F 完成 ✅ 出图闸全绿(TC-NWD-E1/E2/E3)

- **selfcheck caps: {"parse":true,"chunk":true,"embed":true,"index":true,"index_tasks":true}**——
  五 caps 全真,零降级 note,`DeepDoc analyzer ready`(词典束 v1 根+F-NWD-07 修正实证)
- build-native 五依赖全就:tokenizer(cmake4)/office_oxide/pdf_oxide(cargo)/pdfium+ORT(预置跳过)
- 产物:`.rag-go-out/rag-worker-cgo1-arm64`(128MB,linux/arm64 ELF,**含 wave6 preflight 子命令**)
- 修复序列:F-NWD-14(剔 darwin 残留 cmake 产物)→F-NWD-15(cmake4 缝)→一次通过
- sonic WARNING=go1.27 回退 encoding/json(已知无害,性能注记)

### 产物封存

- `rag-native-build-arm64:2026-12-18`(2.92GB,纯工具链,=handoff §5 设计形态)→已按文档规范 tag
  `hub.wust.edu.cn/intellect/rag-native-build-arm64:2026-12-18-arm64` 推 Harbor
- `rag-native-build-arm64:2026-12-18-full`(10.7GB,**=工具链+cmake4+五依赖产物全部预装**,下一列车
  可跳 15-25min 原生装配)——本机留存,推 Harbor 待用户确认(文档外新增工件类)
- 临时资源已清:wd-infinity/wdnet/wd-build 容器删除;wd-build 状态已进 -full 镜像
