/** 一個點位的最新讀值；version 為固定六位小數的 UTC 字串，可用字串順序比較。 */
export type PageSample = {
  readonly pointId: string;
  readonly value: number | null;
  readonly quality: string;
  readonly sampledAt: string;
  readonly version: string | null;
  /** 多位元組合未定義時的組合位元（例如 0110）；此時品質為不可判定、沒有數值。 */
  readonly bits?: string | null;
};
