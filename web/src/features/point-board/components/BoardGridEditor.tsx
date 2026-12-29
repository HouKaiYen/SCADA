import type { CSSProperties } from 'react';
import { DeviceCard } from '@/shared/floor-plan';
import { AlarmRows } from './AlarmRows';
import {
  type BoardContext,
  type BoardEntry,
  resolveItem,
} from '../model/board-context';
import {
  columnsOf,
  displayOf,
  gridStyle,
  placeTile,
} from '../model/board-grid';
import { BoardTile } from './BoardTile';
import {
  itemKey,
  sameItem,
  type BoardItem,
  type BoardSection,
  type PointBoard,
} from '../model/point-board';
import { useBoardView } from '../hooks/use-board-view';
import { gridPitch, tileMinSpan } from '../model/tile-measure';
import { useGridDrag } from '../hooks/use-grid-drag';

/** 與 CSS 的 --board-row、--board-gap 一致 */
export const boardRow = 44;
export const boardGap = 6;

/** 工程區的分區格線：拖曳移動、拉右下角調整大小、方向鍵微調。 */
export function BoardGridEditor({
  context,
  board,
  section,
  selected,
  onSelect,
  onChange,
}: {
  context: BoardContext;
  board: PointBoard;
  section: BoardSection;
  selected?: BoardItem;
  onSelect: (item: BoardItem | undefined) => void;
  onChange: (board: PointBoard) => void;
}) {
  const view = useBoardView(context, [], { preview: true });
  const columns = columnsOf(section);
  const itemOf = (key: string) =>
    section.items.find((item) => itemKey(item) === key);
  const { grid, preview, isDragging, handlers, nudge } = useGridDrag({
    columns,
    row: boardRow,
    gap: boardGap,
    // 縮小時不截斷文字、卡片不需捲動
    minSpan: (key, element, w) => {
      const item = itemOf(key);
      const gridElement = element.closest('.board-grid');
      return item && gridElement
        ? tileMinSpan(
            element,
            displayOf(section, item),
            gridPitch(gridElement, columns),
            w,
          )
        : { w: 1, h: 1 };
    },
    canPlace: (key, rect) => {
      const item = itemOf(key);
      return !!item && placeTile(board, section.id, item, rect) !== board;
    },
    onPlace: (key, rect) => {
      const item = itemOf(key);
      if (item) onChange(placeTile(board, section.id, item, rect));
    },
    onClick: (key) => {
      const item = itemOf(key);
      onSelect(item && selected && sameItem(selected, item) ? undefined : item);
    },
  });
  const entries = section.items.flatMap(
    (item) => resolveItem(context, item) ?? [],
  );
  const card = (entry: BoardEntry) => {
    const { device } = view.view(entry);
    return device ? (
      <DeviceCard device={device} />
    ) : (
      <AlarmRows rows={entry.alarms} showPoint stateOf={view.stateOf} />
    );
  };

  return (
    <ul
      ref={grid}
      className="board-grid"
      data-editing
      style={{ '--board-columns': columns } as CSSProperties}
    >
      {entries.map((entry: BoardEntry) => {
        const key = itemKey(entry.item);
        const isSelected = !!selected && sameItem(selected, entry.item);
        return (
          <BoardTile
            key={key}
            entry={entry}
            display={displayOf(section, entry.item)}
            view={view.view(entry)}
            selected={isSelected}
            card={card(entry)}
            inert
            style={gridStyle(section, entry.item)}
            rootProps={{
              tabIndex: 0,
              'aria-label': `${entry.name}，拖曳移動，Shift 加方向鍵調整大小`,
              'aria-pressed': isSelected,
              'data-grid-item': true,
              'data-item-key': key,
              'data-dragging': isDragging(key) || undefined,
              ...handlers(key),
              onKeyDown: (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelect(isSelected ? undefined : entry.item);
                } else nudge(event, key, entry.item.at);
              },
            }}
            actions={
              <span
                className="board-tile__resize grid-resize"
                aria-hidden="true"
              />
            }
          />
        );
      })}
      {preview && (
        <li
          className="board-grid__ghost"
          data-invalid={!preview.valid || undefined}
          aria-hidden="true"
          style={preview.style}
        />
      )}
    </ul>
  );
}
