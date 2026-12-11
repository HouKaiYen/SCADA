import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { StatusMarker } from '../../shared/ui/StatusMarker';
import type { BoardEntry } from './board-context';
import type { TileDisplay } from './point-board';
import type { TileView } from './use-board-view';
import '../../shared/ui/status-marker.css';

/** tone：重大、一般、提示為觸發中的等級，offline 為無法判斷 */
export type TileTone = 'normal' | 'offline' | '重大' | '一般' | '提示';

/**
 * 一格：圖示、圖示＋名稱、圖示＋名稱＋狀態，或整張卡片。
 * 監控時點選開啟明細；卡片模式直接操作卡片內的開關。
 */
export function BoardTile({
  entry,
  display,
  view,
  pending,
  selected,
  onSelect,
  card,
  actions,
  style,
  rootProps,
  inert,
}: {
  entry: BoardEntry;
  display: TileDisplay;
  view: TileView;
  pending?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  /** 卡片模式的內容 */
  card?: ReactNode;
  /** 工程區的調整按鈕 */
  actions?: ReactNode;
  style?: CSSProperties;
  /** 工程區：卡片照樣顯示開關與設定值，但不可操作 */
  inert?: boolean;
  /** 工程區拖曳等事件 */
  rootProps?: HTMLAttributes<HTMLLIElement> & {
    [key: `data-${string}`]: string | boolean | undefined;
  };
}) {
  const label = `${entry.name}：${view.status}${pending ? '，未確認' : ''}`;
  const marker = <StatusMarker {...view.marker} />;
  const summary =
    display === 'card' ? (
      <div className="board-tile__head">
        {marker}
        <strong>{entry.name}</strong>
        <span className="board-tile__status">{view.status}</span>
      </div>
    ) : (
      <>
        {marker}
        {display !== 'icon' && <strong>{entry.name}</strong>}
        {display === 'status' && (
          <span className="board-tile__status">
            {view.status}
            {pending && '・未確認'}
          </span>
        )}
      </>
    );
  return (
    <li
      className="board-tile"
      data-display={display}
      data-tone={view.tone}
      data-pending={pending || undefined}
      data-selected={selected || undefined}
      title={`${entry.name}（${entry.detail}）`}
      style={style}
      {...rootProps}
    >
      {onSelect && display !== 'card' ? (
        <button
          type="button"
          className="board-tile__body"
          aria-label={label}
          aria-pressed={selected}
          onClick={onSelect}
        >
          {summary}
        </button>
      ) : (
        <div
          className="board-tile__body"
          aria-label={display === 'icon' ? label : undefined}
        >
          {summary}
        </div>
      )}
      {display === 'card' && (
        <div className="board-tile__card" inert={inert}>
          {card}
        </div>
      )}
      {actions && <div className="board-tile__actions">{actions}</div>}
    </li>
  );
}
