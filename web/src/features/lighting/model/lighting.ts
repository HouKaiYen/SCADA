/** 圖面座標，單位為原圖像素 */
export type Position = { readonly x: number; readonly y: number };

export type Ring = readonly Position[];

type LightBase = {
  readonly id: string;
  readonly name: string;
  /** 所屬開關（控制點位 id）；一個開關底下可有多個區域與點燈 */
  readonly switchId: string;
};

export type PointLight = LightBase & { readonly kind: 'point' } & Position;

export type AreaLight = LightBase & {
  readonly kind: 'area';
  readonly points: Ring;
  /** 挖空的範圍，例如中庭或電梯井 */
  readonly holes?: readonly Ring[];
};

export type Light = PointLight | AreaLight;

export type LightingSwitch = {
  readonly id: string;
  readonly name: string;
  /** 所屬設備；同一設備的開關與調光顯示在同一張卡片 */
  readonly equipmentId: string;
  readonly equipment: string;
  /** 亮或滅：取自狀態點位 */
  readonly on: boolean;
  /** 狀態點位讀得到 */
  readonly online: boolean;
  /** 可操作：有控制點位且控制點位在線；只有狀態點位的開關不能操作 */
  readonly controllable: boolean;
  /** 設備沒有控制點位，只顯示狀態 */
  readonly statusOnly: boolean;
  /** 目前帳號沒有控制權限 */
  readonly locked?: boolean;
  /** 有另外的狀態點位；只綁開關控制時開關本身就是狀態，不另外顯示狀態圖示 */
  readonly separateStatus: boolean;
};

export type PlanSize = { readonly width: number; readonly height: number };

/** 保存燈具時的圖面大小；圖面比例不同時垂直換算，換圖後維持相對位置 */
export const planSize: PlanSize = { width: 1515, height: 1080 };

export const pointLightRadius = 21;

export const clamp = (value: number, min: number, max: number) =>
  Math.round(Math.min(max, Math.max(min, value)));

/** 外接框的中心與範圍。 */
export function bounds(ring: Ring) {
  const xs = ring.map(({ x }) => x);
  const ys = ring.map(({ y }) => y);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  return {
    left,
    right,
    top,
    bottom,
    x: (left + right) / 2,
    y: (top + bottom) / 2,
  };
}

/** 依圖面高度換算垂直座標。 */
export function scaleLights(
  lights: readonly Light[],
  from: PlanSize,
  to: PlanSize,
): Light[] {
  const scale = to.height / from.height;
  const ring = (points: Ring) =>
    points.map(({ x, y }) => ({ x, y: y * scale }));
  return lights.map((light) =>
    light.kind === 'point'
      ? { ...light, y: light.y * scale }
      : {
          ...light,
          points: ring(light.points),
          ...(light.holes && { holes: light.holes.map(ring) }),
        },
  );
}

/** 區域的所有輪廓：0 為外框，1 起為挖空。 */
export const ringsOf = ({ points, holes = [] }: AreaLight): readonly Ring[] => [
  points,
  ...holes,
];

/** 角點識別「輪廓:順序」；線為兩端角點，面為輪廓的所有角點。 */
export type VertexKey = `${number}:${number}`;

export const ringKeys = (light: AreaLight, ring: number): VertexKey[] =>
  ringsOf(light)[ring].map((_, index): VertexKey => `${ring}:${index}`);

export const edgeKeys = (
  light: AreaLight,
  ring: number,
  index: number,
): VertexKey[] => [
  `${ring}:${index}`,
  `${ring}:${(index + 1) % ringsOf(light)[ring].length}`,
];

export function mapRings(
  light: AreaLight,
  change: (points: Ring, ring: number) => Ring,
): AreaLight {
  const [points, ...holes] = ringsOf(light).map(change);
  return { ...light, points, ...(light.holes && { holes }) };
}

export type Axis = 'x' | 'y';

/** 角點 index 與下一個角點之間的中點。 */
export function midpoint(points: Ring, index: number): Position {
  const from = points[index];
  const to = points[(index + 1) % points.length];
  return {
    x: Math.round((from.x + to.x) / 2),
    y: Math.round((from.y + to.y) / 2),
  };
}

/** 在角點 index 之後插入中點。 */
export const addVertex = (
  light: AreaLight,
  index: number,
  ring = 0,
): AreaLight =>
  mapRings(light, (points, order) =>
    order === ring
      ? [
          ...points.slice(0, index + 1),
          midpoint(points, index),
          ...points.slice(index + 1),
        ]
      : points,
  );

/** 刪除選取的角點；剩不到三點的輪廓維持不變，整個空洞都選取時取消挖空。 */
export function removeVertices(
  light: AreaLight,
  keys: readonly VertexKey[],
): AreaLight {
  const next = mapRings(light, (points, ring) => {
    const rest = points.filter(
      (_, index) => !keys.includes(`${ring}:${index}`),
    );
    return rest.length >= 3 || (ring > 0 && !rest.length) ? rest : points;
  });
  return next.holes
    ? { ...next, holes: next.holes.filter((hole) => hole.length) }
    : next;
}

/** 在區域中央挖空：外框縮小的形狀，第二個起更小以便分開擺放。 */
export function addHole(light: AreaLight): AreaLight {
  const holes = light.holes ?? [];
  const scale = holes.length ? 0.25 : 0.5;
  const center = bounds(light.points);
  const hole = light.points.map(({ x, y }) => ({
    x: Math.round(center.x + (x - center.x) * scale),
    y: Math.round(center.y + (y - center.y) * scale),
  }));
  return { ...light, holes: [...holes, hole] };
}

export const removeHole = (light: AreaLight, hole: number): AreaLight => ({
  ...light,
  holes: light.holes?.filter((_, order) => order !== hole),
});

/** 標示文字的位置：區域為外接框中央，有挖空時放在外框與空洞之間。 */
export function labelPosition(light: Light): Position {
  if (light.kind === 'point')
    return { x: light.x, y: light.y + pointLightRadius + 28 };
  const outer = bounds(light.points);
  if (!light.holes?.length) return { x: outer.x, y: outer.y + 8 };
  const holeTop = Math.min(...light.holes.map((hole) => bounds(hole).top));
  return { x: outer.x, y: (outer.top + Math.max(outer.top, holeTop)) / 2 + 8 };
}

/** 尚未使用的燈具編號。 */
export function nextLightId(existing: readonly Light[]) {
  let number = 1;
  const idOf = () => `L-${String(number).padStart(2, '0')}`;
  while (existing.some(({ id }) => id === idOf())) number++;
  return idOf();
}

export function newLight(
  kind: Light['kind'],
  switchId: string,
  existing: readonly Light[],
  size: PlanSize,
): Light {
  const id = nextLightId(existing);
  const x = Math.round(size.width / 2);
  const y = Math.round(size.height / 2);
  return kind === 'point'
    ? { id, name: '新點燈', kind, switchId, x, y }
    : {
        id,
        name: '新區域照明',
        kind,
        switchId,
        points: [
          { x: x - 100, y: y - 60 },
          { x: x + 100, y: y - 60 },
          { x: x + 100, y: y + 60 },
          { x: x - 100, y: y + 60 },
        ],
      };
}

/** 示範燈具，依序指定給本樓層的開關；沒有開關的樓層為空白。 */
export function defaultLights(switches: readonly LightingSwitch[]): Light[] {
  if (!switches.length) return [];
  const first = switches[0].id;
  const second = (switches[1] ?? switches[0]).id;
  return [
    {
      id: 'L-01',
      name: '梯廳主照明',
      kind: 'area',
      switchId: first,
      points: [
        { x: 430, y: 361 },
        { x: 638, y: 361 },
        { x: 638, y: 465 },
        { x: 430, y: 465 },
      ],
    },
    {
      id: 'L-02',
      name: '梯廳入口筒燈',
      kind: 'point',
      switchId: first,
      x: 700,
      y: 415,
    },
    {
      id: 'L-03',
      name: '走廊照明',
      kind: 'area',
      switchId: second,
      points: [
        { x: 430, y: 574 },
        { x: 1119, y: 574 },
        { x: 1119, y: 647 },
        { x: 833, y: 647 },
        { x: 833, y: 623 },
        { x: 430, y: 623 },
      ],
    },
    {
      id: 'L-04',
      name: '設備間工作燈',
      kind: 'point',
      switchId: second,
      x: 1030,
      y: 426,
    },
  ];
}
