# G6 本地 kb-platform 冒烟记录（2027-01-01）

环境：本机 kb-platform `127.0.0.1:9381`（重启自新代码，`KB_IDENTITY_MODE=team`，PG `intellect_rag`）；测试身份复用本地 e2e 既有成员 `X-Intellect-User: mem_05431a2397d5af5d` → resolver 解析本地 `2a6794d7fc806ba573ad2d8da4bd4d2b`（E2E Ensure Member）；测试后清理 `kb_user_preferences` 测试行。

| 用例 | 请求 | 结果 | 证据 |
|---|---|---|---|
| G6-01 | GET `/api/v1/users/me`（带身份头 + `X-Intellect-Service-Token`） | HTTP 200 `code:0`；`id=2a679...`、`display_name=E2E Ensure Member`、偏好全 null、`password_editable:false`、`identity_source:team` | `g6-get-before.json` |
| G6-02 | PATCH `/api/v1/users/me` body=`fixtures/kbapp-profile/prefs-normal.json` | HTTP 200 `code:0`；时区归一化 `Asia/Shanghai`；`updated_at` 有值；DB 行 `updated_by=self:identity-header` | `g6-patch-valid.json`、`g6-get-after.json` |
| G6-03 | PATCH body `{"display_name":"hack"}` | HTTP 200 `code:101` `field display_name is not editable`；DB 未被修改 | `g6-patch-identity-rejected.json` |
| 清理 | DELETE 测试偏好行 | `DELETE 1`；复查 count=0 | 见会话命令输出 |

注：首次未带 `X-Intellect-Service-Token` 得到 401（本地 `HeaderTrustToken` 由 `RAG_SERVICE_TOKEN` 回落配置）——符合 userauth 伴签预期；补服务令牌后通过。
