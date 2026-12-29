/** 編輯模式中選取的元素。 */
export type EditMode = 'vertex' | 'edge' | 'face';
/** 物件模式選取整個燈具；其餘為編輯模式，只改區域的形狀。 */
export type EditorMode = 'object' | EditMode;

/** 編輯模式與切換用的實體按鍵。 */
export const editModes = [
  { mode: 'vertex', label: '點', key: '1', code: 'Digit1' },
  { mode: 'edge', label: '線', key: '2', code: 'Digit2' },
  { mode: 'face', label: '面', key: '3', code: 'Digit3' },
] as const;

/** 方向鍵的移動方向。 */
export const arrows: Partial<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
