/** 工程導覽中不屬於工程工作區的頁面。 */
const standalone = [
  '/engineering/license',
  '/engineering/versions',
  '/engineering/tariffs',
  '/engineering/device-files',
];

/** 工程工作區（建置流程與圖控編輯）專心編輯，不顯示警報通知；其餘頁面都顯示。 */
export const showsAlarmNotice = (path: string) =>
  standalone.includes(path) || !/^\/engineering(\/|$)/.test(path);
