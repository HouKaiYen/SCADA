import {
  memberKindLabel,
  type groupMembers,
  type GroupCandidate,
  type GroupMemberSetting,
} from '../model/virtual-button';
import { MemberValue } from './MemberValue';

/** 成員清單與每台套用時的值。 */
export function GroupMembers({
  members,
  editing,
  place,
  onValueChange,
  onRemove,
}: {
  members: ReturnType<typeof groupMembers>;
  editing: boolean;
  /** 子系統與頁面名稱 */
  place: (candidate: GroupCandidate) => string;
  onValueChange: (setting: GroupMemberSetting, value: number) => void;
  onRemove: (setting: GroupMemberSetting) => void;
}) {
  const invalid = members.filter(({ setting }) => !setting.valid).length;
  return (
    <>
      <h3>成員與套用時的值（{members.length}）</h3>
      {members.length === 0 ? (
        <p className="hint">還沒有成員，請從下方挑選。</p>
      ) : (
        <table className="control-groups__table">
          <thead>
            <tr>
              <th scope="col">設備</th>
              <th scope="col">點位</th>
              <th scope="col">種類</th>
              <th scope="col">套用時的值</th>
              <th scope="col">子系統 · 頁面</th>
              {editing && <th scope="col" />}
            </tr>
          </thead>
          <tbody>
            {members.map(({ setting, candidate }) => {
              const { equipmentName, pointName, value } = setting;
              return (
                <tr
                  key={setting.pointId ?? `#${setting.position}`}
                  data-invalid={!setting.valid || undefined}
                >
                  <td>{candidate?.equipment.name ?? equipmentName}</td>
                  <td>{candidate?.point.pointName ?? pointName}</td>
                  <td>{candidate ? memberKindLabel[candidate.kind] : '—'}</td>
                  <td>
                    {candidate ? (
                      <MemberValue
                        key={value}
                        member={candidate}
                        value={value}
                        disabled={!editing}
                        onChange={(next) => onValueChange(setting, next)}
                      />
                    ) : setting.valid ? (
                      value
                    ) : (
                      '已失效，套用時略過'
                    )}
                  </td>
                  <td>{candidate ? place(candidate) : '—'}</td>
                  {editing && (
                    <td>
                      <button
                        type="button"
                        aria-label={`移除 ${equipmentName} ${pointName}`}
                        onClick={() => onRemove(setting)}
                      >
                        移除
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {invalid > 0 && (
        <p className="hint">
          有 {invalid} 個成員失效（點位已刪除或不能控制），套用時會略過。
        </p>
      )}
    </>
  );
}
