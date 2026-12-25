import { useState } from 'react';
import {
  loadGraphicLayout,
  saveFailure,
  saveGraphicLayout,
  type GraphicLayout,
} from '@/features/graphics';
import type { SitePage } from '@/features/site';

/** 目前頁面尚未儲存的圖控版面與儲存狀態。 */
export function useGraphicLayout(subsystemId: string, initialFloor: SitePage) {
  const [layout, setLayout] = useState(() =>
    loadGraphicLayout(subsystemId, initialFloor),
  );
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string>();

  async function save(floor: SitePage) {
    try {
      await saveGraphicLayout(subsystemId, floor, layout);
      setDirty(false);
      setSaved(true);
      setSaveError(undefined);
    } catch (error) {
      setSaveError(saveFailure(error));
    }
  }

  function updateLayout(change: (current: GraphicLayout) => GraphicLayout) {
    setLayout(change);
    setDirty(true);
    setSaved(false);
  }

  /** 改用該頁已儲存的版面，放棄未儲存的變更。 */
  function load(floor: SitePage) {
    setLayout(loadGraphicLayout(subsystemId, floor));
    setDirty(false);
    setSaved(false);
  }

  return {
    layout,
    dirty,
    setDirty,
    saved,
    saveError,
    clearSaveError: () => setSaveError(undefined),
    save,
    updateLayout,
    load,
  };
}
