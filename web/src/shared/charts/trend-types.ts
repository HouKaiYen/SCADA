export type TrendPoint = { readonly time: number; readonly value: number };
/** 一筆資料；沒有資料的時間 value 為 null，線條在該處斷開。 */
export type TrendSample = {
  readonly time: number;
  readonly value: number | null;
};

export type TrendSeries = {
  readonly id: string;
  /** 量測名稱，例如「功率」 */
  readonly label: string;
  readonly unit: string;
  readonly digits?: number;
  /** line：連續量；column：區間量（每段用電量） */
  readonly form?: 'line' | 'column';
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
