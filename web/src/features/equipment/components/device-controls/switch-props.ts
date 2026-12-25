import type { Point } from '@/features/equipment/model/equipment';
import type { ControlContext } from './control-context';

/** 自動連動控制中的點位停用手動開關；其他依是否離線。 */
export const linkedProps = (
  point: Point,
  { linkedPointId, readings }: ControlContext,
) =>
  point.id === linkedPointId
    ? { disabled: true, text: '自動連動中' }
    : { disabled: readings.isOffline(point) };
