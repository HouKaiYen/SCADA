import { groupOfKind, nodePalette, shortKindName } from '../model/rule-catalog';
import type { NodeKind } from '../model/rule-graph';

/** 畫布上方的節點元件列與檢視控制。 */
export function CanvasToolbar({
  readOnly,
  zoom,
  onZoom,
  onAdd,
  onArrange,
}: {
  readOnly: boolean;
  zoom: number;
  onZoom: (next: number | ((value: number) => number)) => void;
  onAdd: (kind: NodeKind) => void;
  onArrange: () => void;
}) {
  return (
    <div className="rule-canvas-toolbar">
      {!readOnly &&
        nodePalette.map((group) => (
          <span
            key={group.label}
            className="rule-palette"
            data-group={groupOfKind(group.kinds[0])}
          >
            <small>{group.label}</small>
            {group.kinds.map((kind) => (
              <button key={kind} type="button" onClick={() => onAdd(kind)}>
                ＋{shortKindName(kind)}
              </button>
            ))}
          </span>
        ))}
      <span className="rule-canvas-toolbar__view">
        {!readOnly && (
          <button type="button" onClick={onArrange}>
            自動排列
          </button>
        )}
        <button
          type="button"
          aria-label="縮小"
          onClick={() =>
            onZoom((value) => Math.max(0.5, +(value - 0.1).toFixed(1)))
          }
        >
          −
        </button>
        <button type="button" onClick={() => onZoom(1)}>
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          aria-label="放大"
          onClick={() =>
            onZoom((value) => Math.min(1.5, +(value + 0.1).toFixed(1)))
          }
        >
          ＋
        </button>
      </span>
    </div>
  );
}
