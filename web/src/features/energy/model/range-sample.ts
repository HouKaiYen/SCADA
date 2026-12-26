import type { MeterKind } from '@/features/equipment';
import { dayStart } from './range-comparison';
import type { HourUse } from './tariffs';

/** 固定的亂數：同一時間每次得到相同的值。 */
const noise = (seed: number) => {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
};

/** 範例用量：上班時段與夏天較高、假日較低。確認畫面後改由伺服器提供。 */
export function sampleUses(
  kind: MeterKind,
  subject: string,
  { from, to }: { from: string; to: string },
  now: number,
): HourUse[] {
  const scale =
    0.6 + noise([...subject].reduce((sum, c) => sum + c.charCodeAt(0), 7));
  const uses: HourUse[] = [];
  const at = dayStart(from);
  const end = dayStart(to);
  end.setDate(end.getDate() + 1);
  for (; at < end && at.getTime() <= now; at.setHours(at.getHours() + 1)) {
    const hour = at.getHours();
    const weekend = at.getDay() % 6 === 0;
    const busy =
      hour >= 8 && hour < 19 ? 1 : hour >= 6 && hour < 22 ? 0.5 : 0.2;
    const summer =
      1 + 0.45 * Math.sin(((at.getMonth() - 3) / 12) * 2 * Math.PI);
    const growth = 1 + (at.getFullYear() - 2025) * 0.06;
    const value =
      (kind === 'electric' ? 180 : 3.2) *
      scale *
      busy *
      (weekend ? 0.45 : 1) *
      (kind === 'electric' ? summer : 1) *
      growth *
      (0.85 + 0.3 * noise(at.getTime() / 3_600_000));
    uses.push({ time: at.getTime(), kwh: value, kw: value * 1.12 });
  }
  return uses;
}
