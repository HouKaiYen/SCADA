// 系統設定頁的下載單位：組合主機狀態、授權與操作紀錄
import { LicenseSection } from '@/features/licensing';
import { RecentSystemOperations } from '@/features/operation-log';
import { SystemSettingsPage } from '@/features/system-settings';

export { FullBackupPage } from '@/features/system-settings';

export function SystemSettings() {
  return (
    <SystemSettingsPage
      licensing={<LicenseSection />}
      recent={<RecentSystemOperations />}
    />
  );
}
