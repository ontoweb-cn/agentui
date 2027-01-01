// 检索结果字段兼容归一（F-GFU-01）。
//
// rag-go / Python 的 POST /api/v1/datasets/search 响应 chunk 使用契约字段
// （id / content / document_id / document_keyword / dataset_id / image_id /
// important_keywords / tag_kwd），而 agentui 多个既有页面仍按旧字段读
// （chunk_id / content_with_weight / doc_id / docnm_kwd / kb_id / img_id /
// important_kwd）。上一批只在数据集「检索测试」页做了局部兜底，搜索应用页
// （next-search/search-view.tsx）与文档预览弹窗仍读旧字段 → 命中正文空白、
// 来源文档名空、预览 URL 拼出 /documents/undefined/preview。
//
// 这里在服务响应出口统一补别名（双向兼容：新契约字段与旧字段任一侧有值即可），
// 并导出几个读取 helper 供组件按「契约字段优先、旧字段回退」取值。

import type { ITestingDocument } from '@/interfaces/database/dataset';
import DOMPurify from 'dompurify';

type AnyRecord = Record<string, any>;

/** 取第一个非空值（null/undefined/空串跳过）。 */
function pick<T>(...values: (T | undefined | null)[]): T | undefined {
  for (const value of values) {
    if (value === undefined || value === null) {
      continue;
    }
    if (typeof value === 'string' && value === '') {
      continue;
    }
    return value;
  }
  return undefined;
}

/**
 * 把一条检索命中补成新旧字段双全的形状：契约字段与旧字段互为回退。
 * 输入不可变（返回新对象）。
 */
export const normalizeRetrievalChunk = (raw: AnyRecord): AnyRecord => {
  if (!raw || typeof raw !== 'object') {
    return raw;
  }
  const id = pick(raw.id, raw.chunk_id);
  const content = pick(raw.content, raw.content_with_weight);
  const documentId = pick(raw.document_id, raw.doc_id);
  const documentKeyword = pick(
    raw.document_keyword,
    raw.docnm_kwd,
    raw.doc_name,
  );
  const datasetId = pick(raw.dataset_id, raw.kb_id);
  const imageId = pick(raw.image_id, raw.img_id);
  const importantKeywords = pick(raw.important_keywords, raw.important_kwd);
  return {
    ...raw,
    id,
    chunk_id: pick(raw.chunk_id, id),
    content,
    content_with_weight: pick(raw.content_with_weight, content),
    document_id: documentId,
    doc_id: pick(raw.doc_id, documentId),
    document_keyword: documentKeyword,
    docnm_kwd: pick(raw.docnm_kwd, documentKeyword),
    doc_name: pick(raw.doc_name, documentKeyword),
    document_name: pick(raw.document_name, documentKeyword),
    dataset_id: datasetId,
    kb_id: pick(raw.kb_id, datasetId),
    image_id: imageId,
    img_id: pick(raw.img_id, imageId),
    important_keywords: importantKeywords,
    important_kwd: pick(raw.important_kwd, importantKeywords),
  };
};

/**
 * 把一条 doc_aggs 条目补成 {doc_id, doc_name, count}：doc_id 兼容 document_id，
 * doc_name 兼容 document_name / document_keyword（消费方 retrieval-documents 等
 * 仍按 doc_name/doc_id 读取）。
 */
const normalizeDocAggEntry = (raw: AnyRecord): ITestingDocument => ({
  ...raw,
  doc_id: pick(raw.doc_id, raw.document_id) ?? '',
  doc_name: pick(raw.doc_name, raw.document_name, raw.document_keyword) ?? '',
  count: typeof raw.count === 'number' ? raw.count : 0,
});

/**
 * doc_aggs 归一到数组：数组逐项归一；旧/镜像对象形状取 Object.values 后归一；
 * 其余空数组。前端按 .map / .find / .length 消费，对象形状会导致
 * p.map is not a function。条目里的 null/非对象原样保留（后续读字段安全）。
 */
export const normalizeDocAggs = (raw: unknown): ITestingDocument[] => {
  const entries = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? Object.values(raw as Record<string, unknown>)
      : [];
  return entries.map((entry) =>
    entry && typeof entry === 'object'
      ? normalizeDocAggEntry(entry as AnyRecord)
      : (entry as ITestingDocument),
  );
};

/** 归一检索响应的 data 载荷（chunks + doc_aggs）。 */
export const normalizeRetrievalData = (data: AnyRecord): AnyRecord => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return data;
  }
  return {
    ...data,
    ...(Array.isArray(data.chunks)
      ? {
          chunks: data.chunks.map((chunk: AnyRecord) =>
            normalizeRetrievalChunk(chunk),
          ),
        }
      : {}),
    doc_aggs: normalizeDocAggs(data.doc_aggs),
  };
};

/**
 * 归一检索接口的响应信封 {code,message,data}：仅成功信封（code===0 或未带 code）
 * 且 data 为对象时改写 data；错误信封与其它形状原样返回。
 */
export const normalizeRetrievalEnvelope = (body: AnyRecord): AnyRecord => {
  if (!body || typeof body !== 'object') {
    return body;
  }
  if (body.code !== undefined && body.code !== 0) {
    return body;
  }
  if (!body.data || typeof body.data !== 'object' || Array.isArray(body.data)) {
    return body;
  }
  return { ...body, data: normalizeRetrievalData(body.data) };
};

/** 命中片段正文：契约字段 content 优先，旧字段 content_with_weight 回退。 */
export const chunkContent = (chunk: AnyRecord | null | undefined): string =>
  pick(chunk?.content, chunk?.content_with_weight) ?? '';

/**
 * 命中片段正文的展示用 HTML：内容来自用户上传文档的解析结果（不可信输入），
 * 任何按 HTML 渲染（rehypeRaw / dangerouslySetInnerHTML）前必须经此净化。
 * DOMPurify 保留 <em> 高亮标记，移除脚本、iframe、事件属性等。
 */
export const sanitizeChunkContent = (
  chunk: AnyRecord | null | undefined,
): string => DOMPurify.sanitize(chunkContent(chunk)).trim();

/** 命中片段所属文档 id：document_id 优先，doc_id 回退。 */
export const chunkDocumentId = (chunk: AnyRecord | null | undefined): string =>
  pick(chunk?.document_id, chunk?.doc_id) ?? '';

/** 命中片段来源文档名：document_keyword 优先，docnm_kwd / document_name / doc_name 回退。 */
export const chunkDocumentName = (
  chunk: AnyRecord | null | undefined,
): string =>
  pick(
    chunk?.document_keyword,
    chunk?.docnm_kwd,
    chunk?.document_name,
    chunk?.doc_name,
  ) ?? '';

/** 命中片段 id：id 优先，chunk_id 回退，最后用调用方给的兜底值。 */
export const chunkKey = (
  chunk: AnyRecord | null | undefined,
  fallback = '',
): string => pick(chunk?.id, chunk?.chunk_id, fallback) ?? '';
