/** 一筆資料；沒有資料的時間 value 為 null。 */
export type TrendSample = {
  readonly time: number;
  readonly value: number | null;
  /** 該區段的最低與最高；數據設了 band 時畫成範圍 */
  readonly low?: number | null;
  readonly high?: number | null;
};

export type TrendSeries = {
  readonly id: string;
  /** 量測名稱，例如「功率」 */
  readonly label: string;
  readonly unit: string;
  readonly digits?: number;
  /** line：連續量；column：區間量（每段用電量） */
  readonly form?: 'line' | 'column';
  /** 有值時在線後畫出各點 low～high 的淡色範圍，文字是圖例上的說明 */
  readonly band?: string;
  /** Y 軸貼近資料範圍，不從 0 起；同一圖層的數據都設定才生效 */
  readonly fit?: boolean;
  /** false：斷開處也不逐點標記，點數很多的曲線使用 */
  readonly markers?: boolean;
  /** 連接空區間兩側的有效值。 */
  readonly connect?: boolean;
  /** 固定的色票順序：顏色跟著數據，不隨勾選數量改變 */
  readonly colorIndex: number;
  readonly points: readonly TrendSample[];
  /** 水平參考線，例如契約容量與門檻；Y 軸自動範圍會把它們一併納入 */
  readonly references?: readonly TrendReference[];
  /** 標在曲線上的事件，例如卸載與復歸；滑過該時間點時顯示在提示框 */
  readonly events?: readonly TrendEvent[];
};

export type TrendReference = {
  readonly label: string;
  readonly value: number;
  /** 色票索引；線與文字分開，文字一律用文字色 */
  readonly colorIndex: number;
};

export type TrendEvent = {
  readonly time: number;
  readonly value: number;
  /** 例如「卸載第 2 階段」 */
  readonly label: string;
  /** 補充說明，例如設備群組 */
  readonly detail?: string;
  readonly colorIndex: number;
};
