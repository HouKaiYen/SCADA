import type { AlarmLevel } from '@/features/io/io';
import { isFirePanel } from '@/features/io/fire-panel';
import type { SitePage } from '@/features/site';
import { addFloorGroups, type AlarmGroup } from './alarm-groups';
import type { AlarmRow } from './alarm-rows';

export type AlarmSound = 'none' | 'once' | 'repeat';
/** 警報發生時，監控畫面的反應 */
export type AlarmReaction = {
  readonly popup: boolean;
  readonly sound: AlarmSound;
  /** 自動切到設備所在的圖控 */
  readonly jump: boolean;
};
export type AlarmReactions = Readonly<Record<AlarmLevel, AlarmReaction>>;

export const defaultReactions: AlarmReactions = {
  重大: { popup: true, sound: 'repeat', jump: true },
  一般: { popup: true, sound: 'once', jump: false },
  提示: { popup: false, sound: 'none', jump: false },
};

const reactionsKey = 'scada-preview-alarm-reactions';
const groupsKey = 'scada-preview-alarm-groups';

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function loadReactions(): AlarmReactions {
  const stored = read(reactionsKey) as Partial<AlarmReactions> | null;
  return { ...defaultReactions, ...stored };
}

export function saveReactions(reactions: AlarmReactions) {
  localStorage.setItem(reactionsKey, JSON.stringify(reactions));
}

/** 群組所在頁面的欄位原名 floorId，讀取舊資料時改為 pageId。 */
function withPageId({
  floorId,
  ...group
}: AlarmGroup & { floorId?: string }): AlarmGroup {
  return floorId === undefined ? group : { ...group, pageId: floorId };
}

/** 尚未設定過時，受信總機的警報先依樓層與分類建立示範群組。 */
export function loadGroups(
  rows: readonly AlarmRow[],
  pages: readonly SitePage[],
): readonly AlarmGroup[] {
  const stored = read(groupsKey);
  if (Array.isArray(stored))
    return (stored as (AlarmGroup & { floorId?: string })[])
      .filter(({ id }) => id !== 'demo-fire-3f')
      .map(withPageId);
  return addFloorGroups(
    [],
    rows.filter(({ equipment }) => isFirePanel(equipment)),
    { pages, createId: (name) => `demo-${name}` },
  ).groups;
}

export function saveGroups(groups: readonly AlarmGroup[]) {
  localStorage.setItem(groupsKey, JSON.stringify(groups));
}
