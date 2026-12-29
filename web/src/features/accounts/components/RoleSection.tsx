import { useState } from 'react';
import {
  accountsOfRole,
  addRole,
  removeRole,
  renameRole,
  summarize,
  type AccountState,
  type Result,
} from '../model/account-model';
import { createAccountId, subsystemIds } from '../api/account-store';

/** 角色清單：選取、複製新增、更名與刪除。 */
export function RoleSection({
  state,
  role,
  onSelect,
  apply,
}: {
  state: AccountState;
  role: AccountState['roles'][number];
  onSelect: (id: string) => void;
  apply: (result: Result) => boolean;
}) {
  const [name, setName] = useState('');
  const [rename, setRename] = useState(role.name);
  const [renamedFor, setRenamedFor] = useState(role.id);
  if (renamedFor !== role.id) {
    setRenamedFor(role.id);
    setRename(role.name);
  }

  return (
    <section className="panel accounts__roles" aria-label="角色">
      <h2>角色</h2>
      <ul>
        {state.roles.map((item) => {
          const total = summarize(item, subsystemIds);
          return (
            <li key={item.id}>
              <button
                aria-current={item.id === role.id ? 'true' : undefined}
                onClick={() => onSelect(item.id)}
              >
                <strong>{item.name}</strong>
                {item.builtIn && <span className="accounts__tag">內建</span>}
                <small>
                  {accountsOfRole(state, item.id).length} 帳號 · 查看{' '}
                  {total.view} · 排程 {total.schedule} · 控制 {total.control}
                </small>
              </button>
            </li>
          );
        })}
      </ul>
      <form
        className="accounts__inline"
        onSubmit={(event) => {
          event.preventDefault();
          const id = createAccountId();
          if (apply(addRole(state, name, role.id, id))) {
            setName('');
            onSelect(id);
          }
        }}
      >
        <input
          aria-label="新角色名稱"
          placeholder="新角色名稱"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button>複製「{role.name}」新增</button>
      </form>
      {!role.builtIn && (
        <div className="accounts__inline">
          <input
            aria-label="角色名稱"
            value={rename}
            onChange={(event) => setRename(event.target.value)}
          />
          <button onClick={() => apply(renameRole(state, role.id, rename))}>
            更名
          </button>
          <button
            className="danger"
            onClick={() => {
              if (apply(removeRole(state, role.id))) onSelect('administrator');
            }}
          >
            刪除
          </button>
        </div>
      )}
    </section>
  );
}
