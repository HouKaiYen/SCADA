import {
  canSwitch,
  type ColorTempConfig,
  type ControlPermission,
  type EquipmentData,
  type Point,
  simValue,
  type LiveReadings,
  pointOnline,
} from '@/features/equipment';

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

/** 可顯示亮或滅的點位：數位位元或代碼對照，不含數值。 */
const isStatusPoint = ({ decode }: Point) =>
  decode.kind === 'bit' ||
  decode.kind === 'registerBit' ||
  decode.kind === 'codeMap';

export type PlanSize = { readonly width: number; readonly height: number };
/** 保存燈具時的圖面大小；圖面比例不同時垂直換算，換圖後維持相對位置 */
export const planSize: PlanSize = { width: 1515, height: 1080 };
export const pointLightRadius = 21;

const clamp = (value: number, min: number, max: number) =>
  Math.round(Math.min(max, Math.max(min, value)));

const inside = (
  { x, y }: Position,
  margin: number,
  size: PlanSize,
): Position => ({
  x: clamp(x, margin, size.width - margin),
  y: clamp(y, margin, size.height - margin),
});

const shift = (ring: Ring, dx: number, dy: number): Ring =>
  ring.map(({ x, y }) => ({ x: x + dx, y: y + dy }));

/** 外接框的中心與範圍。 */
function bounds(ring: Ring) {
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

/** 移動時不超出圖面的位移。 */
function limitStep(ring: Ring, dx: number, dy: number, size: PlanSize) {
  const { left, right, top, bottom } = bounds(ring);
  return [
    clamp(dx, -left, size.width - right),
    clamp(dy, -top, size.height - bottom),
  ] as const;
}

/** 移動整盞燈；區域保持形狀，不超出圖面。 */
export function moveLight(
  light: Light,
  dx: number,
  dy: number,
  size: PlanSize,
): Light {
  if (light.kind === 'point')
    return {
      ...light,
      ...inside({ x: light.x + dx, y: light.y + dy }, pointLightRadius, size),
    };
  const [stepX, stepY] = limitStep(light.points, dx, dy, size);
  return {
    ...light,
    points: shift(light.points, stepX, stepY),
    ...(light.holes && {
      holes: light.holes.map((hole) => shift(hole, stepX, stepY)),
    }),
  };
}

/** 燈具佔用的範圍，以角點表示。 */
const outline = (light: Light): Ring =>
  light.kind === 'area'
    ? light.points
    : [-pointLightRadius, pointLightRadius].map((offset) => ({
        x: light.x + offset,
        y: light.y + offset,
      }));

/** 一起移動多個燈具：保持相對位置，任何一個都不超出圖面。 */
export function moveLights(
  lights: readonly Light[],
  dx: number,
  dy: number,
  size: PlanSize,
): Light[] {
  if (!lights.length) return [];
  const [stepX, stepY] = limitStep(lights.flatMap(outline), dx, dy, size);
  return lights.map((light) => moveLight(light, stepX, stepY, size));
}

export type Box = {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
};

/** 完全在框內的燈具；點燈以中心判斷。 */
export const lightsInBox = (lights: readonly Light[], box: Box) =>
  lights.filter((light) =>
    (light.kind === 'area' ? light.points : [light]).every(
      ({ x, y }) =>
        x >= box.left && x <= box.right && y >= box.top && y <= box.bottom,
    ),
  );

/** 以 changed 取代同編號的燈具。 */
export const replaceLights = (
  lights: readonly Light[],
  changed: readonly Light[],
) => lights.map((light) => changed.find(({ id }) => id === light.id) ?? light);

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

const pickedPoints = (light: AreaLight, keys: readonly VertexKey[]): Ring =>
  ringsOf(light).flatMap((points, ring) =>
    points.filter((_, index) => keys.includes(`${ring}:${index}`)),
  );

function mapRings(
  light: AreaLight,
  change: (points: Ring, ring: number) => Ring,
): AreaLight {
  const [points, ...holes] = ringsOf(light).map(change);
  return { ...light, points, ...(light.holes && { holes }) };
}

export type Axis = 'x' | 'y';

export const alongAxis = (
  dx: number,
  dy: number,
  axis: Axis | undefined,
): [number, number] => [axis === 'y' ? 0 : dx, axis === 'x' ? 0 : dy];

/** 移動選取的角點，彼此距離不變且不超出圖面。 */
export function moveVertices(
  light: AreaLight,
  keys: readonly VertexKey[],
  dx: number,
  dy: number,
  size: PlanSize,
): AreaLight {
  const picked = pickedPoints(light, keys);
  if (!picked.length) return light;
  const [stepX, stepY] = limitStep(picked, dx, dy, size);
  return mapRings(light, (points, ring) =>
    points.map((point, index) =>
      keys.includes(`${ring}:${index}`)
        ? { x: point.x + stepX, y: point.y + stepY }
        : point,
    ),
  );
}

/** 選取範圍的中心；沒有選取角點時為全部選取的燈具。 */
export function selectionCenter(
  lights: readonly Light[],
  keys: readonly VertexKey[],
): Position {
  const [light] = lights;
  const picked = light?.kind === 'area' ? pickedPoints(light, keys) : [];
  const { x, y } = bounds(picked.length ? picked : lights.flatMap(outline));
  return { x, y };
}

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

export function newLight(
  kind: Light['kind'],
  switchId: string,
  existing: readonly Light[],
  size: PlanSize,
): Light {
  let number = 1;
  const idOf = () => `L-${String(number).padStart(2, '0')}`;
  while (existing.some(({ id }) => id === idOf())) number++;
  const id = idOf();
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

function isOn(source: Point, live: LiveReadings) {
  const value = simValue(source, {}, live);
  return source.decode.kind === 'codeMap'
    ? String(value) !== source.decode.codes[0]?.code
    : Number(value) === 1;
}

/**
 * 「設備與點位」中本樓層照明設備的開關列。
 * - 每個可控制的點位一列；亮或滅依序取該點位的「實際值」、設備的「狀態點位」，都沒有時取控制點位自己的讀值。
 * - 設備只有狀態點位、沒有控制點位時，仍列出一列（不能操作），燈具範圍可掛在它底下。
 */
export function lightingSwitches(
  data: EquipmentData,
  pageId: string,
  live: LiveReadings,
  online: Online = pointOnline,
): LightingSwitch[] {
  return data.equipment
    .filter((item) => item.subsystemId === 'lighting' && item.pageId === pageId)
    .flatMap((equipment) => {
      const own = data.points.filter(
        (point) => point.equipmentId === equipment.id,
      );
      const set = own.find(({ id }) => id === equipment.runPointId);
      // 唯讀的開關狀態點位（綁定為「狀態顯示」）；只有一個開關時，沒有指定實際值也以它為狀態
      const readOnly = own.find(
        (point) => !point.writable && isStatusPoint(point),
      );
      const row = (
        point: Point,
        status: Point,
        controllable: boolean,
        statusOnly = false,
      ) => ({
        id: point.id,
        name: point.pointName || '（未命名）',
        equipmentId: equipment.id,
        equipment: equipment.name,
        on: isOn(status, live),
        online: online(status, data),
        controllable,
        statusOnly,
        separateStatus: status.id !== point.id,
      });
      // 已設定照明功能：開關控制取綁定的點位，狀態顯示取設備的狀態點位，不再推算
      if (equipment.lighting) {
        const control = own.find(
          ({ id }) => id === equipment.lighting?.switchPointId,
        );
        if (control)
          return [row(control, set ?? control, online(control, data))];
        return set ? [row(set, set, false, true)] : [];
      }
      const controls = own.filter(canSwitch);
      if (controls.length === 0) {
        const status = set ?? readOnly;
        return status ? [row(status, status, false, true)] : [];
      }
      return controls.map((point) => {
        const status =
          own.find(({ id }) => id === point.feedbackPointId) ??
          set ??
          (controls.length === 1 ? readOnly : undefined) ??
          point;
        return row(point, status, online(point, data));
      });
    });
}

export type LightingDimmer = {
  /** 沒有控制權限：只顯示目前的值 */
  /** 目前帳號沒有控制權限 */
  readonly locked?: boolean;
  readonly id: string;
  readonly name: string;
  readonly equipmentId: string;
  readonly equipment: string;
  /** 無段為滑桿，按鍵為幾個檔位按鈕 */
  readonly kind: 'stepless' | 'steps';
  /** 目前亮度（無段）或目前檔位的代碼（按鍵） */
  readonly value: number;
  readonly unit: string;
  /** 無段調光的範圍 */
  readonly min: number;
  readonly max: number;
  readonly steps: readonly {
    readonly code: number;
    readonly text: string;
    /** 色溫的檔位對應的色溫（K） */
    readonly kelvin?: number;
  }[];
  /** 色溫的無段範圍：最小寫入值對應 min（K），最大寫入值對應 max（K） */
  readonly kelvin?: { readonly min: number; readonly max: number };
  readonly online: boolean;
};

/** 調光的寫入值換成亮度百分比：最小寫入值是 0%、最大寫入值是 100%，寫入值範圍不一定是 0–100。 */
export function rawToPercent(item: LightingDimmer, raw: number) {
  const { min, max } = item;
  if (max === min) return 0;
  return Math.round(Math.min(1, Math.max(0, (raw - min) / (max - min))) * 100);
}

/** 色溫的寫入值換成色溫（K），線性對應；不是色溫功能時回傳原值。 */
export function rawToKelvin(item: LightingDimmer, raw: number) {
  const { kelvin, min, max } = item;
  if (!kelvin || max === min) return raw;
  const ratio = Math.min(1, Math.max(0, (raw - min) / (max - min)));
  return Math.round(kelvin.min + ratio * (kelvin.max - kelvin.min));
}

/** 點位是否在線上；預覽用模擬值決定。 */
type Online = (point: Point, data: EquipmentData) => boolean;

type FunctionConfig =
  | NonNullable<
      NonNullable<EquipmentData['equipment'][number]['lighting']>['dimmer']
    >
  | ColorTempConfig;

/** 本樓層照明設備綁定的數值功能（調光或色溫）：無段為滑桿，按鍵為幾個檔位。 */
function lightingFunctions(
  data: EquipmentData,
  pageId: string,
  live: LiveReadings,
  online: Online,
  pick: (
    equipment: EquipmentData['equipment'][number],
  ) => FunctionConfig | undefined,
  fallback: { min: number; max: number },
): LightingDimmer[] {
  return data.equipment
    .filter((item) => item.subsystemId === 'lighting' && item.pageId === pageId)
    .flatMap((equipment) => {
      const config = pick(equipment);
      const point = data.points.find(
        ({ id, equipmentId }) =>
          id === config?.pointId && equipmentId === equipment.id,
      );
      if (!config || !point) return [];
      return [
        {
          id: point.id,
          name: point.pointName || '（未命名）',
          equipmentId: equipment.id,
          equipment: equipment.name,
          kind: config.mode,
          value: Number(simValue(point, {}, live)) || 0,
          unit: point.unit,
          min: config.mode === 'stepless' ? config.min : fallback.min,
          max: config.mode === 'stepless' ? config.max : fallback.max,
          ...('kelvinMin' in config && {
            kelvin: { min: config.kelvinMin, max: config.kelvinMax },
          }),
          steps:
            config.mode === 'steps'
              ? config.steps.map((step) => ({
                  code: step.value,
                  text: step.text,
                  ...('kelvin' in step && { kelvin: step.kelvin }),
                }))
              : [],
          online: online(point, data),
        },
      ];
    });
}

/** 本樓層照明設備綁定的調光。 */
export const lightingDimmers = (
  data: EquipmentData,
  pageId: string,
  live: LiveReadings,
  online: Online = pointOnline,
) =>
  lightingFunctions(
    data,
    pageId,
    live,
    online,
    (equipment) => equipment.lighting?.dimmer,
    { min: 0, max: 100 },
  );

/** 本樓層照明設備綁定的色溫；沒綁位址的設備沒有。 */
export const lightingColorTemps = (
  data: EquipmentData,
  pageId: string,
  live: LiveReadings,
  online: Online = pointOnline,
) =>
  lightingFunctions(
    data,
    pageId,
    live,
    online,
    (equipment) => equipment.lighting?.colorTemp,
    { min: 0, max: 100 },
  );

export type LightingEquipmentGroup = {
  readonly equipmentId: string;
  readonly equipment: string;
  readonly switches: readonly LightingSwitch[];
  readonly dimmers: readonly LightingDimmer[];
  readonly colorTemps: readonly LightingDimmer[];
};

/** 同一設備的開關、調光與色溫放在同一組（同一張卡片），依設備第一次出現的順序。 */
export function groupByEquipment(
  switches: readonly LightingSwitch[],
  dimmers: readonly LightingDimmer[],
  colorTemps: readonly LightingDimmer[] = [],
): LightingEquipmentGroup[] {
  const groups = new Map<string, LightingEquipmentGroup>();
  const of = (item: { equipmentId: string; equipment: string }) =>
    groups.get(item.equipmentId) ?? {
      equipmentId: item.equipmentId,
      equipment: item.equipment,
      switches: [],
      dimmers: [],
      colorTemps: [],
    };
  for (const item of switches) {
    const group = of(item);
    groups.set(item.equipmentId, {
      ...group,
      switches: [...group.switches, item],
    });
  }
  for (const item of dimmers) {
    const group = of(item);
    groups.set(item.equipmentId, {
      ...group,
      dimmers: [...group.dimmers, item],
    });
  }
  for (const item of colorTemps) {
    const group = of(item);
    groups.set(item.equipmentId, {
      ...group,
      colorTemps: [...group.colorTemps, item],
    });
  }
  return [...groups.values()];
}

/** 燈具屬於哪台設備；掛在已移除的開關下（找不到開關）時為 undefined。 */
export function equipmentOfLight(
  light: Light,
  switches: readonly LightingSwitch[],
) {
  return switches.find(({ id }) => id === light.switchId);
}

/** 某台設備所有開關的識別碼，滑到設備時用來標示它控制的燈具範圍。 */
export function switchIdsOf(
  equipmentId: string | undefined,
  switches: readonly LightingSwitch[],
) {
  return equipmentId === undefined
    ? []
    : switches
        .filter((item) => item.equipmentId === equipmentId)
        .map(({ id }) => id);
}

/** 依開關分組；開關已從「設備與點位」移除的燈具另列。 */
export function groupLights(
  switches: readonly LightingSwitch[],
  lights: readonly Light[],
) {
  const under = (id: string) => lights.filter((item) => item.switchId === id);
  return {
    groups: switches.map((control) => ({
      control,
      lights: under(control.id),
    })),
    orphans: lights.filter(
      ({ switchId }) => !switches.some(({ id }) => id === switchId),
    ),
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

const permits =
  (data: EquipmentData, permission: ControlPermission) =>
  ({ id, equipmentId }: { id: string; equipmentId: string }) => {
    const equipment = data.equipment.find((item) => item.id === equipmentId);
    const point = data.points.find((item) => item.id === id);
    return !!equipment && !!point && permission.point(equipment, point);
  };

/** 沒有控制權限的開關反灰，不能操作。 */
export function permittedSwitches(
  switches: readonly LightingSwitch[],
  data: EquipmentData,
  permission: ControlPermission,
): LightingSwitch[] {
  const permitted = permits(data, permission);
  return switches.map((item) =>
    permitted(item) ? item : { ...item, locked: true },
  );
}

/** 沒有控制權限的調光與色溫反灰，不能操作。 */
export function permittedDimmers(
  dimmers: readonly LightingDimmer[],
  data: EquipmentData,
  permission: ControlPermission,
): LightingDimmer[] {
  const permitted = permits(data, permission);
  return dimmers.map((item) =>
    permitted(item) ? item : { ...item, locked: true },
  );
}
