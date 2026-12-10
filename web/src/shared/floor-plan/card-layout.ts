import type { FloorPoint } from './types';

/** 卡片由上到下的列，每列為點位 id；數值各自一列，圖示磚可並排。 */
export type CardRows = readonly (readonly string[])[];
export type DropSide = 'left' | 'right' | 'above' | 'below';

export const isTile = ({ display }: FloorPoint) => display !== 'value';

/** 依儲存的排列分列；未列出的點位以預設方式（圖示磚一列、數值各一列）排在最後。 */
export function arrangeRows(
  points: readonly FloorPoint[],
  rows: CardRows = [],
): FloorPoint[][] {
  const listed = new Set(rows.flat());
  const rest = points.filter(({ id }) => !listed.has(id));
  const arranged = rows.map((row) =>
    row.flatMap((id) => points.filter((point) => point.id === id)),
  );
  return [
    ...arranged,
    rest.filter(isTile),
    ...rest.filter((point) => !isTile(point)).map((point) => [point]),
  ]
    .flatMap(splitValues)
    .filter((row) => row.length > 0);
}

/** 數值列佔滿整列，不與圖示磚並排。 */
function splitValues(row: FloorPoint[]): FloorPoint[][] {
  const result: FloorPoint[][] = [[]];
  for (const point of row) {
    if (isTile(point)) result[result.length - 1].push(point);
    else result.push([point], []);
  }
  return result;
}

/** 指標在目標區塊內的相對位置（0–1）對應的放置方向。 */
export function dropSide(x: number, y: number, sideBySide: boolean): DropSide {
  const vertical = y < 0.5 ? 'above' : 'below';
  if (!sideBySide) return vertical;
  const horizontal = x < 0.5 ? 'left' : 'right';
  return Math.abs(x - 0.5) >= Math.abs(y - 0.5) ? horizontal : vertical;
}

/** 將點位放到目標的左右（同列）或上下（自成一列）。 */
export function placePoint(
  rows: CardRows,
  id: string,
  target: string,
  side: DropSide,
): string[][] {
  if (id === target) return rows.map((row) => [...row]);
  return rows
    .flatMap((row): string[][] => {
      const rest = row.filter((item) => item !== id);
      const index = rest.indexOf(target);
      if (index < 0) return [rest];
      if (side === 'above') return [[id], rest];
      if (side === 'below') return [rest, [id]];
      const at = side === 'left' ? index : index + 1;
      return [[...rest.slice(0, at), id, ...rest.slice(at)]];
    })
    .filter((row) => row.length > 0);
}

/** 方向鍵移動一步；無法再移動時維持原排列。 */
export function stepPoint(
  rows: CardRows,
  id: string,
  key: string,
  tile: (id: string) => boolean,
): string[][] {
  const current = rows.findIndex((row) => row.includes(id));
  const row = rows[current];
  const same = rows.map((item) => [...item]);
  if (!row) return same;
  const vertical = key === 'ArrowUp' || key === 'ArrowDown';
  const step = key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : 1;
  const beside = rows[current + step] as readonly string[] | undefined;
  if (vertical) {
    const side = step < 0 ? 'above' : 'below';
    const anchor =
      row.length > 1 ? row.find((item) => item !== id) : beside?.[0];
    return anchor === undefined ? same : placePoint(rows, id, anchor, side);
  }
  if (!tile(id)) return same;
  const side = step < 0 ? 'left' : 'right';
  const neighbour = row[row.indexOf(id) + step] as string | undefined;
  if (neighbour !== undefined) return placePoint(rows, id, neighbour, side);
  // 併入上一列的尾端或下一列的開頭
  const edge = step < 0 ? beside?.at(-1) : beside?.[0];
  return edge === undefined || !tile(edge)
    ? same
    : placePoint(rows, id, edge, step < 0 ? 'right' : 'left');
}
