import { useEffect } from 'react';
import { arrows, editModes, type EditMode } from '../model/edit-mode';
import type { Operation } from '../model/light-transform';

export type LightCommands = {
  /** 切換物件與編輯模式；本頁沒有區域時不提供 */
  readonly toggleEditing?: () => void;
  readonly changeMode: (mode: EditMode) => void;
  readonly armMarquee: () => void;
  readonly selectAll: () => void;
  readonly selectNone: () => void;
  readonly invert: () => void;
  readonly begin: (operation: Operation) => void;
  readonly duplicate: () => void;
  readonly remove: () => void;
  readonly nudge: (dx: number, dy: number, repeat: boolean) => void;
};

const operations: Partial<Record<string, Operation>> = {
  KeyG: 'move',
  KeyR: 'rotate',
  KeyS: 'scale',
};

const isTyping = (target: EventTarget | null) =>
  target instanceof Element && target.closest('input, select, textarea');

/** 焦點在圖面或沒有焦點時才攔截 Tab，其他地方照常移動焦點。 */
const isOnCanvas = (target: EventTarget | null) =>
  target === document.body ||
  target === window ||
  (target instanceof Element && target.closest('.light-canvas') !== null);

function commandOf(event: KeyboardEvent, commands: LightCommands) {
  const { code, shiftKey } = event;
  if (event.ctrlKey || event.metaKey)
    return code === 'KeyI' && !event.altKey ? commands.invert : undefined;
  if (event.altKey) return code === 'KeyA' ? commands.selectNone : undefined;
  if (code === 'Tab')
    return !shiftKey && isOnCanvas(event.target)
      ? commands.toggleEditing
      : undefined;
  if (shiftKey && code === 'KeyD') return commands.duplicate;

  const mode = editModes.find((item) => item.code === code)?.mode;
  if (mode) return () => commands.changeMode(mode);
  const operation = operations[code];
  if (operation) return () => commands.begin(operation);
  const arrow = arrows[code];
  if (arrow) {
    const step = shiftKey ? 20 : 2;
    return () => commands.nudge(arrow[0] * step, arrow[1] * step, event.repeat);
  }
  if (code === 'KeyB') return commands.armMarquee;
  if (code === 'KeyA') return commands.selectAll;
  if (code === 'Escape') return commands.selectNone;
  if (code === 'KeyX' || code === 'Delete') return commands.remove;
  return undefined;
}

/** 照明編輯的鍵盤操作；以實體鍵位判斷，中文輸入法開啟時也能使用。 */
export function useLightShortcuts(commands: LightCommands) {
  // 每次繪製後重新註冊，讓快捷鍵使用最新的選取
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (isTyping(event.target)) return;
      const command = commandOf(event, commands);
      if (!command) return;
      event.preventDefault();
      command();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });
}
