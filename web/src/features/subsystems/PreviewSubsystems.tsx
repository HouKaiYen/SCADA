import { useEffect, useState } from 'react';
import { sortByOrder } from '@/shared/ordering/ordering';
import { loadIo } from '@/features/io/io-store';
import {
  DisplacedEquipmentDialog,
  type DisplacedRow,
} from '@/features/site/DisplacedEquipmentDialog';
import { prunePlans, storePlans } from '@/features/site/site-plan-store';
import { displacedEquipment } from '@/features/site/placed-equipment';
import { SiteFloorList } from '@/features/site/SiteFloorList';
import { SubsystemFloorMatrix } from '@/features/site/SubsystemFloorMatrix';
import {
  loadSiteConfig,
  saveSiteConfig,
  type SiteConfig,
} from '@/features/site/site-floor-store';
import {
  floorUsers,
  selectAllWhenEmpty,
  validateFloorNames,
} from '@/features/site/site-floors';
import {
  hasPages,
  isConfigured,
  setConfigured,
  subsystems,
} from './preview-subsystems';
import { orderedSubsystems, saveSubsystemOrder } from './subsystem-order';
import './preview-subsystems.css';

const subsystemIds = subsystems.map((item) => item.id);

type Draft = SiteConfig & {
  readonly enabled: Record<string, boolean>;
  /** 子系統 id，依顯示順序 */
  readonly order: readonly string[];
};

function loadDraft(): Draft {
  return {
    ...loadSiteConfig(subsystemIds),
    order: orderedSubsystems().map(({ id }) => id),
    enabled: Object.fromEntries(
      subsystemIds.map((id) => [id, isConfigured(id)]),
    ),
  };
}

function subsystemErrors(draft: Draft) {
  return Object.fromEntries(
    subsystemIds
      .filter(
        (id) =>
          draft.enabled[id] &&
          hasPages(id) &&
          (draft.subsystemFloors[id] ?? []).length === 0,
      )
      .map((id) => [id, '已啟用的子系統至少需配置一個頁面']),
  );
}

const nameOf = (id: string) =>
  subsystems.find((item) => item.id === id)?.name ?? id;

/** 這次變更會影響的設備；位置以已儲存的設定顯示，頁面可能已從草稿刪除。 */
function displacedRows(
  draft: Draft,
  equipmentHref: (id: string) => string,
): DisplacedRow[] {
  const saved = loadDraft();
  return displacedEquipment(loadIo().equipment, saved, draft).map((item) => {
    const { id, subsystemId, floorId } = item.equipment;
    const floor = saved.floors.find((entry) => entry.id === floorId);
    return {
      ...item,
      place: `${nameOf(subsystemId)}／${floor?.name ?? '未指定頁面'}`,
      href: equipmentHref(id),
    };
  });
}

/** 子系統及頁面：案場頁面與子系統頁面配置。 */
export function PreviewSubsystemSettings({
  onDirtyChange,
  onSaved,
  equipmentHref,
  onOpenEquipment,
}: {
  onDirtyChange?: (dirty: boolean) => void;
  onSaved?: () => void;
  equipmentHref: (equipmentId: string) => string;
  onOpenEquipment: (equipmentId: string) => void;
}) {
  const [draft, setDraft] = useState(loadDraft);
  const [dirty, setDirty] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const [displaced, setDisplaced] = useState<readonly DisplacedRow[]>([]);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const floorErrors = validateFloorNames(draft.floors);
  const rowErrors = subsystemErrors(draft);
  const hasErrors =
    Object.keys(floorErrors).length > 0 || Object.keys(rowErrors).length > 0;

  function update(next: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...next }));
    setDirty(true);
    setStatus('');
  }

  async function save() {
    if (saving) return;
    setAttempted(true);
    if (hasErrors) {
      setStatus('尚有錯誤，設定未儲存。');
      return;
    }
    const rows = displacedRows(draft, equipmentHref);
    if (rows.length > 0) {
      setDisplaced(rows);
      setStatus(`還有 ${rows.length} 台設備使用中，設定未儲存。`);
      return;
    }
    const floors = draft.floors.map((item) => ({
      ...item,
      name: item.name.trim(),
    }));
    setSaving(true);
    try {
      await storePlans(floors);
    } catch {
      setStatus('平面圖無法存入瀏覽器，可能是空間不足，設定未儲存。');
      return;
    } finally {
      setSaving(false);
    }
    saveSiteConfig({ floors, subsystemFloors: draft.subsystemFloors });
    saveSubsystemOrder(draft.order);
    for (const id of subsystemIds) setConfigured(id, draft.enabled[id]);
    // 清不掉的舊圖檔只占空間，不影響設定
    prunePlans(floors).catch(() => undefined);
    setDraft((current) => ({ ...current, floors }));
    setDirty(false);
    setAttempted(false);
    setStatus('已儲存。監控總覽與圖控將依配置顯示。');
    onSaved?.();
  }

  return (
    <form
      className="overview"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <SiteFloorList
        floors={draft.floors}
        errors={attempted ? floorErrors : {}}
        usersOf={(floorId) =>
          floorUsers(floorId, draft.subsystemFloors).map(nameOf)
        }
        onChange={(floors) => update({ floors })}
      />
      <SubsystemFloorMatrix
        floors={draft.floors}
        subsystems={sortByOrder(subsystems, draft.order, ({ id }) => id)}
        onOrderChange={(order) => update({ order })}
        subsystemFloors={draft.subsystemFloors}
        enabled={draft.enabled}
        errors={attempted ? rowErrors : {}}
        onFloorsChange={(subsystemFloors) => update({ subsystemFloors })}
        onEnabledChange={(id, value) =>
          update({
            enabled: { ...draft.enabled, [id]: value },
            subsystemFloors:
              value && hasPages(id)
                ? selectAllWhenEmpty(draft.subsystemFloors, id, draft.floors)
                : draft.subsystemFloors,
          })
        }
      />
      <div className="wide site-settings-actions">
        <button className="primary" disabled={saving}>
          儲存案場配置
        </button>
        <output aria-live="polite">
          {status || (dirty ? '有未儲存的變更。' : '')}
        </output>
      </div>
      {displaced.length > 0 && (
        <DisplacedEquipmentDialog
          rows={displaced}
          onOpen={onOpenEquipment}
          onClose={() => setDisplaced([])}
        />
      )}
    </form>
  );
}
