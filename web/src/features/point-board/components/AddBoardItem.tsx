import { useState } from 'react';
import type { BoardContext } from '../model/board-context';
import {
  isOnBoard,
  itemKey,
  type BoardItem,
  type PointBoard,
} from '../model/point-board';

/** 可加入的格子：警報群組、整台設備，以及依設備分組的點位。 */
function choicesOf({ data, groups, site }: BoardContext, board: PointBoard) {
  const free = (item: BoardItem) => !isOnBoard(board, item);
  const groupItems = groups
    .map(({ id, name }) => ({ item: { kind: 'group', id } as const, name }))
    .filter(({ item }) => free(item));
  const equipment = data.equipment
    .map((entry) => ({
      label: site.label(entry),
      points: data.points
        .filter(({ equipmentId }) => equipmentId === entry.id)
        .map(({ id, pointName }) => ({
          item: { kind: 'point', id } as const,
          name: pointName || '（未命名）',
        }))
        .filter(({ item }) => free(item)),
    }))
    .filter(({ points }) => points.length > 0);
  const wholeItems = data.equipment
    .map((entry) => ({
      item: { kind: 'equipment', id: entry.id } as const,
      name: site.label(entry),
    }))
    .filter(({ item }) => free(item));
  return { groupItems, wholeItems, equipment };
}

export function AddItem({
  context,
  board,
  sectionTitle,
  onAdd,
}: {
  context: BoardContext;
  board: PointBoard;
  sectionTitle: string;
  onAdd: (item: BoardItem) => void;
}) {
  const [value, setValue] = useState('');
  const { groupItems, wholeItems, equipment } = choicesOf(context, board);
  const all = [
    ...groupItems,
    ...wholeItems,
    ...equipment.flatMap(({ points }) => points),
  ];
  const chosen = all.find(({ item }) => itemKey(item) === value);
  return (
    <div className="point-board__add">
      <select
        aria-label={`加入到 ${sectionTitle}`}
        value={chosen ? value : ''}
        onChange={(event) => setValue(event.target.value)}
      >
        <option value="">選擇點位或警報群組…</option>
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
        {equipment.map(({ label, points }) => (
          <optgroup key={label} label={label}>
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
    </div>
  );
}
