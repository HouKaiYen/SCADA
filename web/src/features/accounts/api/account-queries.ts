import { queryOptions } from '@tanstack/react-query';
import { subsystemIds } from './account-store';
import { loadAccounts, loadRoleOptions, loadRoles } from './account-source';

export const accountsQuery = queryOptions({
  queryKey: ['accounts', 'list'],
  queryFn: () => loadAccounts(),
});

export const roleOptionsQuery = queryOptions({
  queryKey: ['accounts', 'roles'],
  queryFn: () => loadRoleOptions(),
});

/** 角色與授權明細（含工程人員固定全權）；授權設定頁使用。 */
export const rolesQuery = queryOptions({
  queryKey: ['accounts', 'role-details'],
  queryFn: () => loadRoles(subsystemIds),
});
