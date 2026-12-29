import { useEffect, useState } from 'react';
import { switchIdsOf } from '../model/lighting-controls';
import { type LightingSwitch } from '../model/lighting';

/**
 * 設備與圖面範圍互相對照：滑鼠移到設備卡片或圖面上的範圍、鍵盤聚焦開關、觸控卡片時標示；
 * 點一下固定（再點取消，或按 Esc），固定的設備在沒有其他對象時持續標示。
 */
export function useLightingFocus(switches: readonly LightingSwitch[]) {
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const [touched, setTouched] = useState<string>();
  const [selected, setSelected] = useState<string>();

  useEffect(() => {
    const clear = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelected(undefined);
    };
    window.addEventListener('keydown', clear);
    return () => window.removeEventListener('keydown', clear);
  }, []);

  const activeEquipment = hovered ?? focused ?? touched ?? selected;
  const previewed = switchIdsOf(activeEquipment, switches);
  return {
    activeEquipment,
    selected,
    /** 正在標示範圍的開關 */
    previewed,
    active: switches.find(({ id }) => previewed.includes(id)),
    hover: setHovered,
    touch: setTouched,
    focusSwitch: (switchId: string | undefined) =>
      setFocused(switches.find(({ id }) => id === switchId)?.equipmentId),
    select: (equipmentId: string) =>
      setSelected((current) =>
        current === equipmentId ? undefined : equipmentId,
      ),
  };
}
