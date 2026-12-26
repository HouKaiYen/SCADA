import type { siteInfo } from '@/features/equipment';
import {
  buttonTargetId,
  placementText,
  type VirtualButton,
} from '@/features/virtual-buttons';
import { confirmAction } from '@/shared/ui';
import type { AutomationRule } from '../model/rule';
import type { RuleGraph } from '../model/rule-graph';

const usesButton = (graph: RuleGraph | undefined, targetId: string) =>
  !!graph?.nodes.some(
    ({ config }) => config.kind === 'point' && config.pointId === targetId,
  );

/** 虛擬按鍵清單與各自的連動數。 */
export function VirtualButtonTable({
  site,
  buttons,
  rules,
  editing,
  busy,
  onCreateRule,
  onEdit,
  onDelete,
}: {
  site: ReturnType<typeof siteInfo>;
  buttons: readonly VirtualButton[];
  rules: readonly AutomationRule[];
  editing: boolean;
  busy: boolean;
  onCreateRule: (button: VirtualButton) => void;
  onEdit: (button: VirtualButton) => void;
  onDelete: (button: VirtualButton) => void;
}) {
  return (
    <table className="automation__table">
      <thead>
        <tr>
          <th scope="col">名稱</th>
          <th scope="col">類型</th>
          <th scope="col">子系統</th>
          <th scope="col">顯示位置</th>
          <th scope="col">連動</th>
          <th scope="col" />
        </tr>
      </thead>
      <tbody>
        {buttons.map((button) => {
          const target = buttonTargetId(button.id);
          const used = rules.filter(
            (rule) =>
              usesButton(rule.published, target) ||
              usesButton(rule.draft, target),
          );
          const active = used.filter(
            (rule) => rule.enabled && usesButton(rule.published, target),
          ).length;
          return (
            <tr key={button.id}>
              <td>{button.name}</td>
              <td>{button.kind === 'switch' ? '開關' : '按鈕'}</td>
              <td>{site.subsystemName(button.subsystemId)}</td>
              <td>{placementText(button, site)}</td>
              <td>
                {used.length === 0
                  ? '尚未建立'
                  : `${used.length} 條（啟用 ${active}）`}
              </td>
              <td>
                <div className="virtual-buttons-admin__row-actions">
                  {editing && (
                    <>
                      <button
                        type="button"
                        onClick={() => onCreateRule(button)}
                      >
                        ＋ 建立{button.kind === 'switch' ? '開／關' : '按下'}
                        時的連動
                      </button>
                      <button type="button" onClick={() => onEdit(button)}>
                        編輯
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (
                            await confirmAction({
                              action: '刪除',
                              message: `刪除虛擬按鍵「${button.name}」？`,
                              danger: true,
                            })
                          )
                            onDelete(button);
                        }}
                      >
                        刪除
                      </button>
                    </>
                  )}
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
