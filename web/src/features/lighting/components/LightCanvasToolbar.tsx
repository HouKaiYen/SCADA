import { SegmentedTabs } from '@/shared/ui';
import type { Transform } from '../hooks/use-light-transform';
import { editModes, type EditorMode } from '../model/edit-mode';
import { amountOf } from '../model/light-transform';

type Hints = readonly (readonly [key: string, label: string])[];

const common: Hints = [
  ['B／拖曳', '框選'],
  ['Shift', '加選'],
  ['Ctrl', '減選'],
  ['A', '全選'],
  ['G', '移動'],
  ['R', '旋轉'],
  ['S', '縮放'],
];
const objectHints: Hints = [
  ['Tab', '編輯形狀'],
  ...common,
  ['Shift+D', '複製'],
  ['X', '刪除'],
  ['Ctrl+Z', '復原'],
];
const editHints: Hints = [
  ['Tab', '回到物件'],
  ...common,
  ['X', '刪除'],
  ['Ctrl+Z', '復原'],
];

const modeOptions = [
  { value: 'object' as EditorMode, label: '物件' },
  ...editModes.map(({ mode, label, key }) => ({
    value: mode as EditorMode,
    label: (
      <>
        {label} <kbd>{key}</kbd>
      </>
    ),
  })),
];

const labels = { move: '移動', rotate: '旋轉', scale: '縮放' } as const;

function amountText(transform: Transform) {
  const [first, second] = amountOf(transform);
  if (transform.operation === 'rotate') return `${Math.round(first)}°`;
  if (transform.operation === 'scale')
    return first === second
      ? `${first.toFixed(2)} 倍`
      : `X ${first.toFixed(2)}、Y ${second.toFixed(2)} 倍`;
  return `X ${Math.round(first)}、Y ${Math.round(second)}`;
}

/** 目前狀態；沒有進行中的操作時為空值。 */
function Status({
  transform,
  armed,
}: {
  transform?: Transform;
  armed: boolean;
}) {
  if (transform && (transform.moved || transform.kind === 'grab')) {
    const { operation, axis, typed } = transform;
    return (
      <>
        <strong>
          {axis
            ? `沿 ${axis.toUpperCase()} 軸${labels[operation]}`
            : `${labels[operation]}中`}
          ：{amountText(transform)}
        </strong>
        {typed && <span>輸入 {typed}</span>}
        {operation !== 'rotate' && (
          <span>
            <kbd>X</kbd>／<kbd>Y</kbd> 鎖定軸向
          </span>
        )}
        <span>可輸入數值</span>
        <span>
          <kbd>Enter</kbd> 完成
        </span>
        <span>
          <kbd>Esc</kbd>／右鍵 取消
        </span>
      </>
    );
  }
  if (armed)
    return (
      <>
        <strong>框選：在圖面上拖曳範圍</strong>
        <span>
          <kbd>Esc</kbd>／右鍵 取消
        </span>
      </>
    );
  return null;
}

/** 模式切換與快捷鍵說明；各種說明疊在同一格並保留位置，切換時圖面不跳動。 */
export function LightCanvasToolbar({
  mode,
  onModeChange,
  transform,
  armed,
}: {
  mode: EditorMode;
  onModeChange: (mode: EditorMode) => void;
  transform?: Transform;
  armed: boolean;
}) {
  const busy =
    armed ||
    (transform !== undefined && (transform.moved || transform.kind === 'grab'));
  const hints = (items: Hints, shown: boolean) => (
    <p data-hidden={!shown} aria-hidden={!shown}>
      {items.map(([key, label]) => (
        <span key={key}>
          <kbd>{key}</kbd> {label}
        </span>
      ))}
    </p>
  );

  return (
    <div className="light-canvas__toolbar">
      <SegmentedTabs
        label="編輯模式"
        options={modeOptions}
        value={mode}
        onChange={onModeChange}
      />
      <div className="light-canvas__hints">
        {hints(objectHints, !busy && mode === 'object')}
        {hints(editHints, !busy && mode !== 'object')}
        <p aria-live="polite">
          <Status transform={transform} armed={armed} />
        </p>
      </div>
    </div>
  );
}
