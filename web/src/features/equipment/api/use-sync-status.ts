import { useSyncExternalStore } from 'react';
import { getSyncStatus, subscribeSync } from './equipment-sync';
import type { PointProblem } from './equipment-source';

/** 設備與點位同步的目前狀態；狀態改變時畫面跟著更新。 */
export const useSyncStatus = () =>
  useSyncExternalStore(subscribeSync, getSyncStatus);

const fieldNames: Readonly<Record<string, string>> = {
  addressId: '通訊位址',
  decode: '解碼',
  writable: '讀寫',
  states: '狀態文字',
  alarm: '警報',
  feedbackPointId: '實際值',
  runPointId: '運轉點位',
  cardRows: '卡片排列',
};

/** 伺服器拒絕某個點位的原因，附上欄位的中文名稱，例如「通訊位址：位址已被使用」。 */
export const problemText = ({ field, message }: PointProblem) =>
  field && fieldNames[field] ? `${fieldNames[field]}：${message}` : message;

/** 某個點位目前被伺服器拒絕的原因。 */
export const problemsOfPoint = (
  problems: readonly PointProblem[],
  pointId: string,
) => problems.filter((item) => item.pointId === pointId);

/** 點位列上提示用的一句話；沒有被拒絕的原因時為 undefined。 */
export const rejectedText = (
  pointId: string,
  problems: readonly PointProblem[],
) => {
  const own = problemsOfPoint(problems, pointId);
  return own.length > 0
    ? `伺服器不接受：${own.map(problemText).join('；')}`
    : undefined;
};
