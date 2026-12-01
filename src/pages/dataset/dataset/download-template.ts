/**
 * G10 导入模板下载（#180 / #205）。
 *
 * 两个模板都是固定表头的 CSV，**纯前端生成**（不请求服务端）：
 * 离线可用、无依赖、不会因后端未就绪而失败。
 *
 * 编码：UTF-8 + BOM，保证 Excel 直接打开不乱码（中文表头）。
 */

/** UTF-8 BOM。Excel 依此识别编码。 */
export const TEMPLATE_BOM = '\uFEFF';

export const FAQ_TEMPLATE_FILENAME = 'faq-import-template.csv';
export const DOCUMENT_TEMPLATE_FILENAME = 'document-import-template.csv';

/** FAQ 导入模板：问题,回答（含一行示例）。 */
export function buildFaqTemplateCsv(): string {
  return [
    TEMPLATE_BOM + '问题,回答',
    '什么是知识图谱,知识图谱是实体及其关系的结构化表示',
    '"含有逗号的问题,也能识别",对应的回答（含逗号的单元格需用双引号包裹）',
  ].join('\r\n');
}

/** 文档导入模板：文档名称,内容（含一行示例）。 */
export function buildDocumentTemplateCsv(): string {
  return [
    TEMPLATE_BOM + '文档名称,内容',
    '产品手册,这里填写文档正文内容',
    '"含逗号的文档名,示例",正文内容',
  ].join('\r\n');
}

/**
 * 触发浏览器下载。
 *
 * 优先用 createObjectURL + <a download>；在无 document 的环境（单测）
 * 直接抛错由调用方处理。
 */
export function downloadCsv(filename: string, content: string): void {
  if (typeof document === 'undefined') {
    throw new Error('downloadCsv requires a DOM environment');
  }
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // 释放对象 URL（延迟一拍，避免部分浏览器取消下载）
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** 下载 FAQ 模板。 */
export function downloadFaqTemplate(): void {
  downloadCsv(FAQ_TEMPLATE_FILENAME, buildFaqTemplateCsv());
}

/** 下载文档模板。 */
export function downloadDocumentTemplate(): void {
  downloadCsv(DOCUMENT_TEMPLATE_FILENAME, buildDocumentTemplateCsv());
}
