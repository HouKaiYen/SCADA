import { describe, expect, it } from 'vitest';
import {
  emptyAlarm,
  type EquipmentData,
  type Point,
} from '@/features/equipment';
import {
  addHole,
  addVertex,
  alongAxis,
  defaultLights,
  edgeKeys,
  groupLights,
  labelPosition,
  lightingSwitches,
  moveLight,
  moveVertices,
  newLight,
  planSize,
  removeHole,
  removeVertices,
  ringKeys,
  scaleLights,
  type AreaLight,
} from './lighting';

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
    expect(alongAxis(30, 40, undefined)).toEqual([30, 40]);
    expect(alongAxis(30, 40, 'x')).toEqual([30, 0]);
    expect(alongAxis(30, 40, 'y')).toEqual([0, 40]);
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

describe('照明開關', () => {
  it('只列本樓層照明設備中可開關的控制點位，開關狀態取自實際值', () => {
    const switches = lightingSwitches(data, '3F', { 狀態: 1, 代碼開關: '0' });
    expect(switches).toEqual([
      {
        id: '開關',
        name: '開關',
        equipment: '公共照明',
        on: true,
        online: true,
      },
      {
        id: '代碼開關',
        name: '代碼開關',
        equipment: '公共照明',
        on: false,
        online: true,
      },
    ]);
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
