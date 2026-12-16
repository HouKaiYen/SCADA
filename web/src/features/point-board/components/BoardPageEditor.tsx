import type { BoardContext } from '../model/board-context';
import { BoardGridEditor } from './BoardGridEditor';
import {
  fitSection,
  pageColumns,
  pageGap,
  pageRow,
  placeSection,
  sectionStyle,
} from '../model/board-layout';
import type { BoardItem, PointBoard } from '../model/point-board';
import { useGridDrag } from '../hooks/use-grid-drag';

/**
 * 所見即所得的點位總表編輯：分區放在整頁格線上（拖曳標題列移動、拉右下角調整大小），
 * 分區內直接拖曳格子。分區外框與監控畫面相同，設定放在格線之外，不影響版面。
 */
export function BoardPageEditor({
  context,
  board,
  selectedSectionId,
  selectedItem,
  onSelectSection,
  onSelectTile,
  onChange,
}: {
  context: BoardContext;
  board: PointBoard;
  selectedSectionId?: string;
  selectedItem?: BoardItem;
  onSelectSection: (sectionId: string | undefined) => void;
  onSelectTile: (sectionId: string, item: BoardItem | undefined) => void;
  onChange: (board: PointBoard) => void;
}) {
  const { grid, preview, isDragging, handlers, nudge } = useGridDrag({
    columns: pageColumns,
    row: pageRow,
    gap: pageGap,
    fit: fitSection,
    canPlace: (id, rect) => placeSection(board, id, rect) !== board,
    onPlace: (id, rect) => {
      onChange(placeSection(board, id, rect));
      onSelectSection(id);
    },
    onClick: (id) => onSelectSection(id),
  });

  return (
    <div ref={grid} className="board-page" data-editing>
      {board.map((section) => {
        const title = section.title || '未命名分區';
        const selected = section.id === selectedSectionId;
        return (
          <section
            key={section.id}
            className="board-section"
            data-section-id={section.id}
            data-grid-item
            data-selected={selected || undefined}
            data-dragging={isDragging(section.id) || undefined}
            style={sectionStyle(section)}
          >
            <h2
              className="board-section__title board-section__handle"
              data-empty={!section.title || undefined}
              tabIndex={0}
              aria-label={`分區 ${title}，拖曳移動，Shift 加方向鍵調整大小`}
              aria-pressed={selected}
              {...handlers(section.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelectSection(section.id);
                } else nudge(event, section.id, section.layout);
              }}
            >
              {section.title || '未命名分區'}
            </h2>
            <BoardGridEditor
              context={context}
              board={board}
              section={section}
              selected={selected ? selectedItem : undefined}
              onSelect={(item) => onSelectTile(section.id, item)}
              onChange={onChange}
            />
            <span
              className="grid-resize board-section__resize"
              aria-hidden="true"
              {...handlers(section.id)}
            />
          </section>
        );
      })}
      {preview && (
        <div
          className="board-grid__ghost"
          data-invalid={!preview.valid || undefined}
          aria-hidden="true"
          style={preview.style}
        />
      )}
    </div>
  );
}
