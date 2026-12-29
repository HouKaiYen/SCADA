import { useState } from 'react';
import type { EditMode, EditorMode } from '../model/edit-mode';
import { snapPicks, type Picks } from '../model/light-selection';
import type { Light } from '../model/lighting';

type EditSession = {
  /** 進入編輯時選取的燈具；選取改變即離開編輯 */
  readonly selectedIds: readonly string[];
  readonly areaIds: readonly string[];
  readonly picks: Picks;
};

/** 物件與編輯模式：物件模式的選取由使用端保存，編輯模式只選取區域的角點。 */
export function useLightSelection({
  lights,
  selectedIds,
  onSelect,
}: {
  lights: readonly Light[];
  selectedIds: readonly string[];
  onSelect: (ids: readonly string[]) => void;
}) {
  const [editMode, setEditMode] = useState<EditMode>('vertex');
  const [session, setSession] = useState<EditSession>();
  const editing =
    session &&
    session.selectedIds.length === selectedIds.length &&
    session.selectedIds.every((id) => selectedIds.includes(id))
      ? lights.filter(({ id }) => session.areaIds.includes(id))
      : [];
  const isEditing = editing.length > 0;
  const mode: EditorMode = isEditing ? editMode : 'object';
  // 復原後角點可能已不存在
  const picks: Picks =
    session && isEditing
      ? snapPicks(editing, session.picks, 'vertex')
      : selectedIds.map((id) => ({ id }));

  function select(next: Picks) {
    if (session && isEditing) setSession({ ...session, picks: next });
    else onSelect(next.map(({ id }) => id));
  }

  /** 編輯選取的區域；沒有選取區域時編輯本頁全部區域。 */
  function changeMode(next: EditorMode) {
    if (next === 'object') {
      setSession(undefined);
      return;
    }
    setEditMode(next);
    if (session && isEditing) {
      setSession({ ...session, picks: snapPicks(editing, picks, next) });
      return;
    }
    const areas = lights.filter(({ kind }) => kind === 'area');
    const chosen = areas.filter(({ id }) => selectedIds.includes(id));
    const areaIds = (chosen.length ? chosen : areas).map(({ id }) => id);
    setSession({ selectedIds, areaIds, picks: [] });
  }

  return {
    mode,
    /** 目前可選取的燈具；編輯模式只有編輯中的區域 */
    selectable: isEditing ? editing : lights,
    picks,
    select,
    changeMode,
    toggleEditing: () => changeMode(isEditing ? 'object' : editMode),
  };
}
