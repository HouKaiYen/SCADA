import type { CSSProperties, ReactNode } from 'react';
import type { BoardEntry } from '../model/board-context';
import { columnsOf, displayOf, gridStyle } from '../model/board-grid';
import { BoardTile } from './BoardTile';
import type { BoardSection } from '../model/point-board';
import type { TileView } from '../model/tile-view';

/** 一個分區的格子，依分區格線排列；監控與版面預覽共用。 */
export function SectionTiles({
  section,
  entries,
  viewOf,
  cardOf,
  isPending,
  selectedKey,
  onSelect,
  inert,
}: {
  section: BoardSection;
  entries: readonly BoardEntry[];
  viewOf: (entry: BoardEntry) => TileView;
  cardOf: (entry: BoardEntry) => ReactNode;
  isPending?: (entry: BoardEntry) => boolean;
  selectedKey?: string;
  onSelect?: (key: string | undefined) => void;
  /** 版面預覽：不可操作 */
  inert?: boolean;
}) {
  return (
    <ul
      className="board-grid"
      style={{ '--board-columns': columnsOf(section) } as CSSProperties}
    >
      {entries.map((entry) => (
        <BoardTile
          key={entry.key}
          entry={entry}
          display={displayOf(section, entry.item)}
          view={viewOf(entry)}
          pending={isPending?.(entry)}
          selected={entry.key === selectedKey}
          onSelect={
            onSelect &&
            (() => onSelect(entry.key === selectedKey ? undefined : entry.key))
          }
          card={cardOf(entry)}
          inert={inert}
          style={gridStyle(section, entry.item)}
        />
      ))}
    </ul>
  );
}
