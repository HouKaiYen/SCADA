import { SegmentedTabs } from '@/shared/ui';
import type { Transform } from '../hooks/use-light-transform';
import { editModes, type EditMode } from '../model/edit-mode';
import { alongAxis } from '../model/lighting';

const shortcuts = [
  ['拖曳空白處', '框選'],
  ['Shift', '多選'],
  ['A', '全選'],
  ['G', '移動'],
  ['X／Y', '鎖定軸向'],
  ['Delete', '刪除'],
  ['Ctrl+Z', '復原'],
  ['Ctrl+Y', '重做'],
] as const;

/** 編輯模式與快捷鍵說明；移動中改顯示位移。 */
export function LightCanvasToolbar({
  mode,
  onModeChange,
  transform,
}: {
  mode: EditMode;
  onModeChange: (mode: EditMode) => void;
  transform?: Transform;
}) {
  const [dx, dy] = transform
    ? alongAxis(transform.offset.x, transform.offset.y, transform.axis)
    : [0, 0];

  return (
    <div className="light-canvas__toolbar">
      <SegmentedTabs
        label="編輯模式"
        options={editModes.map(({ mode: value, label }, index) => ({
          value,
          label: (
            <>
              {label} <kbd>{index + 1}</kbd>
            </>
          ),
        }))}
        value={mode}
        onChange={onModeChange}
      />
      <p aria-live="polite">
        {transform && (transform.moved || transform.kind === 'grab') ? (
          <>
            <strong>
              {transform.axis
                ? `沿 ${transform.axis.toUpperCase()} 軸移動`
                : '移動中'}
              ：X {Math.round(dx)}、Y {Math.round(-dy)}
            </strong>
            <span>X／Y 鎖定軸向</span>
            <span>Esc 取消</span>
          </>
        ) : (
          shortcuts.map(([key, label]) => (
            <span key={key}>
              <kbd>{key}</kbd> {label}
            </span>
          ))
        )}
      </p>
    </div>
  );
}
