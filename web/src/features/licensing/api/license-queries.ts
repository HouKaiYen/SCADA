import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import type { LicenseDocument } from '../model/license';
import { importLicense, loadGrant, loadHostId } from './license-source';

export const hostIdQuery = queryOptions({
  queryKey: ['license', 'host-id'],
  queryFn: () => loadHostId(),
  staleTime: Infinity,
});

export const grantQuery = queryOptions({
  queryKey: ['license', 'grant'],
  queryFn: async () => (await loadGrant()) ?? null,
});

/** 匯入授權檔，成功後以伺服器回傳的授權為準。 */
export function useImportLicense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (document: LicenseDocument) => importLicense(document),
    onSuccess: (grant) => queryClient.setQueryData(grantQuery.queryKey, grant),
  });
}
