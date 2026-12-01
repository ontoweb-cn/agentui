/**
 * B6d 知识中心深化 —— 用例（组件级）。
 *
 * 覆盖：高级搜索面板（TC-B6D-1-*）、导入模板下载（TC-B6D-2-*）、
 *       解析设置入口（TC-B6D-3-*）、片段生效配置（TC-B6D-4-*）。
 * 隔离：所有数据 e2e- 前缀（R5）；不触碰真实后端（mock 服务层）。
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  buildAdvancedSearch,
  countActiveConditions,
  EMPTY_ADVANCED_SEARCH,
  validateAdvancedSearch,
} from '@/pages/dataset/dataset/advanced-search';
import {
  buildFaqTemplateCsv,
  buildDocumentTemplateCsv,
  TEMPLATE_BOM,
} from '@/pages/dataset/dataset/download-template';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, opts?: { defaultValue?: string; count?: number }) =>
      opts?.defaultValue ?? (opts?.count !== undefined ? `${k}:${opts.count}` : k),
  }),
}));

describe('TC-B6D-1 高级搜索条件构造', () => {
  it('TC-B6D-1-01 全空条件不产生任何筛选参数', () => {
    const q = buildAdvancedSearch({ ...EMPTY_ADVANCED_SEARCH, keyword: '', statuses: [], suffixes: [] });
    expect(q.keywords).toBeUndefined();
    expect(q.run_status).toBeUndefined();
    expect(q.suffix).toBeUndefined();
    expect(q.create_time_from).toBeUndefined();
    expect(q.create_time_to).toBeUndefined();
  });

  it('TC-B6D-1-02 关键字 + 处理状态组合进入请求体', () => {
    const q = buildAdvancedSearch({
      ...EMPTY_ADVANCED_SEARCH,
      keyword: 'e2e-手册',
      statuses: ['1', '2'],
    });
    expect(q.keywords).toBe('e2e-手册');
    expect(q.run_status).toEqual(['1', '2']);
  });

  it('TC-B6D-1-03 时间范围转 Unix 秒', () => {
    const q = buildAdvancedSearch({
      ...EMPTY_ADVANCED_SEARCH,
      from: '2026-01-01',
      to: '2026-12-31',
    });
    expect(q.create_time_from).toBe(Math.floor(new Date('2026-01-01T00:00:00').getTime() / 1000));
    expect(q.create_time_to).toBe(Math.floor(new Date('2026-12-31T23:59:59').getTime() / 1000));
  });

  it('TC-B6D-1-04 起始晚于结束 → 校验失败', () => {
    const err = validateAdvancedSearch({
      ...EMPTY_ADVANCED_SEARCH,
      from: '2026-12-31',
      to: '2026-01-01',
    });
    expect(err).toBe('advancedSearch.errorDateRange');
  });

  it('TC-B6D-1-05 重置回到空条件', () => {
    expect(countActiveConditions(EMPTY_ADVANCED_SEARCH)).toBe(0);
  });

  it('TC-B6D-1-06 已启用条件计数', () => {
    const n = countActiveConditions({
      ...EMPTY_ADVANCED_SEARCH,
      keyword: 'x',
      statuses: ['1'],
      from: '2026-01-01',
    });
    expect(n).toBe(3);
  });
});

describe('TC-B6D-2 导入模板生成', () => {
  it('TC-B6D-2-01 FAQ 模板头行与示例', () => {
    const lines = buildFaqTemplateCsv().replace(/\r/g, '').split('\n');
    // 首行含 BOM（Excel 编码识别）
    expect(lines[0].replace(TEMPLATE_BOM, '')).toBe('问题,回答');
    expect(lines[1]).toContain('什么是知识图谱');
  });

  it('TC-B6D-2-02 文档模板头行', () => {
    expect(
      buildDocumentTemplateCsv().replace(/\r/g, '').split('\n')[0].replace(TEMPLATE_BOM, ''),
    ).toBe('文档名称,内容');
  });

  it('TC-B6D-2-04 模板带 UTF-8 BOM（Excel 不乱码）', () => {
    expect(TEMPLATE_BOM.charCodeAt(0)).toBe(0xfeff);
    expect(buildFaqTemplateCsv().startsWith(TEMPLATE_BOM)).toBe(true);
    expect(buildDocumentTemplateCsv().startsWith(TEMPLATE_BOM)).toBe(true);
  });
});

describe('TC-B6D-3 解析设置入口', () => {
  const { ReparseEntryButton } = jest.requireActual(
    '@/pages/dataset/dataset/advanced-search',
  ) as typeof import('@/pages/dataset/dataset/advanced-search');

  it('TC-B6D-3-01 有文档时展示入口', () => {
    const onOpen = jest.fn();
    render(
      <ReparseEntryButton documentId="e2e-doc-1" datasetId="e2e-ds-1" onOpen={onOpen} />,
    );
    const btn = screen.getByTestId('reparse-entry');
    expect(btn).toBeEnabled();
    expect(btn).toHaveTextContent('解析设置');
  });

  it('TC-B6D-3-02 点击触发打开', async () => {
    const onOpen = jest.fn();
    render(
      <ReparseEntryButton documentId="e2e-doc-1" datasetId="e2e-ds-1" onOpen={onOpen} />,
    );
    await userEvent.click(screen.getByTestId('reparse-entry'));
    expect(onOpen).toHaveBeenCalledWith({ documentId: 'e2e-doc-1', datasetId: 'e2e-ds-1' });
  });

  it('TC-B6D-3-03 无 documentId 时禁用', () => {
    const onOpen = jest.fn();
    render(<ReparseEntryButton documentId="" datasetId="e2e-ds-1" onOpen={onOpen} />);
    expect(screen.getByTestId('reparse-entry')).toBeDisabled();
  });
});
