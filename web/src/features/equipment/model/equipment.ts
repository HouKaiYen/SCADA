import type { CardRows, IconKind, IconState } from '@/shared/floor-plan';
import {
  addressRef,
  aggregateStatus,
  canWrite,
  defaultConversion,
  formatRef,
  isBitArea,
  isRegister,
  wordsOf,
  type Address,
  type AddressSource,
  type LinkStatus,
  type NumberConversion,
} from '@/features/communication';
import type { CodeRadix } from './code-radix';

export type AlarmLevel = '重大' | '一般' | '提示';
export type AlarmCondition = 'on' | 'off' | 'high' | 'low' | 'code';
/** 多狀態點位的一種狀態：代碼、顯示文字與警報等級（未設定等級時不產生警報）。 */
export type CodeState = {
  readonly code: string;
  readonly text: string;
  readonly level?: AlarmLevel;
  /** 此代碼在卡片與標記上顯示的圖示；未選時沿用點位圖示 */
  readonly icon?: IconKind;
  /** 所選圖示的外觀（雙狀態圖示的停止或運轉外觀）；未選時依開關判斷 */
  readonly iconState?: IconState;
  /** 只有兩個代碼時，此代碼代表開（運轉）；都沒選時為第二個代碼 */
  readonly on?: boolean;
};

/** 兩個代碼的代碼對照：哪個代碼是開、哪個是關；不是兩個代碼時為 undefined。 */
export function onOffCodes<T extends CodeState>(
  codes: readonly T[],
): { readonly on: T; readonly off: T } | undefined {
  if (codes.length !== 2) return undefined;
  const on = codes.find((item) => item.on) ?? codes[1];
  return { on, off: codes[0] === on ? codes[1] : codes[0] };
}

export type MeterKind = 'electric' | 'water';
/** 電表與水表的量測項目 */
export type MeterItemKey =
  | 'voltage'
  | 'current'
  | 'power'
  | 'frequency'
  | 'reactivePower'
  | 'powerFactor'
  | 'energy'
  | 'flow'
  | 'volume';

/** 某子系統的某一頁（平面圖頁或點位總表） */
/** 警報跳到：某子系統的某一頁，或警報位置與攝影機畫面 */
export type AlarmTarget =
  | {
      readonly kind: 'page';
      readonly subsystemId: string;
      readonly pageId: string;
    }
  | { readonly kind: 'locate' };

export type PagePlacement = {
  readonly subsystemId: string;
  readonly pageId: string;
};

/** 照明設備的調光：無段為滑桿（範圍內任意值），按鍵為幾個檔位，每個檔位寫入固定的值。 */
export type LightingDimmer =
  | {
      readonly mode: 'stepless';
      readonly pointId: string;
      readonly min: number;
      readonly max: number;
    }
  | {
      readonly mode: 'steps';
      readonly pointId: string;
      readonly steps: readonly {
        readonly value: number;
        readonly text: string;
      }[];
    };

/**
 * 照明色溫：寫入值與色溫一一對應。無段是寫入值範圍對應色溫範圍（線性），
 * 按鍵是每個檔位一個寫入值與一個色溫。
 */
export type ColorTempConfig =
  | {
      readonly mode: 'stepless';
      readonly pointId: string;
      /** 寫入值範圍 */
      readonly min: number;
      readonly max: number;
      /** 對應的色溫範圍（K），最小寫入值對應 kelvinMin */
      readonly kelvinMin: number;
      readonly kelvinMax: number;
    }
  | {
      readonly mode: 'steps';
      readonly pointId: string;
      readonly steps: readonly {
        readonly value: number;
        readonly text: string;
        readonly kelvin: number;
      }[];
    };

/**
 * 照明設備的功能綁定：開關控制與調光各用哪個點位。狀態顯示用設備的「狀態點位」（runPointId）。
 * 沒有設定（undefined）的舊設備沿用點位的讀寫與解碼推算。
 */
export type LightingConfig = {
  readonly switchPointId?: string;
  readonly dimmer?: LightingDimmer;
};

export type Equipment = {
  readonly id: string;
  readonly name: string;
  readonly subsystemId: string;
  /** 所在頁面：警報文字與預設跳圖使用 */
  readonly pageId: string;
  /** 另外出現的平面圖頁，可為其他子系統；點位總表的內容存在總表本身 */
  readonly placements?: readonly PagePlacement[];
  /** 警報跳到；未設定時為所在頁面 */
  readonly alarmTarget?: AlarmTarget;
  /** 警報位置畫面的攝影機手動調整（攝影機 id） */
  readonly alarmCameras?: {
    readonly include: readonly string[];
    readonly exclude: readonly string[];
  };
  /** 圖控標記的設備圖示；未指定時依子系統預設 */
  readonly icon?: IconKind;
  /** 運轉狀態點位：設備圖示依此點位顯示運轉或停止 */
  readonly runPointId?: string;
  /** 卡片上點位區塊的排列，由上到下各列的點位 id；未調整時為預設排列 */
  readonly cardRows?: CardRows;
  /** 卡片固定顯示在監控頁的平面圖旁 */
  readonly pinned?: boolean;
  /** 消防：此設備為受信總機 */
  readonly firePanel?: boolean;
  /** 照明：開關控制與調光的點位綁定 */
  readonly lighting?: LightingConfig;
  /** 【範例】照明色溫：設定方式同調光（無段或按鍵），暫存於瀏覽器，尚未送後端 */
  readonly colorTemp?: ColorTempConfig;
  /** 能源管理的表：類型與所在通訊模組；模組的每個迴路為一顆表 */
  readonly meter?: {
    readonly kind: MeterKind;
    readonly moduleId: string;
    /** 勾選顯示的項目；未設定時為全部 */
    readonly items?: readonly MeterItemKey[];
    /** 卡片上自選顯示的項目（只影響畫面，不動點位）；未設定時顯示勾選的項目 */
    readonly display?: readonly MeterItemKey[];
  };
};

/** 解碼方式，對應後端 PointDecodingRule。 */
export type Decoding =
  | {
      readonly kind: 'bit';
      /** 訊號反向：讀取時 0、1 互換，寫入時送出相反值 */
      readonly invert?: boolean;
    }
  | ({ readonly kind: 'number' } & NumberConversion)
  | {
      /** BACnet 類比物件：讀值即工程值，只設定顯示的小數位 */
      readonly kind: 'analog';
      readonly decimals: number;
    }
  | {
      readonly kind: 'registerBit';
      readonly bit: number;
      readonly invert?: boolean;
    }
  | {
      readonly kind: 'codeMap';
      readonly codes: readonly CodeState[];
      /** 代碼輸入與顯示的進位（保存一律為十進位），未設定為 10 */
      readonly codeRadix?: CodeRadix;
    }
  | {
      /** 位元欄位：取暫存器中自起始位元起的數個位元作為一個值，例如消防迴路 2 位元、電梯模式 5 位元 */
      readonly kind: 'bitField';
      readonly startBit: number;
      readonly length: number;
      /** 代碼對照；沒有代碼時以數值顯示 */
      readonly codes: readonly CodeState[];
      readonly codeRadix?: CodeRadix;
    }
  | {
      /** 多位元組合：起始位址為位元 1，再加 1–7 個位元位址；代碼為各位元依序排列的字串 */
      readonly kind: 'bitCombo';
      readonly otherAddressIds: readonly string[];
      readonly states: readonly CodeState[];
    };

export type Alarm = {
  readonly enabled: boolean;
  readonly condition: AlarmCondition;
  readonly threshold: string;
  readonly text: string;
  readonly level: AlarmLevel;
  /** 此點位具備警報開關：開關由 SCADA 保存，可手動切換或排程；關閉時照常回報狀態但不產生警報 */
  readonly armingSwitch?: boolean;
};

/** 點位自訂的歷史儲存設定；未設定的欄位沿用案場預設。 */
export type PointHistory = {
  /** 固定儲存週期（秒） */
  readonly periodSec?: number;
  /** 數值變化超過此值就立即儲存（點位單位）；0 為不依變化儲存 */
  readonly changeBy?: number;
};

/** 點位：引用起始位址並以解碼方式產生設備的狀態或數值。 */
export type Point = {
  readonly id: string;
  readonly addressId: string;
  readonly equipmentId: string;
  readonly pointName: string;
  /** 卡片圖示磚的圖示；未指定時依解碼方式預設 */
  readonly icon?: IconKind;
  /** 可控制（寫入）；僅 Coil、Holding Register 與 BACnet 輸出、值物件可設定 */
  readonly writable: boolean;
  /** 按鈕式控制：只送出開（1），適用於只接受開的命令，例如燈控模式控制 */
  readonly pulse?: boolean;
  /** 實際值點位：送出控制後依此點位讀到的值確認設備是否實際動作（同設備的唯讀點位） */
  readonly feedbackPointId?: string;
  readonly decode: Decoding;
  readonly offText: string;
  readonly onText: string;
  readonly unit: string;
  /** 能源管理的表：此點位代表的量測項目 */
  readonly meterItem?: MeterItemKey;
  readonly alarm: Alarm;
  /** 歷史儲存：未設定的欄位沿用案場預設 */
  readonly history?: PointHistory;
  /** 另外以單點標記放上的平面圖頁，可為任何子系統 */
  readonly placements?: readonly PagePlacement[];
  /** 警報跳到；未設定時沿用設備 */
  readonly alarmTarget?: AlarmTarget;
};

/** 設備與點位，連同點位綁定的通訊模組與位址。 */
export type EquipmentData = {
  modules: AddressSource[];
  addresses: Address[];
  equipment: Equipment[];
  points: Point[];
};

/** 實際值設定的說明，例如「實際值：運轉回授」。 */
export function accessSummary(point: Point, data: EquipmentData) {
  if (!point.writable) return '';
  const feedback = data.points.find(
    (item) => item.id === point.feedbackPointId,
  );
  return feedback ? `實際值：${feedback.pointName}` : '無實際值';
}

/** 點位實際使用的位址（數值型別可能跨多個暫存器）；缺少的暫存器回傳 undefined。 */
export function usedAddresses(
  point: Point,
  addresses: readonly Address[],
): (Address | undefined)[] {
  const start = addresses.find((item) => item.id === point.addressId);
  if (!start) return [undefined];
  if (point.decode.kind === 'bitCombo')
    return [
      start,
      ...point.decode.otherAddressIds.map((id) =>
        addresses.find((item) => item.id === id),
      ),
    ];
  const count =
    point.decode.kind === 'number' ? wordsOf(point.decode.format) : 1;
  return Array.from({ length: count }, (_, index) =>
    addresses.find(
      (item) =>
        item.moduleId === start.moduleId &&
        item.area === start.area &&
        item.offset === start.offset + index,
    ),
  );
}

export function pointsOnAddress(addressId: string, data: EquipmentData) {
  return data.points.filter((point) =>
    usedAddresses(point, data.addresses).some((item) => item?.id === addressId),
  );
}

/** 以此位址作為小數位或倍率來源的點位。 */
export function sourceUsers(addressId: string, data: EquipmentData) {
  return data.points.flatMap((point) => {
    if (point.decode.kind !== 'number') return [];
    const roles = [
      point.decode.decimalsSource === addressId ? '小數位來源' : '',
      point.decode.multiplierSource === addressId ? '放大倍率來源' : '',
    ].filter(Boolean);
    return roles.length ? [{ point, role: roles.join('、') }] : [];
  });
}

/** 檢查點位的位址是否完整、是否與其他點位重疊。 */
export function pointProblem(
  point: Point,
  data: EquipmentData,
): string | undefined {
  const used = usedAddresses(point, data.addresses);
  if (point.decode.kind === 'bitCombo') {
    if (!used[0]) return '起始位址不存在';
    const missing = used.findIndex((item) => !item);
    if (missing > 0) return `請選擇位元 ${missing + 1} 位址`;
    const register = used.findIndex((item) => !isBitArea(item!.area));
    if (register >= 0)
      return `位元 ${register + 1} 須為 Coil 或 Discrete Input`;
    if (new Set(used.map((item) => item!.id)).size !== used.length)
      return '位元位址不可重複';
  }
  if (used.some((item) => item === undefined)) {
    const start = used[0];
    return start
      ? `${point.decode.kind === 'number' ? point.decode.format : ''} 需要連續 ${used.length} 個暫存器，② 尚未建立 ${formatRef(start.area, start.offset + used.length - 1)}`
      : '起始位址不存在';
  }
  if (point.decode.kind === 'number') {
    for (const [source, label] of [
      [point.decode.decimalsSource, '小數位'],
      [point.decode.multiplierSource, '放大倍率'],
    ] as const) {
      if (source === undefined) continue;
      const address = data.addresses.find((item) => item.id === source);
      if (!address) return `${label}來源位址不存在`;
      if (!isRegister(address.area)) return `${label}來源須為暫存器`;
    }
  }
  if (
    used[0]?.area.startsWith('multiState') &&
    point.decode.kind === 'codeMap' &&
    point.decode.codes.some((row) => Number(row.code) < 1)
  )
    return 'BACnet 多狀態物件的代碼須自 1 起';
  for (const other of data.points) {
    if (other.id === point.id) continue;
    const overlap = usedAddresses(other, data.addresses).some((item) =>
      used.some((mine) => mine?.id === item?.id),
    );
    if (!overlap) continue;
    const mine = bitRange(point.decode);
    const theirs = bitRange(other.decode);
    if (mine && theirs && (mine[1] < theirs[0] || theirs[1] < mine[0]))
      continue;
    const owner = data.equipment.find((item) => item.id === other.equipmentId);
    return `與「${owner?.name ?? ''}」的「${other.pointName}」使用相同位址`;
  }
  return undefined;
}

/** 暫存器位元與位元欄位使用的位元範圍 [起, 迄]；其他解碼方式使用整個位址，回傳 undefined。 */
export function bitRange(decode: Decoding): [number, number] | undefined {
  if (decode.kind === 'registerBit') return [decode.bit, decode.bit];
  if (decode.kind === 'bitField')
    return [decode.startBit, decode.startBit + decode.length - 1];
  return undefined;
}

/** 同一暫存器中下一個可放入指定位元數的起始位元；放不下時回傳 0。 */
export function nextFreeBit(
  points: readonly Point[],
  addressId: string,
  length: number,
): number {
  const used = points.flatMap((item) => {
    const range = item.addressId === addressId && bitRange(item.decode);
    return range ? [range] : [];
  });
  for (let start = 0; start + length <= 16; start++) {
    const end = start + length - 1;
    if (used.every(([a, b]) => end < a || b < start)) return start;
  }
  return 0;
}

/** 位元標示，例如「位元 3」「位元 0–1」；非位元解碼回傳空字串。 */
export function bitLabel(decode: Decoding): string {
  const range = bitRange(decode);
  if (!range) return '';
  return range[0] === range[1]
    ? `位元 ${range[0]}`
    : `位元 ${range[0]}–${range[1]}`;
}

/** 新增到暫存器的位元點位：起始位元放在下一個可用的位置。 */
export function placeBits(
  decode: Decoding,
  points: readonly Point[],
  addressId: string,
): Decoding {
  if (decode.kind === 'registerBit')
    return { ...decode, bit: nextFreeBit(points, addressId, 1) };
  if (decode.kind === 'bitField')
    return {
      ...decode,
      startBit: nextFreeBit(points, addressId, decode.length),
    };
  return decode;
}

/** 多狀態點位（代碼對照、多位元組合、有代碼的位元欄位）的狀態清單；其他點位回傳 undefined。 */
export function multiStates(point: Point): readonly CodeState[] | undefined {
  const { decode } = point;
  if (decode.kind === 'bitCombo') return decode.states;
  if (decode.kind === 'codeMap') return decode.codes;
  if (decode.kind === 'bitField' && decode.codes.length) return decode.codes;
  return undefined;
}

/** 代碼對照與位元欄位的代碼進位；其他解碼方式為 10。 */
export const radixOf = (decode: Decoding): CodeRadix =>
  (decode.kind === 'codeMap' || decode.kind === 'bitField'
    ? decode.codeRadix
    : undefined) ?? 10;

/** 以數值呈現與判斷警報（高於、低於）的點位：數值解碼與沒有代碼的位元欄位。 */
export const isNumeric = (decode: Decoding) =>
  decode.kind === 'number' ||
  decode.kind === 'analog' ||
  (decode.kind === 'bitField' && decode.codes.length === 0);

export function rangeLabel(point: Point, data: EquipmentData) {
  const used = usedAddresses(point, data.addresses);
  const start = used[0];
  if (!start) return '';
  const first = addressRef(start);
  if (point.decode.kind === 'bitCombo')
    return used.map((item) => (item ? addressRef(item) : '？')).join('＋');
  const last = formatRef(start.area, start.offset + used.length - 1);
  const range = bitRange(point.decode);
  const bit = !range
    ? ''
    : range[0] === range[1]
      ? `.${range[0]}`
      : `.${range[0]}–${range[1]}`;
  return used.length > 1 ? `${first}–${last}` : `${first}${bit}`;
}

export function decodeSummary(decode: Decoding, data?: EquipmentData) {
  const ref = (id: string) => {
    const address = data?.addresses.find((item) => item.id === id);
    return address ? addressRef(address) : '位址';
  };
  switch (decode.kind) {
    case 'bit':
      return decode.invert ? '位元｜反向' : '位元';
    case 'analog':
      return `類比值｜顯示 ${decode.decimals} 位小數`;
    case 'registerBit':
      return `位元 ${decode.bit}${decode.invert ? '｜反向' : ''}`;
    case 'codeMap':
      return `代碼對照（${decode.codes.length} 項）`;
    case 'bitField': {
      const bits = `位元 ${decode.startBit}–${decode.startBit + decode.length - 1}`;
      return decode.codes.length
        ? `${bits}｜代碼對照（${decode.codes.length} 項）`
        : bits;
    }
    case 'bitCombo':
      return `多位元組合（${decode.otherAddressIds.map((id) => `＋${ref(id)}`).join('')}）`;
    case 'number':
      return [
        decode.format,
        wordsOf(decode.format) > 1 && decode.lowWordFirst ? '低字組在前' : '',
        decode.swapBytes ? '位元組交換' : '',
        decode.multiplierSource
          ? decode.multiplierPower
            ? `放大倍率 10^${ref(decode.multiplierSource)}`
            : `放大倍率取自 ${ref(decode.multiplierSource)}`
          : decode.multiplier !== 1
            ? `×${decode.multiplier}`
            : '',
        decode.decimalsSource
          ? `小數位取自 ${ref(decode.decimalsSource)}`
          : decode.decimals
            ? `${decode.decimals} 位小數`
            : '',
        decode.invalidValue !== undefined
          ? `無效值 0x${decode.invalidValue.toString(16).toUpperCase()}`
          : '',
      ]
        .filter(Boolean)
        .join('｜');
  }
}

export const emptyAlarm: Alarm = {
  enabled: false,
  condition: 'on',
  threshold: '',
  text: '',
  level: '一般',
};

export type NumberDecoding = Extract<Decoding, { kind: 'number' }>;

export const defaultNumber: NumberDecoding = {
  kind: 'number',
  ...defaultConversion,
};

const isBitLike = (decode: Decoding) =>
  decode.kind === 'bit' || decode.kind === 'registerBit';

const defaultCondition = (decode: Decoding): AlarmCondition =>
  isBitLike(decode) ? 'on' : isNumeric(decode) ? 'high' : 'code';

export function newPoint(
  address: Address,
  equipmentId: string,
  decode: Decoding,
): Point {
  const bitLike = isBitLike(decode);
  return {
    id: crypto.randomUUID(),
    addressId: address.id,
    equipmentId,
    pointName: address.note,
    // 位址可寫入（Coil、Holding Register 等）時預設可控制；位元欄位與雙位元組合不能控制
    writable:
      canWrite(address.area) &&
      decode.kind !== 'bitField' &&
      decode.kind !== 'bitCombo',
    decode,
    offText: bitLike ? '關' : '',
    onText: bitLike ? '開' : '',
    unit: '',
    alarm: {
      ...emptyAlarm,
      condition: defaultCondition(decode),
    },
  };
}

/**
 * 更換點位的位址，點位 ID、名稱與單位不變。解碼方式相同時保留原解碼，否則改用新解碼；
 * 數值、數位與多狀態之間變更時，警報條件改為新類型的預設。
 */
export function replaceAddress(
  point: Point,
  address: Address,
  decode: Decoding,
): Point {
  const next = point.decode.kind === decode.kind ? point.decode : decode;
  const writable =
    point.writable && canWrite(address.area) && next.kind !== 'bitField';
  const condition = defaultCondition(next);
  const needsTexts = isBitLike(next) && !point.offText && !point.onText;
  return {
    ...point,
    addressId: address.id,
    decode: next,
    writable,
    feedbackPointId: writable ? point.feedbackPointId : undefined,
    ...(needsTexts ? { offText: '關', onText: '開' } : {}),
    alarm:
      condition === defaultCondition(point.decode)
        ? point.alarm
        : { ...point.alarm, condition, threshold: '' },
  };
}

export function alarmSummary(point: Point) {
  const { alarm } = point;
  if (!alarm.enabled) return '';
  const states = multiStates(point);
  if (states)
    return states
      .flatMap((row) => (row.level ? [`${row.level}｜${row.text}`] : []))
      .join('、');
  const when =
    alarm.condition === 'on'
      ? point.onText || '1'
      : alarm.condition === 'off'
        ? point.offText || '0'
        : alarm.condition === 'code'
          ? `代碼 ${alarm.threshold}（${point.decode.kind === 'codeMap' ? (point.decode.codes.find((c) => c.code === alarm.threshold)?.text ?? '') : ''}）`
          : `${alarm.condition === 'low' ? '低於' : '高於'} ${alarm.threshold}${point.unit}`;
  return `${alarm.level}｜${when}｜${alarm.text}`;
}

const severity: readonly AlarmLevel[] = ['重大', '一般', '提示'];

/** 點位警報等級；雙位元組合取各組合中最高的等級，沒有設定等級時回傳 undefined。 */
export function alarmLevelOf(point: Point): AlarmLevel | undefined {
  if (!point.alarm.enabled) return undefined;
  const states = multiStates(point);
  if (!states) return point.alarm.level;
  const set = new Set(states.map((row) => row.level));
  return severity.find((level) => set.has(level));
}

export function equipmentStatus(
  equipmentId: string,
  data: EquipmentData,
): LinkStatus {
  return aggregateStatus(
    data.points
      .filter((item) => item.equipmentId === equipmentId)
      .map((item) => {
        const address = data.addresses.find((a) => a.id === item.addressId);
        const online = data.modules.find(
          (m) => m.id === address?.moduleId,
        )?.online;
        return online ? { good: 1, lost: 0 } : { good: 0, lost: 1 };
      }),
  );
}

/** 移除點位，並清除以它作為實際值的可控制點位設定。 */
export function removePoint(
  data: EquipmentData,
  pointId: string,
): EquipmentData {
  return {
    ...data,
    equipment: data.equipment.map((item) => {
      // 伺服器不接受排列中含有不存在的點位
      const arranged = item.cardRows?.some((row) => row.includes(pointId))
        ? {
            ...item,
            cardRows: item.cardRows
              .map((row) => row.filter((id) => id !== pointId))
              .filter((row) => row.length > 0),
          }
        : item;
      const unrun =
        arranged.runPointId === pointId
          ? { ...arranged, runPointId: undefined }
          : arranged;
      const cleared =
        unrun.colorTemp?.pointId === pointId
          ? { ...unrun, colorTemp: undefined }
          : unrun;
      const { lighting } = cleared;
      if (!lighting) return cleared;
      return {
        ...cleared,
        lighting: {
          ...lighting,
          switchPointId:
            lighting.switchPointId === pointId
              ? undefined
              : lighting.switchPointId,
          dimmer:
            lighting.dimmer?.pointId === pointId ? undefined : lighting.dimmer,
        },
      };
    }),
    points: data.points
      .filter((item) => item.id !== pointId)
      .map((item) =>
        item.feedbackPointId === pointId
          ? { ...item, feedbackPointId: undefined }
          : item,
      ),
  };
}

/** 移除前的確認訊息，說明會受影響的實際值設定。 */
export function removeConfirmText(data: EquipmentData, point: Point) {
  const dependents = data.points.filter(
    (item) => item.feedbackPointId === point.id,
  );
  return (
    `確定移除點位「${point.pointName || '（未命名）'}」？通訊位址會保留為未使用。` +
    (dependents.length
      ? `
「${dependents.map((item) => item.pointName).join('」、「')}」以它作為實際值，將改為無實際值。`
      : '')
  );
}

/** 依訊號反向設定，將原始位元值換算為邏輯值（寫入時同樣適用）。 */
export function logicalBit(raw: 0 | 1, invert = false): 0 | 1 {
  return invert ? (raw === 1 ? 0 : 1) : raw;
}
