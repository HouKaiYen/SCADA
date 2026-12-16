import {
  defaultSampling,
  periodProblem,
  type SamplingDefaults,
} from '../model/history-sampling';

/** 預覽版的歷史儲存預設；正式版由伺服器保存。 */
const key = 'scada-preview-history-sampling';

export function loadSamplingDefaults(): SamplingDefaults {
  try {
    const value = JSON.parse(
      localStorage.getItem(key) ?? 'null',
    ) as Partial<SamplingDefaults> | null;
    if (value && periodProblem(Number(value.periodSec)) === undefined)
      return {
        periodSec: Number(value.periodSec),
        changeBy: Math.max(Number(value.changeBy) || 0, 0),
      };
  } catch {
    // 資料損毀時使用預設
  }
  return defaultSampling;
}

export function saveSamplingDefaults(value: SamplingDefaults) {
  localStorage.setItem(key, JSON.stringify(value));
}
