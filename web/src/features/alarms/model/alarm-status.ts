/** 狀態欄與匯出共用的文字：是否確認，已復歸時一併標示。 */
export const statusText = (alarm: {
  readonly acknowledgedAt?: string;
  readonly recoveredAt?: string;
}) =>
  (alarm.recoveredAt ? '已復歸・' : '') +
  (alarm.acknowledgedAt ? '已確認' : '尚未確認');
