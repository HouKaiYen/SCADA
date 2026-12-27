import { useState } from 'react';
import { Link } from 'react-router';
import { isPrimary, type PagePlacement } from '@/features/equipment';
import { nameOrUnnamed } from '@/shared/lib';
import type { BoardContext } from '../model/board-context';
import {
  isOnBoard,
  itemKey,
  sameItem,
  type BoardItem,
  type BoardSection,
  type PointBoard,
} from '../model/point-board';

/**
 * 可加入的格子：全部警報群組，以及出現在這張總表的設備與點位
 * （「出現的頁面」選了這一頁，或所在頁面就是這一頁）。
 * 設備與點位在其他分區時也列出，加入等於移到這個分區。
 */
function choicesOf(
  { data, groups, site }: BoardContext,
  board: PointBoard,
  placed: readonly BoardItem[],
  section: BoardSection,
  page: PagePlacement,
) {
  const sectionOf = (item: BoardItem) =>
    board.find(({ items }) => items.some((entry) => sameItem(entry, item)));
  const selectable = (item: BoardItem, home: boolean) =>
    (home || placed.some((entry) => sameItem(entry, item))) &&
    sectionOf(item)?.id !== section.id;
  const labelled = (item: BoardItem, name: string) => {
    const current = sectionOf(item);
    return {
      item,
      name: current
        ? `${name}（目前在 ${current.title || '未命名分區'}）`
        : name,
    };
  };
  const groupItems = groups
    .map(({ id, name }) => ({ item: { kind: 'group', id } as const, name }))
    .filter(({ item }) => !isOnBoard(board, item));
  const atHome = (entry: (typeof data.equipment)[number]) =>
    isPrimary(entry, page);
  const wholeItems = data.equipment.flatMap((entry) => {
    const choice = labelled(
      { kind: 'equipment', id: entry.id },
      site.label(entry),
    );
    return selectable(choice.item, atHome(entry)) ? [choice] : [];
  });
  const equipment = data.equipment
    .map((entry) => ({
      id: entry.id,
      label: site.label(entry),
      points: data.points
        .filter(({ equipmentId }) => equipmentId === entry.id)
        .map(({ id, pointName }) =>
          labelled({ kind: 'point', id }, nameOrUnnamed(pointName)),
        )
        .filter(({ item }) => selectable(item, atHome(entry))),
    }))
    .filter(({ points }) => points.length > 0);
  return { groupItems, wholeItems, equipment };
}

export function AddItem({
  context,
  board,
  placed,
  section,
  page,
  onAdd,
}: {
  context: BoardContext;
  board: PointBoard;
  /** 已存入這張總表的格子，即「出現的頁面」選了這一頁的項目 */
  placed: readonly BoardItem[];
  section: BoardSection;
  /** 這張總表 */
  page: PagePlacement;
  onAdd: (item: BoardItem) => void;
}) {
  const [value, setValue] = useState('');
  const { groupItems, wholeItems, equipment } = choicesOf(
    context,
    board,
    placed,
    section,
    page,
  );
  const all = [
    ...groupItems,
    ...wholeItems,
    ...equipment.flatMap(({ points }) => points),
  ];
  const chosen = all.find(({ item }) => itemKey(item) === value);
  return (
    <div className="point-board__add">
      <select
        aria-label={`加入到 ${section.title || '未命名分區'}`}
        value={chosen ? value : ''}
        onChange={(event) => setValue(event.target.value)}
      >
        <option value="">選擇設備、點位或警報群組…</option>
        {groupItems.length > 0 && (
          <optgroup label="警報群組">
            {groupItems.map(({ item, name }) => (
              <option key={itemKey(item)} value={itemKey(item)}>
                {name}
              </option>
            ))}
          </optgroup>
        )}
        {wholeItems.length > 0 && (
          <optgroup label="整台設備">
            {wholeItems.map(({ item, name }) => (
              <option key={itemKey(item)} value={itemKey(item)}>
                {name}
              </option>
            ))}
          </optgroup>
        )}
        {equipment.map(({ id, label, points }) => (
          <optgroup key={id} label={label}>
            {points.map(({ item, name }) => (
              <option key={itemKey(item)} value={itemKey(item)}>
                {name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <button
        type="button"
        disabled={!chosen}
        onClick={() => {
          if (!chosen) return;
          onAdd(chosen.item);
          setValue('');
        }}
      >
        加入
      </button>
      {wholeItems.length + equipment.length === 0 && (
        <span className="hint">
          沒有其他可加入的設備或點位；請先在「出現的頁面」選這張總表。{' '}
          <Link to="/engineering?step=points">前往「設備與點位」</Link>
        </span>
      )}
    </div>
  );
}
