import { describe, expect, it } from 'vitest';
import {
  emptyAlarm,
  type Equipment,
  type EquipmentData,
  type Point,
} from '@/features/equipment';
import {
  addHole,
  addVertex,
  defaultLights,
  edgeKeys,
  labelPosition,
  newLight,
  planSize,
  removeHole,
  removeVertices,
  ringKeys,
  scaleLights,
  type AreaLight,
  type PlanSize,
  type VertexKey,
} from './lighting';
import {
  groupLights,
  equipmentOfLight,
  groupByEquipment,
  switchIdsOf,
  lightingDimmers,
  lightingSwitches,
  rawToKelvin,
  rawToPercent,
} from './lighting-controls';

import { lightTouches } from './box-touch';
import { amountOf, movePicks } from './light-transform';

const moveLight = (light: AreaLight, dx: number, dy: number, size: PlanSize) =>
  movePicks([light], [{ id: light.id }], dx, dy, size)[0] as AreaLight;
const moveVertices = (
  light: AreaLight,
  keys: readonly VertexKey[],
  dx: number,
  dy: number,
  size: PlanSize,
) => movePicks([light], [{ id: light.id, keys }], dx, dy, size)[0] as AreaLight;

const area: AreaLight = {
  id: 'L-01',
  name: '走廊',
  kind: 'area',
  switchId: '開關',
  points: [
    { x: 100, y: 100 },
    { x: 200, y: 100 },
    { x: 200, y: 200 },
  ],
};

describe('圖面比例', () => {
  it('換成較高的圖面時維持相對位置，換回後復原', () => {
    const tall = { width: 1515, height: 2160 };
    const [scaled] = scaleLights([area], planSize, tall);
    expect(scaled).toMatchObject({
      points: area.points.map(({ x, y }) => ({ x, y: y * 2 })),
    });
    expect(scaleLights([scaled], tall, planSize)).toEqual([area]);
  });

  it('移動範圍依實際圖面高度', () => {
    const moved = moveLight(area, 0, 5000, { width: 1515, height: 600 });
    expect(
      moved.kind === 'area' && Math.max(...moved.points.map(({ y }) => y)),
    ).toBe(600);
  });
});

describe('照明圖形', () => {
  it('移動區域時外框形狀不變，碰到圖面邊緣即停住', () => {
    const moved = moveLight(area, -500, 20, planSize);
    expect(moved).toEqual({
      ...area,
      points: [
        { x: 0, y: 120 },
        { x: 100, y: 120 },
        { x: 100, y: 220 },
      ],
    });
  });

  it('點、線、面都以選取的角點移動，其餘角點不動', () => {
    const point = moveVertices(area, ['0:0'], 10, 5, planSize);
    expect(point.points).toEqual([
      { x: 110, y: 105 },
      area.points[1],
      area.points[2],
    ]);
    const edge = moveVertices(area, edgeKeys(area, 0, 2), 10, 0, planSize);
    expect(edge.points).toEqual([
      { x: 110, y: 100 },
      area.points[1],
      { x: 210, y: 200 },
    ]);
  });

  it('選取的角點一起停在圖面邊緣，彼此距離不變', () => {
    const moved = moveVertices(area, ['0:0', '0:1'], -500, 0, planSize);
    expect(moved.points.slice(0, 2).map(({ x }) => x)).toEqual([0, 100]);
  });

  it('鎖定軸向時只沿該軸移動', () => {
    const drag = {
      operation: 'move',
      typed: '',
      center: { x: 0, y: 0 },
      from: { x: 0, y: 0 },
      at: { x: 30, y: 40 },
    } as const;
    expect(amountOf(drag)).toEqual([30, -40]);
    expect(amountOf({ ...drag, axis: 'x' })).toEqual([30, 0]);
    expect(amountOf({ ...drag, axis: 'y' })).toEqual([0, -40]);
  });

  it('可插入與刪除角點，輪廓至少保留三個角點', () => {
    const four = addVertex(area, 0);
    expect(four.points[1]).toEqual({ x: 150, y: 100 });
    expect(removeVertices(four, ['0:1'])).toEqual(area);
    expect(removeVertices(four, ['0:1', '0:2'])).toEqual(four);
    expect(removeVertices(area, ['0:0'])).toEqual(area);
  });

  it('挖空從區域中央開始，可單獨移動、調整角點與刪除', () => {
    const square: AreaLight = {
      ...area,
      points: [
        { x: 100, y: 100 },
        { x: 300, y: 100 },
        { x: 300, y: 300 },
        { x: 100, y: 300 },
      ],
    };
    const hollow = addHole(square);
    expect(hollow.points).toEqual(square.points);
    expect(hollow.holes).toEqual([
      [
        { x: 150, y: 150 },
        { x: 250, y: 150 },
        { x: 250, y: 250 },
        { x: 150, y: 250 },
      ],
    ]);
    const moved = moveVertices(hollow, ringKeys(hollow, 1), 10, 0, planSize);
    expect(moved.points).toEqual(square.points);
    expect(moved.holes?.[0][0]).toEqual({ x: 160, y: 150 });
    expect(removeVertices(hollow, ringKeys(hollow, 1)).holes).toEqual([]);
    expect(addVertex(hollow, 0, 1).holes?.[0]).toHaveLength(5);
    // 編號放在外框與空洞之間，不落在空洞裡
    expect(labelPosition(hollow).y).toBeLessThan(150);
    expect(removeHole(hollow, 0).holes).toEqual([]);
  });

  it('移動中空區域時空洞一起移動', () => {
    const hollow = { ...area, holes: [[{ x: 150, y: 120 }]] };
    expect(moveLight(hollow, 10, 5, planSize)).toMatchObject({
      holes: [[{ x: 160, y: 125 }]],
    });
  });

  it('新增的燈使用下一個未用編號', () => {
    expect(newLight('point', '開關', [area], planSize).id).toBe('L-02');
    expect(newLight('area', '開關', [], planSize)).toMatchObject({
      id: 'L-01',
      switchId: '開關',
    });
  });
});

function point(id: string, extra: Partial<Point>): Point {
  return {
    id,
    addressId: 'a',
    equipmentId: 'l-3f',
    pointName: id,
    writable: true,
    decode: { kind: 'bit' },
    offText: '關',
    onText: '開',
    unit: '',
    alarm: emptyAlarm,
    ...extra,
  };
}
const codes = (...values: string[]) => ({
  kind: 'codeMap' as const,
  codes: values.map((code) => ({ code, text: code })),
});
const data: EquipmentData = {
  modules: [{ id: 'm', connectionId: 'c', name: 'M', unitId: 1, online: true }],
  addresses: [{ id: 'a', moduleId: 'm', area: 'coil', offset: 0, note: '' }],
  equipment: [
    { id: 'l-3f', name: '公共照明', subsystemId: 'lighting', pageId: '3F' },
    { id: 'l-4f', name: '4F 照明', subsystemId: 'lighting', pageId: '4F' },
    { id: 'fan', name: '風機', subsystemId: 'ventilation', pageId: '3F' },
  ],
  points: [
    point('開關', { feedbackPointId: '狀態' }),
    point('狀態', { writable: false }),
    point('代碼開關', { decode: codes('0', '255') }),
    point('情境', { decode: codes('1', '2', '3') }),
    point('按鈕', { pulse: true }),
    point('4F 開關', { equipmentId: 'l-4f' }),
    point('風機啟停', { equipmentId: 'fan' }),
  ],
};

describe('調光', () => {
  const dimmerData = (
    lighting: Equipment['lighting'],
    points: Point[],
  ): EquipmentData => ({
    ...data,
    equipment: [
      {
        id: 'l-3f',
        name: '公共照明',
        subsystemId: 'lighting',
        pageId: '3F',
        lighting,
      },
    ],
    points,
  });
  const level = point('亮度', {
    decode: { kind: 'number' } as Point['decode'],
    unit: '%',
  });

  it('無段調光取設備綁定的點位，讀值為目前亮度，範圍取設定', () => {
    const rows = lightingDimmers(
      dimmerData(
        { dimmer: { mode: 'stepless', pointId: '亮度', min: 10, max: 90 } },
        [
          level,
          point('其他', { decode: { kind: 'number' } as Point['decode'] }),
        ],
      ),
      '3F',
      { 亮度: 40 },
    );
    expect(rows).toEqual([
      {
        id: '亮度',
        name: '亮度',
        equipmentId: 'l-3f',
        equipment: '公共照明',
        kind: 'stepless',
        value: 40,
        unit: '%',
        min: 10,
        max: 90,
        steps: [],
        online: true,
      },
    ]);
  });

  it('按鍵調光列出設定的檔位，目前檔位取讀值', () => {
    const steps = [
      { value: 0, text: '關' },
      { value: 50, text: '中' },
      { value: 100, text: '亮' },
    ];
    const [row] = lightingDimmers(
      dimmerData({ dimmer: { mode: 'steps', pointId: '亮度', steps } }, [
        level,
      ]),
      '3F',
      { 亮度: 50 },
    );
    expect(row).toMatchObject({
      kind: 'steps',
      value: 50,
      steps: [
        { code: 0, text: '關' },
        { code: 50, text: '中' },
        { code: 100, text: '亮' },
      ],
    });
  });

  it('沒有綁定調光、綁定的點位不存在或在其他樓層，都不列出', () => {
    expect(lightingDimmers(data, '3F', {})).toEqual([]);
    expect(
      lightingDimmers(
        dimmerData(
          { dimmer: { mode: 'stepless', pointId: '不存在', min: 0, max: 100 } },
          [level],
        ),
        '3F',
        {},
      ),
    ).toEqual([]);
    expect(
      lightingDimmers(
        dimmerData(
          { dimmer: { mode: 'stepless', pointId: '亮度', min: 0, max: 100 } },
          [level],
        ),
        '4F',
        {},
      ),
    ).toEqual([]);
  });
});

describe('照明功能綁定', () => {
  const equipmentOf = (extra: Partial<Equipment>): EquipmentData => ({
    ...data,
    equipment: [
      {
        id: 'l-3f',
        name: '公共照明',
        subsystemId: 'lighting',
        pageId: '3F',
        ...extra,
      },
    ],
    points: [
      point('控制', {}),
      point('另一個控制', {}),
      point('狀態', { writable: false }),
    ],
  });

  it('只綁開關控制：同一點位當控制與狀態', () => {
    const rows = lightingSwitches(
      equipmentOf({ lighting: { switchPointId: '控制' } }),
      '3F',
      { 控制: 1, 狀態: 0 },
    );
    expect(rows).toEqual([
      {
        id: '控制',
        name: '控制',
        equipmentId: 'l-3f',
        equipment: '公共照明',
        on: true,
        online: true,
        controllable: true,
        statusOnly: false,
        separateStatus: false,
      },
    ]);
  });

  it('只綁開關控制時沒有分開的狀態，開關本身就是狀態；有狀態點位時才分開', () => {
    const only = lightingSwitches(
      equipmentOf({ lighting: { switchPointId: '控制' } }),
      '3F',
      {},
    );
    expect(only[0].separateStatus).toBe(false);
    const both = lightingSwitches(
      equipmentOf({ runPointId: '狀態', lighting: { switchPointId: '控制' } }),
      '3F',
      {},
    );
    expect(both[0].separateStatus).toBe(true);
  });

  it('開關控制與狀態顯示各自綁定：亮滅看狀態，操作送控制點位', () => {
    const [row] = lightingSwitches(
      equipmentOf({ runPointId: '狀態', lighting: { switchPointId: '控制' } }),
      '3F',
      { 控制: 0, 狀態: 1 },
    );
    expect(row).toMatchObject({
      id: '控制',
      on: true,
      controllable: true,
      statusOnly: false,
      separateStatus: true,
    });
  });

  it('只綁狀態顯示：只顯示，不能操作', () => {
    const [row] = lightingSwitches(
      equipmentOf({ runPointId: '狀態', lighting: {} }),
      '3F',
      { 狀態: 1 },
    );
    expect(row).toMatchObject({
      id: '狀態',
      on: true,
      controllable: false,
      statusOnly: true,
      separateStatus: false,
    });
  });

  it('已設定照明功能時不再自動推算：沒綁開關也沒綁狀態就沒有開關列', () => {
    expect(lightingSwitches(equipmentOf({ lighting: {} }), '3F', {})).toEqual(
      [],
    );
  });
});

describe('圖面範圍與設備互相對照', () => {
  const sw = (id: string, equipmentId: string, equipment: string) =>
    ({ id, equipmentId, equipment }) as never;
  const switches = [
    sw('s1', 'A', '111'),
    sw('s2', 'A', '111'),
    sw('s3', 'B', '222'),
  ];

  it('燈具對應到它的開關所屬的設備，開關已移除的對應不到', () => {
    expect(
      equipmentOfLight({ ...area, switchId: 's3' }, switches)?.equipmentId,
    ).toBe('B');
    expect(
      equipmentOfLight({ ...area, switchId: '已刪除' }, switches),
    ).toBeUndefined();
  });

  it('一台設備的所有開關識別碼；沒有選設備時為空', () => {
    expect(switchIdsOf('A', switches)).toEqual(['s1', 's2']);
    expect(switchIdsOf('C', switches)).toEqual([]);
    expect(switchIdsOf(undefined, switches)).toEqual([]);
  });
});

describe('同一設備同一張卡片', () => {
  const sw = (id: string, equipmentId: string) =>
    ({ id, equipmentId, equipment: equipmentId }) as never;

  it('開關與調光依設備歸成一組，順序依設備第一次出現', () => {
    const groups = groupByEquipment(
      [sw('s1', 'A'), sw('s2', 'B')],
      [sw('d2', 'B'), sw('d3', 'C')],
    );
    expect(
      groups.map((g) => [g.equipmentId, g.switches.length, g.dimmers.length]),
    ).toEqual([
      ['A', 1, 0],
      ['B', 1, 1],
      ['C', 0, 1],
    ]);
  });
});

describe('照明開關', () => {
  it('只列本樓層照明設備中可開關的控制點位，開關狀態取自實際值', () => {
    const switches = lightingSwitches(data, '3F', { 狀態: 1, 代碼開關: '0' });
    expect(switches).toEqual([
      {
        id: '開關',
        name: '開關',
        equipmentId: 'l-3f',
        equipment: '公共照明',
        on: true,
        online: true,
        controllable: true,
        statusOnly: false,
        separateStatus: true,
      },
      {
        id: '代碼開關',
        name: '代碼開關',
        equipmentId: 'l-3f',
        equipment: '公共照明',
        on: false,
        online: true,
        controllable: true,
        statusOnly: false,
        separateStatus: false,
      },
    ]);
  });

  const only = (equipment: Equipment, points: Point[]) =>
    lightingSwitches(
      {
        ...data,
        equipment: [equipment],
        points,
      },
      '3F',
      { 控制: 0, 狀態: 1, 設備狀態: 1 },
    );
  const lamp: Equipment = {
    id: 'l-3f',
    name: '公共照明',
    subsystemId: 'lighting',
    pageId: '3F',
  };

  it('沒有實際值時取設備的狀態點位，操作的仍是控制點位', () => {
    const [row] = only({ ...lamp, runPointId: '設備狀態' }, [
      point('控制', {}),
      point('設備狀態', { writable: false }),
    ]);
    expect(row).toMatchObject({ id: '控制', on: true, controllable: true });
  });

  it('控制點位與唯讀狀態點位各自設定時，狀態取唯讀點位，不必另選實際值', () => {
    const [row] = only(lamp, [
      point('控制', {}),
      point('狀態', { writable: false }),
    ]);
    expect(row).toMatchObject({ id: '控制', on: true, controllable: true });
  });

  it('實際值優先於設備的狀態點位；兩者都沒有時用控制點位自己的讀值', () => {
    const [byFeedback] = only({ ...lamp, runPointId: '設備狀態' }, [
      point('控制', { feedbackPointId: '狀態' }),
      point('狀態', { writable: false }),
      point('設備狀態', { writable: false }),
    ]);
    expect(byFeedback.on).toBe(true);
    const [own] = only(lamp, [point('控制', {})]);
    expect(own).toMatchObject({ id: '控制', on: false, controllable: true });
  });

  it('只有狀態點位的設備仍列出，但不能操作', () => {
    const rows = only({ ...lamp, runPointId: '狀態' }, [
      point('狀態', { writable: false }),
    ]);
    expect(rows).toEqual([
      {
        id: '狀態',
        name: '狀態',
        equipmentId: 'l-3f',
        equipment: '公共照明',
        on: true,
        online: true,
        controllable: false,
        statusOnly: true,
        separateStatus: false,
      },
    ]);
  });

  it('只有一個唯讀狀態點位時也列出，不需要設備的狀態點位', () => {
    const [row] = only(lamp, [point('狀態', { writable: false })]);
    expect(row).toMatchObject({ id: '狀態', on: true, statusOnly: true });
  });

  it('只有數值的唯讀點位不當作開關狀態，設備不列出', () => {
    expect(
      only(lamp, [
        point('溫度', {
          writable: false,
          decode: { kind: 'number' } as Point['decode'],
        }),
      ]),
    ).toEqual([]);
  });

  it('每個開關底下列出多個燈具，開關已移除的另列', () => {
    const switches = lightingSwitches(data, '3F', {});
    const second = { ...area, id: 'L-02' };
    const orphan = { ...area, id: 'L-03', switchId: '已刪除' };
    const result = groupLights(switches, [area, second, orphan]);
    expect(result.groups.map(({ lights }) => lights)).toEqual([
      [area, second],
      [],
    ]);
    expect(result.orphans).toEqual([orphan]);
  });

  it('沒有照明開關的樓層不帶入示範燈具', () => {
    expect(defaultLights([])).toEqual([]);
    const switches = lightingSwitches(data, '3F', {});
    expect(defaultLights(switches)[0].switchId).toBe('開關');
  });
});

describe('色溫的寫入值與色溫對應', () => {
  const stepless = {
    id: 'c',
    name: '色溫',
    equipmentId: 'e',
    equipment: '111',
    kind: 'stepless' as const,
    value: 50,
    unit: '',
    min: 0,
    max: 100,
    steps: [],
    kelvin: { min: 2700, max: 6500 },
    online: true,
  };

  it('無段：寫入值範圍線性對應色溫範圍', () => {
    expect(rawToKelvin(stepless, 0)).toBe(2700);
    expect(rawToKelvin(stepless, 50)).toBe(4600);
    expect(rawToKelvin(stepless, 100)).toBe(6500);
  });

  it('不是色溫功能時原值回傳', () => {
    const dimmer = { ...stepless, kelvin: undefined };
    expect(rawToKelvin(dimmer, 30)).toBe(30);
  });
});

describe('調光的寫入值與亮度百分比', () => {
  const dimmer = {
    id: 'd',
    name: '調光',
    equipmentId: 'e',
    equipment: '111',
    kind: 'stepless' as const,
    value: 0,
    unit: '%',
    min: 0,
    max: 255,
    steps: [],
    online: true,
  };

  it('寫入值範圍不是 0–100 時依範圍換算成百分比', () => {
    expect(rawToPercent(dimmer, 0)).toBe(0);
    expect(rawToPercent(dimmer, 128)).toBe(50);
    expect(rawToPercent(dimmer, 255)).toBe(100);
    expect(rawToPercent({ ...dimmer, min: 10, max: 110 }, 60)).toBe(50);
  });

  it('超出範圍取端點，範圍相同時為 0', () => {
    expect(rawToPercent(dimmer, 999)).toBe(100);
    expect(rawToPercent(dimmer, -5)).toBe(0);
    expect(rawToPercent({ ...dimmer, max: 0 }, 5)).toBe(0);
  });
});

it('框選碰到區域即選取，整個框在挖空範圍內時不選取', () => {
  const box = (left: number, top: number) => ({
    left,
    top,
    right: left + 10,
    bottom: top + 10,
  });
  const square = (from: number, to: number) => [
    { x: from, y: from },
    { x: to, y: from },
    { x: to, y: to },
    { x: from, y: to },
  ];
  const ring: AreaLight = {
    ...area,
    points: square(100, 300),
    holes: [square(150, 250)],
  };
  expect(lightTouches(ring, box(110, 110))).toBe(true);
  expect(lightTouches(ring, box(195, 195))).toBe(false);
  expect(lightTouches(ring, box(145, 200))).toBe(true);
  expect(lightTouches(ring, box(80, 80))).toBe(false);
});
