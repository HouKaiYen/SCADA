/** 控制群組的編輯操作：每個函式回傳新的群組。 */
import {
  type ControlGroup,
  type GroupCandidate,
  type GroupMemberSetting,
} from './virtual-button';

/** 不與現有群組同名的預設名稱。 */
export function freeName(groups: readonly ControlGroup[]) {
  let number = groups.length + 1;
  while (groups.some(({ name }) => name === `新群組 ${number}`)) number++;
  return `新群組 ${number}`;
}

export const addMembers = (
  group: ControlGroup,
  items: readonly GroupCandidate[],
): ControlGroup => {
  const chosen = new Set(group.members.map(({ pointId }) => pointId));
  return {
    ...group,
    members: [
      ...group.members,
      ...items
        .filter(({ point }) => !chosen.has(point.id))
        .map(({ equipment, point, initial }, index) => ({
          pointId: point.id,
          value: initial,
          position: group.members.length + index,
          equipmentName: equipment.name,
          pointName: point.pointName,
          valid: true,
        })),
    ],
  };
};

export const removeMember = (
  group: ControlGroup,
  setting: GroupMemberSetting,
): ControlGroup => ({
  ...group,
  members: group.members.filter((item) => item !== setting),
});

export const setMemberValue = (
  group: ControlGroup,
  setting: GroupMemberSetting,
  value: number,
): ControlGroup => ({
  ...group,
  members: group.members.map((item) =>
    item === setting ? { ...item, value } : item,
  ),
});
