// buildModelTree 非数组兜底(r33 回归钉):2026-12-12 生产事故中 rag-go 把
// /api/v1/models 的 data 包成 {models:[…]} 对象,unwrapEnvelope 直通后
// allModels.filter 直接把 SystemSetting 的 6×ModelTreeSelect 炸成整页
// ErrorBoundary(v.some/v.filter)。兜底后坏契约=空树。
import type { IAddedModel } from '@/interfaces/database/llm';
import { buildModelTree } from '../model-tree-select';

const model = (over: Partial<IAddedModel> = {}): IAddedModel =>
  ({
    name: 'm1',
    model_type: ['llm'],
    provider_name: 'BAAI',
    instance_name: 'bge-m3',
    ...over,
  }) as IAddedModel;

describe('buildModelTree 非数组兜底', () => {
  it('非数组输入(rag-go 坏信封对象)返回空树,不抛 TypeError', () => {
    const bad = { models: [model()] } as unknown as IAddedModel[];
    expect(() => buildModelTree(bad, ['llm_id'])).not.toThrow();
    expect(buildModelTree(bad, ['llm_id'])).toEqual([]);
  });

  it('null/undefined 输入返回空树', () => {
    expect(
      buildModelTree(null as unknown as IAddedModel[], ['llm_id']),
    ).toEqual([]);
    expect(
      buildModelTree(undefined as unknown as IAddedModel[], ['llm_id']),
    ).toEqual([]);
  });

  it('正常数组按 provider→instance→model 建树', () => {
    const tree = buildModelTree([model()], ['llm']);
    expect(tree).toHaveLength(1);
    expect(tree[0].id).toBe('BAAI');
    expect(tree[0].children?.[0].id).toBe('BAAI||bge-m3');
    expect(tree[0].children?.[0].children?.[0].id).toBe('m1@bge-m3@BAAI');
  });

  it('model_type 非数组的条目被跳过而非抛错', () => {
    const weird = model({
      model_type: 'llm',
    } as unknown as Partial<IAddedModel>);
    expect(() => buildModelTree([weird], ['llm_id'])).not.toThrow();
    expect(buildModelTree([weird], ['llm_id'])).toEqual([]);
  });
});
