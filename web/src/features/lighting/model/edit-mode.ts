/** 區域形狀的編輯模式與切換用的實體按鍵。 */
export const editModes = [
  { mode: 'vertex', label: '點', code: 'Digit1' },
  { mode: 'edge', label: '線', code: 'Digit2' },
  { mode: 'face', label: '面', code: 'Digit3' },
] as const;

export type EditMode = (typeof editModes)[number]['mode'];

/** 方向鍵的移動方向。 */
export const arrows: Partial<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
