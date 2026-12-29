import type { BoardContext } from '../model/board-context';
import { resolveItem } from '../model/board-context';
import { boundToContent } from '../model/tile-measure';
import {
  columnsOf,
  defaultDisplay,
  displayOf,
  placeTile,
  setTileDisplay,
  unplaceTile,
} from '../model/board-grid';
import {
  itemKey,
  moveItem,
  moveToSection,
  removeItem,
  sameItem,
  type BoardItem,
  type BoardSection,
  type PointBoard,
  type TileDisplay,
} from '../model/point-board';
import { displayNames, displays } from './display-options';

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
