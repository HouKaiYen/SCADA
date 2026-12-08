import { useEffect, useState } from 'react';
import { SiteFloorList } from '../site/SiteFloorList';
import { SubsystemFloorMatrix } from '../site/SubsystemFloorMatrix';
import {
  loadSiteConfig,
  saveSiteConfig,
  type SiteConfig,
} from '../site/site-floor-store';
import { floorUsers, validateFloorNames } from '../site/site-floors';
import { isConfigured, setConfigured, subsystems } from './preview-subsystems';
import './preview-subsystems.css';

const subsystemIds = subsystems.map((item) => item.id);

type Draft = SiteConfig & { readonly enabled: Record<string, boolean> };

function loadDraft(): Draft {
  return {
    ...loadSiteConfig(subsystemIds),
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
          draft.enabled[id] && (draft.subsystemFloors[id] ?? []).length === 0,
      )
      .map((id) => [id, '已啟用的子系統至少需配置一個樓層']),
  );
}

const nameOf = (id: string) =>
  subsystems.find((item) => item.id === id)?.name ?? id;

/** 樓層及子系統：案場樓層與子系統樓層配置。 */
export function PreviewSubsystemSettings({
  onDirtyChange,
  onSaved,
}: {
  onDirtyChange?: (dirty: boolean) => void;
  onSaved?: () => void;
} = {}) {
  const [draft, setDraft] = useState(loadDraft);
  const [dirty, setDirty] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [status, setStatus] = useState('');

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

  function save() {
    setAttempted(true);
    if (hasErrors) {
      setStatus('尚有錯誤，設定未儲存。');
      return;
    }
    const floors = draft.floors.map((item) => ({
      ...item,
      name: item.name.trim(),
    }));
    saveSiteConfig({ floors, subsystemFloors: draft.subsystemFloors });
    for (const id of subsystemIds) setConfigured(id, draft.enabled[id]);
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
        save();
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
        subsystems={subsystems}
        subsystemFloors={draft.subsystemFloors}
        enabled={draft.enabled}
        errors={attempted ? rowErrors : {}}
        onFloorsChange={(subsystemFloors) => update({ subsystemFloors })}
        onEnabledChange={(id, value) =>
          update({ enabled: { ...draft.enabled, [id]: value } })
        }
      />
      <div className="wide site-settings-actions">
        <button className="primary">儲存案場配置</button>
        <output aria-live="polite">
          {status || (dirty ? '有未儲存的變更。' : '')}
        </output>
      </div>
    </form>
  );
}
