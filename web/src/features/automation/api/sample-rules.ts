import type { AutomationRule } from '../model/rule';

/**
 * 【畫面範例】虛擬按鍵的連動。虛擬按鍵與控制群組還沒有伺服器支援，
 * 以它們為輸入的規則只能保存在本瀏覽器，按鍵按下時由瀏覽器執行。
 */
const key = 'scada-preview-button-rules';

export function loadSampleRules(): AutomationRule[] {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(stored) ? (stored as AutomationRule[]) : [];
  } catch {
    return [];
  }
}

export function saveSampleRules(rules: readonly AutomationRule[]) {
  localStorage.setItem(key, JSON.stringify(rules));
}
