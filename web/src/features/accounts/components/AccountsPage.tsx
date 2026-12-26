import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Toast } from '@/shared/ui';
import {
  roleChanges,
  type AccountState,
  type Result,
} from '../model/account-model';
import { accountsQuery, rolesQuery } from '../api/account-queries';
import { deleteRole, saveRole } from '../api/account-source';
import { GrantMatrix } from './GrantMatrix';
import { RoleSection } from './RoleSection';
import { ServerAccountSection } from './ServerAccountSection';
import './accounts.css';

export function AccountsPage() {
  const client = useQueryClient();
  const roles = useQuery(rolesQuery);
  const accounts = useQuery(accountsQuery);
  const [roleId, setRoleId] = useState('administrator');
  const [message, setMessage] = useState('');

  const persist = useMutation({
    mutationFn: async (changes: ReturnType<typeof roleChanges>) => {
      for (const role of changes.save) await saveRole(role);
      for (const id of changes.remove) await deleteRole(id);
    },
    onError: (error) => setMessage(error.message),
    // 不論成功或失敗都以伺服器為準重新讀取，被拒絕的修改會回復原狀
    onSettled: () => client.invalidateQueries({ queryKey: ['accounts'] }),
  });

  if (!roles.data || !accounts.data) {
    return (
      <div className="accounts">
        <p role={roles.error || accounts.error ? 'alert' : 'status'}>
          {roles.error?.message ?? accounts.error?.message ?? '讀取中…'}
        </p>
      </div>
    );
  }

  const state: AccountState = {
    roles: roles.data,
    accounts: accounts.data.map((account) => ({
      id: account.username,
      name: account.username,
      roleId: account.roleId,
      mustChange: account.mustChange,
    })),
  };

  // 先通過本機規則檢查再送伺服器；畫面立即更新，伺服器拒絕時重新讀取回復
  const apply = (result: Result) => {
    if (!result.ok) {
      setMessage(result.reason);
      return false;
    }
    setMessage('');
    client.setQueryData(rolesQuery.queryKey, [...result.state.roles]);
    persist.mutate(roleChanges(state.roles, result.state.roles));
    return true;
  };

  const role = state.roles.find(({ id }) => id === roleId) ?? state.roles[0];

  return (
    <div className="accounts">
      <div className="accounts__bar">
        <p>角色、授權與帳號都由伺服器保存，修改後立即生效。</p>
      </div>
      {message && (
        <Toast
          key={message}
          tone="error"
          sticky
          title={message}
          onClose={() => setMessage('')}
        />
      )}
      <div className="accounts__layout">
        <RoleSection
          state={state}
          role={role}
          onSelect={setRoleId}
          apply={apply}
        />
        <GrantMatrix state={state} roleId={role.id} apply={apply} />
        <ServerAccountSection />
      </div>
    </div>
  );
}
