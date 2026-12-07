import {
  buildLoadChartData,
  buildModelChartData,
  compactNumber,
  resolveLoadYMax,
} from '../components/model-overview/overview-utils';

describe('模型概览图表工具', () => {
  it('合并四类负载时间点并转换为毫秒时间戳', () => {
    const data = buildLoadChartData({
      cpu: [
        { timestamp: 200, value: 2 },
        { timestamp: 100, value: 1 },
      ],
      ram: [{ timestamp: 100, value: 6 }],
      gpu: [{ timestamp: 200, value: 5 }],
      vram: [{ timestamp: 100, value: 48 }],
    });

    expect(data).toEqual([
      { time: 100_000, cpu: 1, ram: 6, vram: 48 },
      { time: 200_000, cpu: 2, gpu: 5 },
    ]);
    expect(resolveLoadYMax(data)).toBe(50);
  });

  it('模型用量只展示前 6 个并将其余合并为其他', () => {
    const items = Array.from({ length: 8 }, (_, index) => ({
      name: `model-${index + 1}`,
      value: 100 - index,
    }));

    expect(buildModelChartData(items, '其他', 6)).toEqual([
      ...items.slice(0, 6),
      { name: '其他', value: 187 },
    ]);
  });

  it('格式化大数并使用动态负载上限', () => {
    expect(compactNumber(999)).toBe('999');
    expect(compactNumber(1_200)).toBe('1.2K');
    expect(compactNumber(3_400_000)).toBe('3.4M');
    expect(
      resolveLoadYMax([
        { time: 1, cpu: 21 },
        { time: 2, gpu: 52 },
      ]),
    ).toBe(100);
  });
});
