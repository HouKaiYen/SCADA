import { sortByOrder } from '@/shared/lib';
import { subsystems, type Subsystem } from '../model/preview-subsystems';

/**
 * 子系統的啟用與顯示順序，來自伺服器的案場配置。
 * 案場配置載入後由 `applySubsystemSettings` 寫入；導覽、清單與選單都從這裡取得順序與啟用狀態。
 */
type SubsystemSettings = {
  readonly enabled: Readonly<Record<string, boolean>>;
  /** 子系統 id，依顯示順序 */
  readonly order: readonly string[];
};

let settings: SubsystemSettings = { enabled: {}, order: [] };

export function applySubsystemSettings(next: SubsystemSettings) {
  settings = next;
}

/** 依案場設定的順序；導覽、清單與選單都以此排列。 */
export const orderedSubsystems = (): Subsystem[] =>
  sortByOrder(subsystems, settings.order, ({ id }) => id);

export const isConfigured = (id: string) => settings.enabled[id] === true;
