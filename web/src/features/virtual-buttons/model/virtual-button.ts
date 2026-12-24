import {
  canSwitch,
  multiStates,
  type Equipment,
  type EquipmentData,
  type Point,
  siteInfo,
} from '@/features/equipment';

/**
 * 【畫面範例】虛擬按鍵：放在圖控上的按鍵，按下後觸發連動規則，也可被排程按下。
 * 尚未串接後端，資料暫存於瀏覽器（見 add-virtual-buttons 規格草案）。
 */
export type VirtualButton = {
  readonly id: string;
  readonly name: string;
  /** button：按一下執行一次；switch：開與關兩種狀態，各自觸發 */
  readonly kind: 'button' | 'switch';
  /** 所屬子系統：決定誰能按（該子系統的控制權）與顯示在哪個子系統 */
  readonly subsystemId: string;
  /** 顯示位置：只在某一頁，或子系統的所有頁面（之後新增的頁面也會出現） */
  readonly placement:
    | { readonly scope: 'page'; readonly pageId: string }
    | { readonly scope: 'subsystem' };
};

/** 連動與排程用的對象（與控制目錄的對象同形，避免依賴控制目錄）。 */
export type VirtualTarget = {
  readonly id: string;
  readonly label: string;
  readonly states?: readonly {
    readonly value: number;
    readonly text: string;
  }[];
  readonly unit: string;
  readonly writable: boolean;
  readonly arming: boolean;
  readonly subsystemId: string;
  readonly pageId: string;
};

export const buttonTargetId = (id: string) => `vbtn:${id}`;
export const buttonIdOf = (targetId: string) =>
  targetId.startsWith('vbtn:') ? targetId.slice(5) : undefined;

export const buttonStates = (kind: VirtualButton['kind']) =>
  kind === 'button'
    ? [{ value: 1, text: '按下' }]
    : [
        { value: 0, text: '關' },
        { value: 1, text: '開' },
      ];

/** 按鍵是否顯示在這個子系統的這一頁。 */
export const shownOn = (
  button: VirtualButton,
  subsystemId: string,
  pageId: string,
) =>
  button.subsystemId === subsystemId &&
  (button.placement.scope === 'subsystem' ||
    button.placement.pageId === pageId);

export function placementText(
  button: VirtualButton,
  site = siteInfo(),
): string {
  return button.placement.scope === 'subsystem'
    ? `${site.subsystemName(button.subsystemId)} 所有頁面`
    : `只在 ${site.pageName(button.placement.pageId)}`;
}

/**
 * 【畫面範例】控制群組：每台設備各存自己要寫入的值（例如 A 燈開 80%、B 燈關、空調 26°C），
 * 連動、排程或虛擬按鍵「套用」群組時，每台照它自己的值寫入。
 */
export type GroupMemberSetting = {
  readonly pointId: string;
  /** 依點位種類：開關為 0／1、調光為 %、色溫為 K、其他數值為工程值 */
  readonly value: number;
};

export type ControlGroup = {
  readonly id: string;
  readonly name: string;
  readonly members: readonly GroupMemberSetting[];
};

/** 點位的種類，決定值怎麼輸入與怎麼換成寫入值。 */
export type MemberKind = 'onoff' | 'dimmer' | 'colorTemp' | 'value';

export const memberKindLabel: Readonly<Record<MemberKind, string>> = {
  onoff: '開關',
  dimmer: '調光',
  colorTemp: '色溫',
  value: '數值',
};

export const groupTargetId = (id: string) => `group:${id}`;
export const groupIdOf = (targetId: string) =>
  targetId.startsWith('group:') ? targetId.slice(6) : undefined;

export type ValueOption = { readonly value: number; readonly text: string };

export type GroupCandidate = {
  readonly equipment: Equipment;
  readonly point: Point;
  readonly kind: MemberKind;
  /** 加入時的預設值 */
  readonly initial: number;
  /** 設備卡片是按鈕（檔位、狀態）時：可選的值 */
  readonly options?: readonly ValueOption[];
  /** 設備卡片是滑桿時：滑桿的範圍與單位 */
  readonly range?: {
    readonly min: number;
    readonly max: number;
    readonly step: number;
    readonly unit: string;
  };
  /** 把設定的值換成點位寫入值 */
  readonly toRaw: (value: number) => number;
};

const same = (value: number) => value;

/**
 * 可以加入群組的點位：所有可控制的點位。值的選法與設備卡片一致：
 * 卡片是按鈕（開關、檔位、狀態）就給選單，卡片是滑桿（無段調光、無段色溫）就給滑桿。
 */
export function groupCandidates(data: EquipmentData): GroupCandidate[] {
  return data.points.flatMap((point): GroupCandidate[] => {
    const equipment = data.equipment.find(({ id }) => id === point.equipmentId);
    if (!equipment || !point.writable) return [];
    const base = { equipment, point };
    const dimmer = equipment.lighting?.dimmer;
    const colorTemp = equipment.lighting?.colorTemp;
    if (dimmer?.pointId === point.id) {
      if (dimmer.mode === 'steps') {
        const options = dimmer.steps.map(({ value, text }) => ({
          value,
          text: text || String(value),
        }));
        return [
          {
            ...base,
            kind: 'dimmer',
            options,
            initial: options.at(-1)?.value ?? 0,
            toRaw: same,
          },
        ];
      }
      return [
        {
          ...base,
          kind: 'dimmer',
          initial: 100,
          range: { min: 0, max: 100, step: 1, unit: '%' },
          toRaw: (percent) =>
            Math.round(
              dimmer.min + ((dimmer.max - dimmer.min) * percent) / 100,
            ),
        },
      ];
    }
    if (colorTemp?.pointId === point.id) {
      if (colorTemp.mode === 'steps') {
        const options = colorTemp.steps.map(({ value, text, kelvin }) => ({
          value,
          text: `${text || value}（${kelvin}K）`,
        }));
        return [
          {
            ...base,
            kind: 'colorTemp',
            options,
            initial: options[0]?.value ?? 0,
            toRaw: same,
          },
        ];
      }
      const { kelvinMin, kelvinMax, min, max } = colorTemp;
      return [
        {
          ...base,
          kind: 'colorTemp',
          initial: Math.round((kelvinMin + kelvinMax) / 2 / 100) * 100,
          range: { min: kelvinMin, max: kelvinMax, step: 100, unit: 'K' },
          toRaw: (kelvin) => {
            const span = kelvinMax - kelvinMin || 1;
            const ratio = Math.min(1, Math.max(0, (kelvin - kelvinMin) / span));
            return Math.round(min + ratio * (max - min));
          },
        },
      ];
    }
    if (canSwitch(point))
      return [
        {
          ...base,
          kind: 'onoff',
          initial: 1,
          options: [
            { value: 1, text: point.onText || '開' },
            { value: 0, text: point.offText || '關' },
          ],
          toRaw: same,
        },
      ];
    const states = multiStates(point);
    if (states?.length) {
      const options = states.map(({ code, text }) => ({
        value:
          point.decode.kind === 'bitCombo' ? parseInt(code, 2) : Number(code),
        text: text || code,
      }));
      return [
        {
          ...base,
          kind: 'value',
          options,
          initial: options[0].value,
          toRaw: same,
        },
      ];
    }
    return [{ ...base, kind: 'value', initial: 0, toRaw: same }];
  });
}

/** 群組目前有效的成員與各自的值；已刪除或不能控制的點位不算。 */
export function groupMembers(data: EquipmentData, group: ControlGroup) {
  const candidates = groupCandidates(data);
  return group.members.flatMap((setting) => {
    const found = candidates.find(({ point }) => point.id === setting.pointId);
    return found ? [{ ...found, value: setting.value }] : [];
  });
}

/** 虛擬按鍵與控制群組，作為連動與排程可選的對象。 */
export function virtualTargets(
  buttons: readonly VirtualButton[],
  groups: readonly ControlGroup[],
): VirtualTarget[] {
  return [
    ...buttons.map((button): VirtualTarget => ({
      id: buttonTargetId(button.id),
      label: `虛擬按鍵－${button.name}`,
      states: buttonStates(button.kind),
      unit: '',
      writable: true,
      arming: false,
      subsystemId: button.subsystemId,
      pageId: button.placement.scope === 'page' ? button.placement.pageId : '',
    })),
    ...groups.map((group): VirtualTarget => ({
      id: groupTargetId(group.id),
      label: `群組－${group.name}`,
      // 群組的值存在每台設備上，連動與排程只需要「套用」
      states: [{ value: 1, text: '套用' }],
      unit: '',
      writable: true,
      arming: false,
      subsystemId: '',
      pageId: '',
    })),
  ];
}
