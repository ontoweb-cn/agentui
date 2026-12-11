import { parseColorToRGB } from '../common-util';

/**
 * T6 改造（2026-12-11）后根层变量存完整色值，parseColorToRGB 需要直接解析
 * var() 解析结果（hex / rgb() / hsl()）。本组用例同时覆盖 TC-STY-08 的行为验收。
 */
describe('parseColorToRGB', () => {
  const silent = jest.spyOn(console, 'error').mockImplementation(() => {});

  afterAll(() => silent.mockRestore());

  it.each([
    ['#fff', [255, 255, 255]],
    ['#FF5733', [255, 87, 51]],
    ['#11C566AA', [17, 197, 102]],
  ])('解析十六进制 %s', (input, expected) => {
    expect(parseColorToRGB(input)).toEqual(expected);
  });

  it.each([
    ['rgb(255, 87, 51)', [255, 87, 51]],
    ['rgb(255 87 51)', [255, 87, 51]],
    ['rgba(17, 197, 102, 0.5)', [17, 197, 102]],
  ])('解析 rgb() %s', (input, expected) => {
    expect(parseColorToRGB(input)).toEqual(expected);
  });

  it.each([
    // hsl(210 40% 96.1%) ≈ #f1f5f9；hsl(150.8 100% 23.3%) ≈ #00773d（tgc 品牌）
    ['hsl(210 40% 96.1%)', [241, 245, 249]],
    ['hsl(210, 40%, 96.1%)', [241, 245, 249]],
    ['hsl(150.8 100% 23.3%)', [0, 119, 61]],
  ])('解析 hsl() %s', (input, expected) => {
    expect(parseColorToRGB(input)).toEqual(expected);
  });

  describe('var() 引用（根层为完整色值）', () => {
    const fakeComputedStyle = {
      getPropertyValue: (name: string) =>
        ({ '--brand': '#11C566', '--muted-fg': 'rgb(117 120 122)' })[name] ??
        '',
    };

    beforeEach(() => {
      jest
        .spyOn(global, 'getComputedStyle')
        .mockReturnValue(fakeComputedStyle as unknown as CSSStyleDeclaration);
    });

    afterEach(() => jest.restoreAllMocks());

    it('解析 var(--brand)', () => {
      expect(parseColorToRGB('var(--brand)')).toEqual([17, 197, 102]);
    });

    it('解析嵌套的 rgb(var(--brand))', () => {
      expect(parseColorToRGB('rgb(var(--brand))')).toEqual([17, 197, 102]);
    });

    it('解析 var() 解析出的 rgb() 空格语法', () => {
      expect(parseColorToRGB('var(--muted-fg)')).toEqual([117, 120, 122]);
    });
  });

  it('不认识的格式回退为 [0, 0, 0]（如贴入主题的 oklch）', () => {
    expect(parseColorToRGB('oklch(0.72 0.19 149.6)')).toEqual([0, 0, 0]);
  });
});
