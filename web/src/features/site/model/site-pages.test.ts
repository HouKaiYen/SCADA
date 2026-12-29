import { describe, expect, it } from 'vitest';
import {
  addFloorRange,
  expandFloorRange,
  pageUsers,
  selectAllWhenEmpty,
  setPageBlock,
  insertFloors,
  maxFloorRange,
  movePage,
  parseFloorLevel,
  togglePageColumn,
  toggleSubsystemPage,
  toggleSubsystemRow,
  validatePageNames,
  addPage,
  type SitePage,
} from './site-pages';

const floor = (name: string, id = name): SitePage => ({ id, name });
const names = (pages: readonly SitePage[]) => pages.map((item) => item.name);
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) =>
    floor(`${from + index}F`),
  );

describe('parseFloorLevel', () => {
  it('地下層為負數、地上層為正數，不分大小寫並忽略空白', () => {
    expect(parseFloorLevel('B3')).toBe(-3);
    expect(parseFloorLevel(' b1 ')).toBe(-1);
    expect(parseFloorLevel('12F')).toBe(12);
    expect(parseFloorLevel('2f')).toBe(2);
  });

  it('無法辨識高低的名稱回傳 undefined', () => {
    for (const name of ['RF', 'M1', 'PH', '0F', 'B0', '', '3樓'])
      expect(parseFloorLevel(name)).toBeUndefined();
  });
});

describe('expandFloorRange', () => {
  it('由低到高產生起訖之間的樓層並跳過 0 樓', () => {
    expect(expandFloorRange('B3', '2F')).toEqual({
      ok: true,
      names: ['B3', 'B2', 'B1', '1F', '2F'],
    });
  });

  it('起訖顛倒時結果相同，名稱正規化為大寫', () => {
    expect(expandFloorRange('2f', 'b3')).toEqual({
      ok: true,
      names: ['B3', 'B2', 'B1', '1F', '2F'],
    });
  });

  it('格式錯誤時回傳錯誤', () => {
    expect(expandFloorRange('RF', '3F').ok).toBe(false);
    expect(expandFloorRange('B1', '').ok).toBe(false);
  });

  it(`超過 ${maxFloorRange} 層時回傳錯誤`, () => {
    expect(expandFloorRange('1F', '200F').ok).toBe(true);
    expect(expandFloorRange('1F', '201F').ok).toBe(false);
  });
});

describe('insertFloors', () => {
  it('新樓層依高低插入既有可辨識的樓層之間', () => {
    const pages = [...range(3, 12), floor('RF')];
    const result = insertFloors(pages, [
      floor('B1'),
      floor('1F'),
      floor('13F'),
    ]);
    expect(names(result)).toEqual([
      'B1',
      '1F',
      ...names(range(3, 12)),
      '13F',
      'RF',
    ]);
  });

  it('無法辨識高低的既有樓層位置不變', () => {
    const pages = [floor('1F'), floor('M1'), floor('2F')];
    expect(names(insertFloors(pages, [floor('3F')]))).toEqual([
      '1F',
      'M1',
      '2F',
      '3F',
    ]);
  });
});

describe('addFloorRange', () => {
  it('批次新增 B3 到 2F 後排在 3F 之下，並略過已存在的名稱', () => {
    let next = 0;
    const result = addFloorRange(
      [floor('1F'), ...range(3, 12)],
      'B3',
      '2F',
      () => `new-${next++}`,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(names(result.pages)).toEqual([
      'B3',
      'B2',
      'B1',
      '1F',
      '2F',
      ...names(range(3, 12)),
    ]);
    expect(result.added).toBe(4);
    expect(result.pages[3]).toEqual(floor('1F'));
  });

  it('範圍無效時不新增', () => {
    const pages = range(3, 5);
    const result = addFloorRange(pages, 'X', '2F', () => 'id');
    expect(result.ok).toBe(false);
  });
});

describe('moveFloor', () => {
  it('往上移與往下移，邊界時不變', () => {
    const pages = [floor('1F'), floor('M1'), floor('2F')];
    expect(names(movePage(pages, 'M1', 1))).toEqual(['1F', '2F', 'M1']);
    expect(names(movePage(pages, 'M1', -1))).toEqual(['M1', '1F', '2F']);
    expect(movePage(pages, '2F', 1)).toBe(pages);
  });
});

describe('validateFloorNames', () => {
  it('空白名稱與忽略大小寫的重複名稱都會標示錯誤', () => {
    const errors = validatePageNames([
      floor(' ', 'a'),
      floor('B1', 'b'),
      floor('b1 ', 'c'),
      floor('2F', 'd'),
    ]);
    expect(errors).toEqual({
      a: '名稱不可空白',
      b: '名稱重複',
      c: '名稱重複',
    });
  });

  it('名稱合法時沒有錯誤', () => {
    expect(validatePageNames(range(1, 3))).toEqual({});
  });
});

describe('floorUsers', () => {
  it('列出配置該樓層的子系統（含未啟用的子系統）', () => {
    expect(
      pageUsers('B1', {
        parking: ['B2', 'B1'],
        lighting: ['B1', '1F'],
        water: [],
      }),
    ).toEqual(['parking', 'lighting']);
  });
});

describe('toggleFloorColumn', () => {
  const pages = [floor('B1'), floor('1F'), floor('2F')];

  it('部分已啟用子系統未勾選時全部勾選，未啟用的不變', () => {
    const result = togglePageColumn(
      { parking: ['B1'], lighting: ['1F'], water: [] },
      '1F',
      ['parking', 'lighting'],
      pages,
    );
    expect(result).toEqual({
      parking: ['B1', '1F'],
      lighting: ['1F'],
      water: [],
    });
  });

  it('已啟用子系統全部已勾選時全部取消', () => {
    const result = togglePageColumn(
      { parking: ['1F'], lighting: ['1F', '2F'], water: ['1F'] },
      '1F',
      ['parking', 'lighting'],
      pages,
    );
    expect(result).toEqual({ parking: [], lighting: ['2F'], water: ['1F'] });
  });
});

describe('toggleSubsystemRow', () => {
  const pages = [floor('B1'), floor('1F'), floor('2F')];

  it('未全選時全選，依案場樓層排序', () => {
    expect(toggleSubsystemRow({ parking: ['2F'] }, 'parking', pages)).toEqual({
      parking: ['B1', '1F', '2F'],
    });
  });

  it('已全選時全部取消', () => {
    expect(
      toggleSubsystemRow({ parking: ['B1', '1F', '2F'] }, 'parking', pages),
    ).toEqual({ parking: [] });
  });
});

describe('toggleSubsystemFloor', () => {
  it('勾選時依案場樓層排序，再點一次取消', () => {
    const pages = [floor('B1'), floor('1F'), floor('2F')];
    const checked = toggleSubsystemPage(
      { parking: ['2F'] },
      'parking',
      'B1',
      pages,
    );
    expect(checked).toEqual({ parking: ['B1', '2F'] });
    expect(toggleSubsystemPage(checked, 'parking', 'B1', pages)).toEqual({
      parking: ['2F'],
    });
  });
});

describe('setFloorBlock', () => {
  const pages = [floor('B1'), floor('1F'), floor('2F')];
  const current = { hvac: ['2F'], power: ['B1', '1F'], parking: ['B1'] };

  it('一次選取框內的所有頁面，依案場頁面排序，框外不變', () => {
    expect(
      setPageBlock(current, ['hvac', 'power'], ['1F', 'B1'], true, pages),
    ).toEqual({
      hvac: ['B1', '1F', '2F'],
      power: ['B1', '1F'],
      parking: ['B1'],
    });
  });

  it('一次取消框內的所有頁面，框外不變', () => {
    expect(
      setPageBlock(current, ['hvac', 'power'], ['1F', '2F'], false, pages),
    ).toEqual({ hvac: [], power: ['B1'], parking: ['B1'] });
  });
});

describe('selectAllWhenEmpty', () => {
  const pages = [floor('B1'), floor('1F')];

  it('沒有配置頁面時選取全部，其他子系統不變', () => {
    expect(selectAllWhenEmpty({ power: ['1F'] }, 'hvac', pages)).toEqual({
      power: ['1F'],
      hvac: ['B1', '1F'],
    });
  });

  it('已有配置時沿用', () => {
    const current = { hvac: ['1F'] };
    expect(selectAllWhenEmpty(current, 'hvac', pages)).toBe(current);
  });
});

describe('addPage', () => {
  it('去掉前後空白後加在最上方', () => {
    expect(addPage([floor('B1')], ' 2F ', undefined, () => 'x')).toEqual({
      ok: true,
      pages: [floor('B1'), floor('2F', 'x')],
    });
  });

  it('不分大小寫的重名不新增', () => {
    expect(addPage([floor('B1')], ' b1 ', 'board', () => 'x')).toEqual({
      ok: false,
      error: 'b1 已存在。',
    });
  });
});
