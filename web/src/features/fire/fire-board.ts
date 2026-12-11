import { groupOf, groupRows, type AlarmGroup } from '../alarms/alarm-groups';
import { alarmLevels, type AlarmRow } from '../alarms/alarm-rows';
import { isFirePanel } from '../io/fire-panel';
import type { SiteFloor } from '../site/site-floors';

/** 群組 id → 是否放在受信總機頁；未列出時，含受信總機點位的群組預設放上 */
export type BoardChoices = Readonly<Record<string, boolean>>;

export type BoardGroup = {
  readonly group: AlarmGroup;
  readonly members: readonly AlarmRow[];
};
/** 頁面上的一格；floor 為 undefined 時列出沒有指定樓層的群組 */
export type BoardTile = {
  readonly id: string;
  readonly name: string;
  readonly groups: readonly BoardGroup[];
};

export const isOnBoard = (
  { group, members }: BoardGroup,
  choices: BoardChoices,
) =>
  choices[group.id] ?? members.some(({ equipment }) => isFirePanel(equipment));

export const withMembers = (
  groups: readonly AlarmGroup[],
  rows: readonly AlarmRow[],
): BoardGroup[] =>
  groups.map((group) => ({ group, members: groupRows(group, rows) }));

/** 每個樓層一格，由上到下；同一格內等級高的在前。 */
export function boardTiles(
  shown: readonly BoardGroup[],
  floors: readonly SiteFloor[],
): BoardTile[] {
  const rank = ({ group }: BoardGroup) => alarmLevels.indexOf(group.level);
  const tile = (id: string, name: string, groups: readonly BoardGroup[]) =>
    groups.length
      ? [{ id, name, groups: [...groups].sort((a, b) => rank(a) - rank(b)) }]
      : [];
  return [
    ...[...floors].reverse().flatMap(({ id, name }) =>
      tile(
        id,
        name,
        shown.filter(({ group }) => group.floorId === id),
      ),
    ),
    ...tile(
      '',
      '未指定樓層',
      shown.filter(
        ({ group }) => !floors.some(({ id }) => id === group.floorId),
      ),
    ),
  ];
}

/** 受信總機中尚未加入任何群組的警報。 */
export const ungroupedPanelRows = (
  rows: readonly AlarmRow[],
  groups: readonly AlarmGroup[],
) =>
  rows.filter(
    (row) =>
      row.level && isFirePanel(row.equipment) && !groupOf(groups, row.key),
  );
