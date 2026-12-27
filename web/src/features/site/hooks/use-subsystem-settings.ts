import { useEffect, useState } from 'react';
import { useSaveSite } from '../api/site-queries';
import { type SiteSettings } from '../api/site-source';
import {
  type DisplacedRow,
  type PlacedEquipment,
} from '../model/placed-equipment';
import { serverFieldErrors } from '../model/server-errors';
import {
  displacedRows,
  saveRefusal,
  subsystemErrors,
} from '../model/site-draft';
import { validatePageNames } from '../model/site-pages';

export type SubsystemSettingsOptions = {
  saved: SiteSettings;
  reload: () => Promise<SiteSettings | undefined>;
  equipmentHref: (equipmentId: string) => string;
  /** 送出時讀取目前的設備；案場模組在設備模組之下，由畫面組合處提供 */
  loadEquipment: () => readonly PlacedEquipment[];
  onDirtyChange?: (dirty: boolean) => void;
  onSaved?: () => void;
};

/** 子系統及頁面的草稿與儲存流程：檢查、伺服器拒絕後的處理、重新讀取。 */
export function useSubsystemSettings({
  saved,
  reload,
  equipmentHref,
  loadEquipment,
  onDirtyChange,
  onSaved,
}: SubsystemSettingsOptions) {
  const [draft, setDraft] = useState(saved);
  const [dirty, setDirty] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [status, setStatus] = useState('');
  const [displaced, setDisplaced] = useState<readonly DisplacedRow[]>([]);
  const [layouts, setLayouts] = useState<readonly string[]>([]);
  const save = useSaveSite();

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const floorErrors = validatePageNames(draft.pages);
  const rowErrors = subsystemErrors(draft);
  const hasErrors =
    Object.keys(floorErrors).length > 0 || Object.keys(rowErrors).length > 0;
  // 伺服器的錯誤路徑以送出時的清單順序為準，內容一改就不再對應，隨即清除
  const server = serverFieldErrors(save.error, draft);

  function update(next: Partial<SiteSettings>) {
    setDraft((current) => ({ ...current, ...next }));
    setDirty(true);
    setStatus('');
    save.reset();
  }

  function block(rows: readonly DisplacedRow[]) {
    setDisplaced(rows);
    setStatus(`還有 ${rows.length} 台設備使用中，設定未儲存。`);
  }

  async function submit(removeLayouts?: boolean) {
    if (save.isPending) return;
    setAttempted(true);
    if (hasErrors) {
      setStatus('尚有錯誤，設定未儲存。');
      return;
    }
    const rows = displacedRows(loadEquipment(), saved, draft, equipmentHref);
    if (rows.length > 0) {
      block(rows);
      return;
    }
    try {
      const result = await save.mutateAsync({ draft, removeLayouts });
      setDraft(result);
      setDirty(false);
      setAttempted(false);
      setStatus('已儲存。監控總覽與圖控將依配置顯示。');
      onSaved?.();
    } catch (error) {
      const refusal = saveRefusal(error, equipmentHref);
      if (refusal.kind === 'equipment') {
        // 本機清單過時，例如另一位工程人員剛新增設備
        block(refusal.rows);
        save.reset();
      } else if (refusal.kind === 'layouts') {
        setLayouts(refusal.places);
        setStatus('設定未儲存。');
        save.reset();
      } else {
        setStatus(
          refusal.kind === 'conflict'
            ? ''
            : '設定未儲存，請依上方提示修正後再試。',
        );
      }
    }
  }

  async function reloadLatest() {
    const latest = await reload();
    if (!latest) return;
    setDraft(latest);
    setDirty(false);
    setAttempted(false);
    setStatus('已重新讀取最新的案場配置。');
    save.reset();
  }

  return {
    draft,
    update,
    dirty,
    status,
    saving: save.isPending,
    error: save.error,
    /** 送出過才顯示本機檢查結果；伺服器回報的錯誤一律顯示 */
    pageErrors: { ...server.pages, ...(attempted ? floorErrors : {}) },
    rowErrors: { ...server.rows, ...(attempted ? rowErrors : {}) },
    submit,
    reloadLatest,
    displaced,
    closeDisplaced: () => setDisplaced([]),
    layouts,
    closeLayouts: () => setLayouts([]),
  };
}
