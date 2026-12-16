/** 預覽的示範角色，對應四種內建角色。只有工程人員可進入工程區。 */
export const previewRoles = [
  { value: 'engineer', label: '工程人員' },
  { value: 'manager', label: '管理員' },
  { value: 'operator', label: '操作員' },
  { value: 'viewer', label: '唯讀' },
] as const;

export type PreviewRole = (typeof previewRoles)[number]['value'];

export const isPreviewRole = (value: unknown): value is PreviewRole =>
  previewRoles.some((role) => role.value === value);

export const previewRoleLabel = (value: unknown) =>
  previewRoles.find((role) => role.value === value)?.label ?? '未登入';

/** 預覽的操作者名稱，記入控制與編輯紀錄。 */
export function currentActor() {
  const role = sessionStorage.getItem('scada-preview-role');
  return `demo（${previewRoleLabel(role)}）`;
}
