/** 工程導覽中的工程工作區（建置流程與圖控編輯）；系統設定與設定檔編輯器是獨立頁面。 */
export const isEngineeringWorkspace = (path: string) =>
  /^\/engineering(\/|$)/.test(path) &&
  !/^\/engineering\/(system|device-files)(\/|$)/.test(path);

/** 工程工作區專心編輯，不顯示警報通知；其餘頁面都顯示。 */
export const showsAlarmNotice = (path: string) => !isEngineeringWorkspace(path);
