# Spec:T6 续波（2026-12-14,九步交付;用户指令即预授权:WP1→memories 切流→v0.42.3 收 D-T6-01→dsl 立项）

1. **WS-A WP1**（✅ 已落地 c9bc143）:kb-app listMemory 出站 (租户,用户) 对修复+回归测试;WP0 rag/Go mem URL 键统一（0bf95fe）。
2. **WS-B WP3 发版**:三仓提版 0.42.3+四 tag（mem 已在）→ kb-app-release TAG_NAME=v0.42.3 → Harbor combined/rag-go v0.42.3-arm64 → chart 锚点跟随（管道 PROD_BUMP 或手工）→ ArgoCD sync → **生产 combined 首带 7662a47 池修复**;回滚=helm 锚点回 v0.42.2-arm64+sync。
3. **WS-C WP2 切流**:RULES+=`/api/v1/memories`、`/api/v1/messages`→9381;真身份探针（1302031/254da）200×3;浏览器记忆页复验;回滚=删规则条目+sync。
4. **WS-D WP2b D-T6-01 收口**:app/permissions 探针 200（rag-go v0.42.3）→ RULES+=`/api/v1/system/app/permissions`→9382。
5. **WS-E WP4 立项**:docs/dsl-service-prod-proposal（拓扑/依赖/风险/排期;不部署）。
6. 验收:memories 列表 kb-platform 链 200 code:0（真实身份）、app/permissions 200、走查新增两项截图、全量 T6 探针回归绿。
