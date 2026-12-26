import { applySubsystemSettings } from '@/features/subsystems';
import type { SiteConfig, SiteSettings } from './site-source';

/**
 * 已載入的案場配置。載入完成前（`SiteConfigGate` 之外）為空配置；
 * 圖控、設備與導覽等同步讀取的程式從這裡取得頁面與子系統配置。
 */
let current: SiteSettings | undefined;
const empty: SiteConfig = { pages: [], subsystemPages: {} };

export function applySiteSettings(settings: SiteSettings) {
  current = settings;
  applySubsystemSettings({ enabled: settings.enabled, order: settings.order });
}

export const currentSiteConfig = (): SiteConfig => current ?? empty;
