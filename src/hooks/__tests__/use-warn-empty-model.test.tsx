// 建库提醒条件收窄（pyexit-ledger D-PLB-02）：
// 建库/解析只消费默认嵌入模型，LLM 缺失不再触发提醒（此前公共租户 llm_id 为空
// 导致每个成员建库必弹「添加嵌入模型和LLM」）。hook 新签名不含 llmId。

import { renderHook } from '@testing-library/react';

const mockConfirmDialog = jest.fn<Promise<boolean>, unknown[]>(() =>
  Promise.resolve(true),
);

jest.mock('@/components/ui/confirm-dialog', () => ({
  __esModule: true,
  confirmDialog: (...args: unknown[]) => mockConfirmDialog(...args),
}));

jest.mock('../logic-hooks/navigate-hooks', () => ({
  useNavigatePage: () => ({ navigateToModelSetting: jest.fn() }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('dompurify', () => ({
  __esModule: true,
  default: { sanitize: (x: string) => x },
}));

import { useWarnEmptyModel } from '../use-warn-empty-model';

describe('useWarnEmptyModel 提醒条件（嵌入模型-only）', () => {
  beforeEach(() => {
    mockConfirmDialog.mockClear();
  });

  it('嵌入模型为空（加载完成后）→ 弹提醒', () => {
    renderHook(() => useWarnEmptyModel(true, ''));
    expect(mockConfirmDialog).toHaveBeenCalledTimes(1);
  });

  it('嵌入模型已设 → 不弹（修复点：公共租户 llm_id 空场景，LLM 有无均不弹）', () => {
    renderHook(() => useWarnEmptyModel(true, 'qwen3-embedding-4b@g@P'));
    expect(mockConfirmDialog).not.toHaveBeenCalled();
  });

  it('加载中（undefined）→ 不弹（string 类型守卫保留）', () => {
    renderHook(() => useWarnEmptyModel(true, undefined));
    expect(mockConfirmDialog).not.toHaveBeenCalled();
  });

  it('loading 期不弹', () => {
    renderHook(() => useWarnEmptyModel(true, '', true));
    expect(mockConfirmDialog).not.toHaveBeenCalled();
  });

  it('warn 武装开关关闭 → 不弹', () => {
    renderHook(() => useWarnEmptyModel(false, ''));
    expect(mockConfirmDialog).not.toHaveBeenCalled();
  });
});
