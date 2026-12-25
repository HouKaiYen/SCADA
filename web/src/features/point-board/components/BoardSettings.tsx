import type { PagePlacement } from '@/features/equipment';
import { AddItem } from './AddBoardItem';
import { autoArrange } from '../model/auto-arrange';
import { boundToContent } from '../model/tile-measure';
import { resolveItem, type BoardContext } from '../model/board-context';
import {
  columnsOf,
  defaultDisplay,
  displayOf,
  placeTile,
  setSectionColumns,
  setSectionDisplay,
  setTileDisplay,
  unplaceTile,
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
  itemKey,
  moveItem,
  moveSection,
  moveToSection,
  removeItem,
  removeSection,
  renameSection,
  sameItem,
  type BoardItem,
  type BoardSection,
  type PointBoard,
  type TileDisplay,
} from '../model/point-board';

export const displayNames: Record<TileDisplay, string> = {
  icon: '圖示',
  name: '圖示＋名稱',
  status: '圖示＋名稱＋狀態',
  card: '卡片（可操作）',
};
export const displays = Object.keys(displayNames) as TileDisplay[];
export const columnChoices = [4, 6, 8, 12, 16, 24];

/** 選取格子後的設定：顯示方式、位置大小、順序與分區。 */
export function TileSettings({
  context,
  board,
  section,
  item,
  onChange,
  onDone,
}: {
  context: BoardContext;
  board: PointBoard;
  section: BoardSection;
  item: BoardItem;
  onChange: (board: PointBoard) => void;
  onDone: () => void;
}) {
  const entry = resolveItem(context, item);
  if (!entry) return null;
  const index = section.items.findIndex((other) => sameItem(other, item));
  const at = item.at;
  const field = (key: keyof NonNullable<typeof at>, label: string) =>
    at && (
      <label>
        {label}
        <input
          type="number"
          min={1}
          max={key === 'x' || key === 'w' ? columnsOf(section) : undefined}
          value={at[key]}
          onChange={(event) =>
            onChange(
              placeTile(
                board,
                section.id,
                item,
                // 縮小時不截斷文字、卡片不需捲動
                boundToContent(
                  section.id,
                  itemKey(item),
                  displayOf(section, item),
                  columnsOf(section),
                  { ...at, [key]: event.currentTarget.valueAsNumber || 1 },
                ),
              ),
            )
          }
        />
      </label>
    );
  return (
    <div
      className="tile-settings"
      role="group"
      aria-label={`${entry.name} 設定`}
    >
      <strong>{entry.name}</strong>
      <label>
        顯示方式
        <select
          value={item.display ?? ''}
          onChange={(event) =>
            onChange(
              setTileDisplay(
                board,
                section.id,
                item,
                (event.currentTarget.value || undefined) as
                  TileDisplay | undefined,
              ),
            )
          }
        >
          <option value="">
            沿用分區（{displayNames[section.display ?? defaultDisplay]}）
          </option>
          {displays.map((display) => (
            <option key={display} value={display}>
              {displayNames[display]}
            </option>
          ))}
        </select>
      </label>
      {at ? (
        <>
          {field('x', '欄')}
          {field('y', '列')}
          {field('w', '寬')}
          {field('h', '高')}
          <button
            type="button"
            onClick={() => onChange(unplaceTile(board, section.id, item))}
          >
            改為自動排入
          </button>
        </>
      ) : (
        <span className="hint">自動排入空格；拖曳到格線上即固定位置。</span>
      )}
      <button
        type="button"
        disabled={index === 0}
        onClick={() => onChange(moveItem(board, section.id, item, -1))}
      >
        往前
      </button>
      <button
        type="button"
        disabled={index === section.items.length - 1}
        onClick={() => onChange(moveItem(board, section.id, item, 1))}
      >
        往後
      </button>
      {board.length > 1 && (
        <select
          aria-label={`${entry.name} 移到其他分區`}
          value=""
          onChange={(event) => {
            onChange(moveToSection(board, item, event.currentTarget.value));
            onDone();
          }}
        >
          <option value="">移到…</option>
          {board
            .filter(({ id }) => id !== section.id)
            .map((other) => (
              <option key={other.id} value={other.id}>
                {other.title || '未命名分區'}
              </option>
            ))}
        </select>
      )}
      <button
        type="button"
        onClick={() => {
          onChange(removeItem(board, section.id, item));
          onDone();
        }}
      >
        移除
      </button>
    </div>
  );
}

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
        onClick={() => {
          if (
            section.items.length &&
            !window.confirm(
              `刪除「${title}」及其中 ${section.items.length} 格？`,
            )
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
