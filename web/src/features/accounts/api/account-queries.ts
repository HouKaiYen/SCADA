import { queryOptions } from '@tanstack/react-query';
import { loadAccounts, loadRoleOptions } from './account-source';

export const accountsQuery = queryOptions({
  queryKey: ['accounts', 'list'],
  queryFn: () => loadAccounts(),
});

export const roleOptionsQuery = queryOptions({
  queryKey: ['accounts', 'roles'],
  queryFn: () => loadRoleOptions(),
});
