/**
 * ONTOWEB-KG 前端数据类型（P2）。
 *
 * 上游 ONTOWEB 以 `Result{success,code,message,data}` 返回；这里只约束
 * 页面真正消费的字段，其余保持未知，避免与后端演进强耦合。
 */

export type KgJsonObject = Record<string, unknown>;

/** `/api/kgmcp/status`：sy-kg-mcp 运行状态（结构由上游决定，页面只展示）。 */
export type KgServiceStatus = KgJsonObject;
