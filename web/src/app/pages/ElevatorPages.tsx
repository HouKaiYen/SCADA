import { ElevatorEditor, ElevatorMonitor } from '@/features/elevator';
import { monitoringControlSummary } from './control-summary';

/** 監控區電梯頁，卡片附控制摘要 */
export function ElevatorMonitorPage() {
  return <ElevatorMonitor controlSummary={monitoringControlSummary} />;
}

/** 工程區電梯編輯頁 */
export function ElevatorEditorPage() {
  return <ElevatorEditor controlSummary={monitoringControlSummary} />;
}
