// 系統設定頁的下載單位：組合主機狀態與操作紀錄兩個功能
import { RecentSystemOperations } from '@/features/operation-log';
import { SystemSettingsPage } from '@/features/system-settings';

export function SystemSettings() {
  return <SystemSettingsPage recent={<RecentSystemOperations />} />;
}
