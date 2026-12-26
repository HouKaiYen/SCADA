import { AlarmLocationPage } from '@/features/alarm-location';
import { monitoringControlSummary } from './control-summary';

/** 警報位置與攝影機，設備卡片附控制摘要 */
export function AlarmLocation() {
  return <AlarmLocationPage controlSummary={monitoringControlSummary} />;
}
