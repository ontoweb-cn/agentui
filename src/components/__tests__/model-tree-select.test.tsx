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

  // 网关聚合源(2026-12-21 模型页三缺陷批):aggregateGatewayModels 无实例概念,
  // instance 占位=provider display_name → 树出现"AIStack→AIStack"同名两层。
  it('单实例且实例名与 provider 同名时提升一层(网关占位去重)', () => {
    const tree = buildModelTree(
      [
        model({
          name: 'Qwen3-14B',
          provider_name: 'AIStack (model catalog sync)',
          instance_name: 'AIStack (model catalog sync)',
          model_type: ['chat'],
        }),
        model({
          name: 'Qwen3-Embedding-8B',
          provider_name: 'AIStack (model catalog sync)',
          instance_name: 'AIStack (model catalog sync)',
          model_type: ['embedding'],
        }),
      ],
      ['chat', 'embedding'],
    );
    expect(tree).toHaveLength(1);
    expect(tree[0].title).toBe('AIStack (model catalog sync)');
    // 模型直接挂在 provider 层,不再有同名中间层
    expect(tree[0].children?.map((n) => n.title)).toEqual([
      'Qwen3-14B',
      'Qwen3-Embedding-8B',
    ]);
  });

  it('rag 源实例名与 provider 不同时保留两层(GPUStack→kb-sync 不受影响)', () => {
    const tree = buildModelTree(
      [model({ provider_name: 'GPUStack', instance_name: 'kb-sync' })],
      ['llm'],
    );
    expect(tree).toHaveLength(1);
    expect(tree[0].title).toBe('GPUStack');
    expect(tree[0].children?.[0].id).toBe('GPUStack||kb-sync');
    expect(tree[0].children?.[0].children?.[0].id).toBe('m1@kb-sync@GPUStack');
  });

  it('同名但多实例时保留实例层(仅单实例提升)', () => {
    const tree = buildModelTree(
      [
        model({ instance_name: 'kb-0000' }),
        model({ instance_name: 'kb-sync', name: 'm2' }),
      ],
      ['llm'],
    );
    expect(tree[0].children?.map((n) => n.id)).toEqual([
      'BAAI||kb-0000',
      'BAAI||kb-sync',
    ]);
  });
});
