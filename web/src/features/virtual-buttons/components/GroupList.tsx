import { nameOrUnnamed } from '@/shared/lib';
import type { ControlGroup } from '../model/virtual-button';

/** 群組清單與新增。 */
export function GroupList({
  groups,
  selectedId,
  editing,
  onSelect,
  onAdd,
}: {
  groups: readonly ControlGroup[];
  selectedId?: string;
  editing: boolean;
  onSelect: (id: string) => void;
  onAdd: () => void;
}) {
  return (
    <section className="panel control-groups__list">
      <div className="control-groups__head">
        <h2>控制群組</h2>
        {editing && (
          <button type="button" className="primary" onClick={onAdd}>
            ＋ 新增群組
          </button>
        )}
      </div>
      <p className="hint">
        挑選設備並為每一台設定要寫入的值（例如 A 燈開 80%、B 燈關、空調
        26°C）。連動、排程或虛擬按鍵選「群組－名稱」＝套用，就會照各自的值寫入。
      </p>
      {groups.length === 0 ? (
        <p>尚無群組。</p>
      ) : (
        <ul>
          {groups.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={item.id === selectedId}
                onClick={() => onSelect(item.id)}
              >
                <span>{nameOrUnnamed(item.name)}</span>
                <small>{item.members.length} 個點位</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
