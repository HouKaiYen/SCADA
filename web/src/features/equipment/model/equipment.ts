import type { IconKind, IconState, CardRows } from '@/shared/floor-plan';
import {
  type NumberConversion,
  type AddressSource,
  type Address,
  type LinkStatus,
  aggregateStatus,
} from '@/features/communication';
import type { CodeRadix } from './code-radix';
import { indexById, pointsOf } from './equipment-index';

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
  /** 色溫；沒有色溫功能時為 undefined */
  readonly colorTemp?: ColorTempConfig;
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
  /** 照明：開關控制、調光與色溫的點位綁定 */
  readonly lighting?: LightingConfig;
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

export function equipmentStatus(
  equipmentId: string,
  data: EquipmentData,
): LinkStatus {
  const addressesById = indexById(data.addresses);
  const modulesById = indexById(data.modules);
  return aggregateStatus(
    pointsOf(data.points, equipmentId).map((item) => {
      const address = addressesById.get(item.addressId);
      const online = address
        ? modulesById.get(address.moduleId)?.online
        : undefined;
      return online ? { good: 1, lost: 0 } : { good: 0, lost: 1 };
    }),
  );
}

/** 依訊號反向設定，將原始位元值換算為邏輯值（寫入時同樣適用）。 */
export function logicalBit(raw: 0 | 1, invert = false): 0 | 1 {
  return invert ? (raw === 1 ? 0 : 1) : raw;
}
