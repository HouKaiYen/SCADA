import type { PagePlacement } from '@/features/equipment';
import { confirmAction } from '@/shared/ui';
import { AddItem } from './AddBoardItem';
import { autoArrange } from '../model/auto-arrange';
import type { BoardContext } from '../model/board-context';
import {
  columnsOf,
  defaultDisplay,
  setSectionColumns,
  setSectionDisplay,
} from '../model/board-grid';
import {
  fitSection,
  pageColumns,
  placeSection,
  unplaceSection,
} from '../model/board-layout';
import {
  addItem,
  isOnBoard,
  moveSection,
  moveToSection,
  removeSection,
  renameSection,
  type BoardItem,
  type BoardSection,
  type PointBoard,
  type TileDisplay,
} from '../model/point-board';
import { displayNames, displays } from './display-options';

const columnChoices = [4, 6, 8, 12, 16, 24];

/** 選取分區後的設定：標題、格線、位置大小、順序，以及加入格子。 */
export function SectionSettings({
  context,
  board,
  placed,
  section,
  page,
  onChange,
  onRemoved,
}: {
  context: BoardContext;
  board: PointBoard;
  /** 已存入這張總表的格子 */
  placed: readonly BoardItem[];
  section: BoardSection;
  /** 這張總表 */
  page: PagePlacement;
  onChange: (board: PointBoard) => void;
  onRemoved: () => void;
}) {
  const index = board.findIndex(({ id }) => id === section.id);
  const layout = section.layout;
  const title = section.title || '未命名分區';
  return (
    <div className="tile-settings" role="group" aria-label={`${title} 設定`}>
      <label>
        分區標題
        <input
          value={section.title}
          placeholder="可留空"
          onChange={(event) =>
            onChange(renameSection(board, section.id, event.target.value))
          }
        />
      </label>
      <label>
        欄數
        <select
          value={columnsOf(section)}
          onChange={(event) =>
            onChange(
              setSectionColumns(
                board,
                section.id,
                Number(event.currentTarget.value),
              ),
            )
          }
        >
          {columnChoices.map((count) => (
            <option key={count} value={count}>
              {count}
            </option>
          ))}
        </select>
      </label>
      <label>
        預設顯示
        <select
          value={section.display ?? defaultDisplay}
          onChange={(event) =>
            onChange(
              setSectionDisplay(
                board,
                section.id,
                event.currentTarget.value as TileDisplay,
              ),
            )
          }
        >
          {displays.map((display) => (
            <option key={display} value={display}>
              {displayNames[display]}
            </option>
          ))}
        </select>
      </label>
      {layout ? (
        <>
          {(['x', 'y', 'w', 'h'] as const).map((key) => (
            <label key={key}>
              {{ x: '欄', y: '列', w: '寬', h: '高' }[key]}
              <input
                type="number"
                min={1}
                max={key === 'x' || key === 'w' ? pageColumns : undefined}
                value={layout[key]}
                onChange={(event) =>
                  onChange(
                    placeSection(
                      board,
                      section.id,
                      fitSection({
                        ...layout,
                        [key]: event.currentTarget.valueAsNumber || 1,
                      }),
                    ),
                  )
                }
              />
            </label>
          ))}
          <button
            type="button"
            onClick={() => onChange(unplaceSection(board, section.id))}
          >
            改為自動排列
          </button>
        </>
      ) : (
        <span className="hint">
          佔整列、高度依內容；拖曳標題列即可固定位置，拉右下角調整大小。
        </span>
      )}
      <button
        type="button"
        title="依名稱與狀態的文字寬度調整格子大小並重新排列"
        onClick={() => onChange(autoArrange(board, section.id))}
      >
        自動排版
      </button>
      <button
        type="button"
        aria-label={`${title} 往前`}
        disabled={index === 0}
        onClick={() => onChange(moveSection(board, section.id, -1))}
      >
        往前
      </button>
      <button
        type="button"
        aria-label={`${title} 往後`}
        disabled={index === board.length - 1}
        onClick={() => onChange(moveSection(board, section.id, 1))}
      >
        往後
      </button>
      <button
        type="button"
        onClick={async () => {
          if (
            section.items.length &&
            !(await confirmAction({
              action: '刪除',
              message: `刪除「${title}」及其中 ${section.items.length} 格？`,
              danger: true,
            }))
          )
            return;
          onChange(removeSection(board, section.id));
          onRemoved();
        }}
      >
        刪除分區
      </button>
      <AddItem
        context={context}
        board={board}
        placed={placed}
        page={page}
        section={section}
        onAdd={(item) =>
          onChange(
            isOnBoard(board, item)
              ? moveToSection(board, item, section.id)
              : addItem(board, section.id, item),
          )
        }
      />
    </div>
  );
}
