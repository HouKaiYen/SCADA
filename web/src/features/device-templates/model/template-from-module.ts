import {
  isBacnet,
  wordsOf,
  type Address,
  type AddressSource,
} from '@/features/communication';
import {
  defaultAlarmText,
  newPoint,
  type Equipment,
  type EquipmentData,
  type Point,
} from '@/features/equipment';
import {
  loopSpan,
  type DeviceTemplate,
  type TemplatePoint,
} from './device-template';
import {
  groupsOf,
  loopsOn,
  positionOf,
  type Loop,
  type PlacedPoint,
} from './module-loops';
import { templateDecode } from './template-decode';
import {
  mapPlaces,
  placeKey,
  sourceIds,
  sourceKeys,
  shiftsSource,
  toSettingsBody,
  type TemplatePointSettings,
} from './template-settings';

/** 由模組上排列相同的設備推算出的設定檔。 */
export type ModuleTemplate = {
  readonly template: DeviceTemplate;
  /** 成為各迴路的設備名稱，第一個為第 1 迴路 */
  readonly equipment: readonly string[];
  /** 沒有帶入或需要確認的內容 */
  readonly notes: readonly string[];
};

const defaultRegisterBlock = 64;
const defaultCoilBlock = 512;
const singleLoopStride = 100;

const quoted = (names: readonly string[]) =>
  names.map((name) => `「${name}」`).join('');

/**
 * 把模組上的設備變成設定檔：點位排列相同、位址等距的設備為同一種，依設備數由多到少列出。
 * 不含 IP、Unit ID 與頁面；沒有設備點位時為空。
 */
export function templatesFromModule(
  moduleId: string,
  data: EquipmentData,
  pageName: (pageId: string) => string,
  createId: () => string,
): ModuleTemplate[] {
  const module = data.modules.find(({ id }) => id === moduleId);
  if (!module) return [];
  const addresses = new Map(
    data.addresses
      .filter((item) => item.moduleId === moduleId)
      .map((item) => [item.id, item]),
  );
  const loops = loopsOn(data, addresses);
  return groupsOf(loops, addresses).map((group) => {
    const first = group[0]!;
    const stride = group.length > 1 ? group[1]!.base - first.base : 0;
    const builder = templatePoints(first, group[1], addresses, pageName);
    const points = builder.points(first);
    const { meter } = first.equipment;
    return {
      equipment: group.map(({ equipment }) => equipment.name),
      template: {
        id: createId(),
        name: modelName(module),
        protocol: isBacnet(module) ? 'bacnet' : 'modbus',
        subsystemId: first.equipment.subsystemId,
        ...(meter && { meterKind: meter.kind }),
        loops: stride ? (group.at(-1)!.base - first.base) / stride + 1 : 1,
        loopStride: stride || Math.max(singleLoopStride, loopSpan({ points })),
        registerBlock:
          (!isBacnet(module) && module.registerBlock) || defaultRegisterBlock,
        coilBlock: (!isBacnet(module) && module.coilBlock) || defaultCoilBlock,
        points,
      },
      notes: [
        ...omitted(loops, group),
        ...differences(group, builder.points),
        ...group
          .filter(({ elsewhere }) => elsewhere > 0)
          .map(
            ({ equipment, elsewhere }) =>
              `「${equipment.name}」有 ${elsewhere} 個點位在其他模組，沒有帶入。`,
          ),
        ...first.points
          .filter(({ point }) =>
            sourceIds(point.decode).some((id) => !addresses.has(id)),
          )
          .map(
            ({ point }) =>
              `「${point.pointName}」的小數位或倍率取自其他模組，沒有帶入，請確認數值換算。`,
          ),
      ],
    };
  });
}

/** 型號名稱：建立時選用的型號，否則為模組名稱；BACnet 設備的預設名稱含 IP，要去掉。 */
const modelName = (module: AddressSource) =>
  isBacnet(module)
    ? module.name.replaceAll(module.host, '').trim()
    : (module.templateName ?? module.name);

/** 把一台設備的點位換成第 1 迴路的點位表。 */
function templatePoints(
  first: Loop,
  second: Loop | undefined,
  addresses: ReadonlyMap<string, Address>,
  pageName: (pageId: string) => string,
) {
  const position = (item: PlacedPoint, { base }: Loop) =>
    positionOf(item, base, addresses);
  function movingSources(
    item: PlacedPoint,
  ): TemplatePointSettings['sourcesPerLoop'] {
    const decode = item.point.decode;
    if (!second || decode.kind !== 'number') return;
    const place = position(item, first);
    const other = second.points.find((it) => position(it, second) === place)
      ?.point.decode;
    if (other?.kind !== 'number') return;
    const moved = sourceKeys.filter((key) => {
      const a = decode[key],
        b = other[key];
      return a && b && addresses.get(a)?.offset !== addresses.get(b)?.offset;
    });
    return moved.length === 2 ? true : moved[0];
  }
  const rules = new Map(
    first.points.map((item) => [position(item, first), movingSources(item)]),
  );

  function convert(item: PlacedPoint, loop: Loop): TemplatePoint {
    const { point, address } = item;
    const { decode } = point;
    const shift = loop.base - first.base;
    const moving = rules.get(position(item, loop));
    const place = (id: string, moved: number) => {
      const found = addresses.get(id);
      return (
        found && placeKey({ area: found.area, offset: found.offset - moved })
      );
    };
    const flat: TemplatePoint = {
      name: point.pointName,
      area: address.area,
      offset: address.offset - shift,
      ...(decode.kind === 'number' && {
        format: decode.format,
        ...(wordsOf(decode.format) > 1 &&
          decode.lowWordFirst && { lowWordFirst: true }),
        ...(decode.swapBytes && { swapBytes: true }),
      }),
      ...((decode.kind === 'number' || decode.kind === 'analog') && {
        decimals: decode.decimals,
      }),
      unit: point.unit,
      ...(point.meterItem && { meterItem: point.meterItem }),
      ...(point.writable && { writable: true }),
    };
    const feedback = loop.points.findIndex(
      ({ point: other }) => other.id === point.feedbackPointId,
    );
    const alarm = alarmOf(point, loop.equipment, pageName);
    const settings: TemplatePointSettings = {
      decode: mapPlaces(
        decode,
        (id) => place(id, shift)!,
        (id, key) => place(id, shiftsSource(moving, key) ? shift : 0),
      ),
      offText: point.offText,
      onText: point.onText,
      ...(point.icon && { icon: point.icon }),
      ...(point.pulse && { pulse: true }),
      ...(point.history && { history: point.history }),
      ...(alarm && { alarm }),
      ...(moving && { sourcesPerLoop: moving }),
      ...(loop.equipment.runPointId === point.id && { run: true }),
      ...(feedback >= 0 && { feedback }),
    };
    return isPlain(flat, settings, address) ? flat : { ...flat, settings };
  }

  return {
    points: (loop: Loop) => loop.points.map((item) => convert(item, loop)),
  };
}

/** 開啟的警報；文字含原設備或頁面名稱時留白，建立設備時再產生。 */
function alarmOf(
  point: Point,
  { name, pageId }: Equipment,
  pageName: (pageId: string) => string,
): Point['alarm'] | undefined {
  const { alarm } = point;
  if (!alarm.enabled) return undefined;
  const floor = pageName(pageId);
  const own =
    alarm.text.includes(name) ||
    (floor !== '' && alarm.text.includes(floor)) ||
    alarm.text === defaultAlarmText(point, { floor, equipmentName: name });
  return own ? { ...alarm, text: '' } : alarm;
}

/** 與自己在編輯器新增的點位相同，不需要另存其他設定。 */
function isPlain(
  flat: TemplatePoint,
  settings: TemplatePointSettings,
  address: Address,
) {
  const { decode, offText, onText } = newPoint(
    address,
    '',
    templateDecode(flat),
  );
  const same = (value: TemplatePointSettings) =>
    JSON.stringify(toSettingsBody(value));
  return same(settings) === same({ decode, offText, onText });
}

function omitted(loops: readonly Loop[], group: readonly Loop[]): string[] {
  const others = loops.filter((loop) => !group.includes(loop));
  return others.length === 0
    ? []
    : [
        `沒有帶入${quoted(others.map(({ equipment }) => equipment.name))}：點位排列或位址間距與「${group[0]!.equipment.name}」不同。`,
      ];
}

/** 設定與第 1 迴路不同的設備。 */
function differences(
  [first, ...others]: readonly Loop[],
  points: (loop: Loop) => TemplatePoint[],
): string[] {
  const key = (loop: Loop) =>
    points(loop)
      .map((point) => JSON.stringify(point))
      .sort()
      .join();
  const wanted = key(first!);
  const names = others
    .filter((loop) => key(loop) !== wanted)
    .map(({ equipment }) => equipment.name);
  const base = first!.equipment.name;
  return names.length === 0
    ? []
    : [`${quoted(names)}的點位設定與「${base}」不同，以「${base}」為準。`];
}
