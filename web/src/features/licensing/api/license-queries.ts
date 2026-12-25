import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import type { LicenseDocument } from '../model/license';
import {
  importLicense,
  loadLicenseStatus,
  loadRunStatus,
} from './license-source';

/** 授權頁開著時定期更新，插拔隨身碟不需重新整理。 */
export const licenseStatusQuery = queryOptions({
  queryKey: ['license', 'status'],
  queryFn: () => loadLicenseStatus(),
  refetchInterval: 10_000,
});

/** 全站提醒；監控畫面長時間開著，定期更新。 */
export const runStatusQuery = queryOptions({
  queryKey: ['license', 'run-status'],
  queryFn: () => loadRunStatus(),
  refetchInterval: 15_000,
});

/** 匯入授權檔，成功後以伺服器回傳的狀態為準。 */
export function useImportLicense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (document: LicenseDocument) => importLicense(document),
    onSuccess: (status) =>
      queryClient.setQueryData(licenseStatusQuery.queryKey, status),
  });
}
