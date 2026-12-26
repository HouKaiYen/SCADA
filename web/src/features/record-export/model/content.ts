/** 匯出內容的代碼與名稱（檔名）；代碼與 `POST /api/exports` 的固定清單一致。 */
export const exportTitles = {
  'operation-log': '操作紀錄',
  'control-conflicts': '控制衝突',
  'value-records': '數值清單',
  'value-trend': '數值曲線',
  'login-records': '登入紀錄',
  'config-records': '設定變更紀錄',
  'alarm-history': '警報歷史',
  'management-report': '管理報表',
} as const;

export type ExportContent = keyof typeof exportTitles;
