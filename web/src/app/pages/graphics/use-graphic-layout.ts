import { useState } from 'react';
import {
  loadGraphicLayout,
  saveFailure,
  saveGraphicLayout,
  type GraphicLayout,
} from '@/features/graphics';
import type { SitePage } from '@/features/site';

/**
 * 目前頁面尚未儲存的圖控版面與儲存狀態。
 * version 為已讀到的版面版本，讀到前為 undefined，此時沒有版面可編輯；改變時改用新讀到的內容。
 */
export function useGraphicLayout(
  subsystemId: string,
  floor: SitePage,
  version: string | undefined,
) {
  const [opened, setOpened] = useState<{
    readonly key: string;
    readonly layout: GraphicLayout;
  }>();
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const key = version === undefined ? undefined : `${floor.id}@${version}`;

  function reset() {
    setDirty(false);
    setSaved(false);
    setSaveError(undefined);
  }

  if (key !== undefined && opened?.key !== key) {
    setOpened({ key, layout: loadGraphicLayout(subsystemId, floor) });
    reset();
  }

  async function save(layout: GraphicLayout) {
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
    setOpened(
      (current) => current && { ...current, layout: change(current.layout) },
    );
    setDirty(true);
    setSaved(false);
  }

  /** 離開這一頁，放棄未儲存的變更；回來時重新取用已儲存的版面。 */
  function leave() {
    setOpened(undefined);
    reset();
  }

  return {
    layout: opened?.key === key ? opened?.layout : undefined,
    dirty,
    setDirty,
    saved,
    saveError,
    save,
    updateLayout,
    leave,
  };
}

export type GraphicLayoutDraft = ReturnType<typeof useGraphicLayout>;
