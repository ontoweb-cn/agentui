import { TaskCenterApiError, type TaskCapabilities, type TaskItem } from '../api';
import {
  availableOperations,
  bizTypeLabelKey,
  describeTaskCenterError,
  formatDateTime,
  formatProgress,
  mergeTaskItems,
  sourceLabelKey,
  statusBadgeVariant,
  statusLabelKey,
  toListQuery,
} from '../task-center-utils';

function makeItem(overrides: Partial<TaskItem> = {}): TaskItem {
  return {
    taskUid: 'kg:ontoweb:extract:1',
    source: 'ontoweb',
    bizType: 'extract',
    title: '抽取任务',
    status: 'running',
    paused: false,
    displayStatus: 'running',
    ...overrides,
  };
}

const translate = (key: string) => `t:${key}`;

describe('task-center utils', () => {
  it('状态徽标按展示态映射', () => {
    expect(statusBadgeVariant('succeeded')).toBe('success');
    expect(statusBadgeVariant('failed')).toBe('destructive');
    expect(statusBadgeVariant('running')).toBe('default');
    expect(statusBadgeVariant('paused')).toBe('outline');
    expect(statusBadgeVariant('queued')).toBe('secondary');
    expect(statusBadgeVariant('cancelled')).toBe('secondary');
  });

  it('状态/来源/业务类型文案 key 兜底', () => {
    expect(statusLabelKey('paused')).toBe('tasksCenter.status.paused');
    expect(statusLabelKey('unknown-value')).toBe('tasksCenter.status.unknown');
    expect(sourceLabelKey('mcp')).toBe('tasksCenter.source.mcp');
    expect(sourceLabelKey('ontoweb')).toBe('tasksCenter.source.ontoweb');
    expect(bizTypeLabelKey('mcp.kge_train')).toBe('tasksCenter.bizType.mcpTool');
    expect(bizTypeLabelKey('sync_batch')).toBe('tasksCenter.bizType.syncBatch');
    expect(bizTypeLabelKey('unexpected')).toBe('tasksCenter.bizType.unknown');
  });

  it('筛选转查询参数：去空格并省略空值', () => {
    expect(toListQuery({ status: '', source: '', bizType: '', keyword: '   ' })).toEqual({
      status: undefined,
      source: undefined,
      bizType: undefined,
      keyword: undefined,
      limit: 20,
    });
    expect(
      toListQuery({ status: 'failed', source: 'mcp', bizType: 'extract', keyword: ' abc ' }),
    ).toEqual({
      status: 'failed',
      source: 'mcp',
      bizType: 'extract',
      keyword: 'abc',
      limit: 20,
    });
  });

  it('游标追加按 taskUid 去重且以新数据为准', () => {
    const merged = mergeTaskItems(
      [makeItem({ taskUid: 'a', title: '旧' }), makeItem({ taskUid: 'b' })],
      [makeItem({ taskUid: 'a', title: '新' }), makeItem({ taskUid: 'c' })],
    );
    expect(merged.map((item) => item.taskUid)).toEqual(['a', 'b', 'c']);
    expect(merged[0].title).toBe('新');
  });

  it('进度展示优先级：百分比 > 文案 > 占位', () => {
    expect(formatProgress({ progress: 42.6, progressMsg: '处理中' })).toBe('43%');
    expect(formatProgress({ progress: null, progressMsg: '处理中' })).toBe('处理中');
    expect(formatProgress({})).toBe('—');
  });

  it('时间格式与非法值兜底', () => {
    expect(formatDateTime('2026-11-29T08:30:00')).toBe('2026-11-29 08:30');
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime('not-a-date')).toBe('—');
  });

  it('能力矩阵只放行 true 的操作并固定顺序', () => {
    const caps: TaskCapabilities = {
      cancel: true,
      pause: false,
      resume: true,
      retry: true,
    };
    expect(availableOperations(caps)).toEqual(['cancel', 'resume', 'retry']);
    expect(availableOperations(null)).toEqual([]);
    expect(availableOperations(undefined)).toEqual([]);
    expect(
      availableOperations({ cancel: false, pause: false, resume: false, retry: false }),
    ).toEqual([]);
  });

  it('错误码映射到用户文案，未知错误用兜底', () => {
    expect(
      describeTaskCenterError(new TaskCenterApiError('x', 'NOT_SUPPORTED', 405), translate),
    ).toBe('t:tasksCenter.error.notSupported');
    expect(
      describeTaskCenterError(new TaskCenterApiError('x', 'MCP_UNAVAILABLE', 503), translate),
    ).toBe('t:tasksCenter.error.executorUnavailable');
    expect(describeTaskCenterError(new TaskCenterApiError('boom', 'WHATEVER', 500), translate)).toBe(
      'boom',
    );
    expect(describeTaskCenterError(new Error('oops'), translate)).toBe(
      't:tasksCenter.error.generic',
    );
  });
});
