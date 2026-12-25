import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { EquipmentIcon } from '@/shared/ui';
import { isConfigured, orderedSubsystems } from '../api/subsystem-store';
import { subsystemIcon } from '../model/subsystem-icons';
import './preview-subsystems.css';

export function SubsystemList({
  editing = false,
  canView = () => true,
  showReliability = true,
  detail,
}: {
  editing?: boolean;
  /** 依登入者授權決定可顯示的子系統 */
  canView?: (subsystemId: string) => boolean;
  showReliability?: boolean;
  /** 卡片下方的內容，例如監控總覽的警報與離線設備、工程區的頁面與設備數 */
  detail?: (subsystemId: string) => ReactNode;
}) {
  const prefix = editing ? '/engineering/graphics' : '/monitoring/subsystems';
  const items = orderedSubsystems().filter(
    (item) => isConfigured(item.id) && canView(item.id),
  );
  return (
    <section className="panel wide">
      <h2>{editing ? '圖控管理' : '子系統'}</h2>
      <div className="subsystems">
        {items.length === 0 && (
          <p>
            {editing
              ? '尚未啟用子系統，請先到「子系統及頁面」啟用。'
              : '此案場尚未配置子系統。'}
          </p>
        )}
        {items.map((item) => (
          <Link
            className="subsystem subsystem-entry"
            data-editing={editing || undefined}
            key={item.id}
            to={`${prefix}/${item.id}`}
          >
            <EquipmentIcon kind={subsystemIcon(item.id)} />
            <strong>{item.name}</strong>
            {detail?.(item.id)}
          </Link>
        ))}
        {showReliability && (
          <Link
            className="subsystem subsystem-entry"
            data-editing={editing || undefined}
            to={
              editing
                ? '/engineering/graphics/reliability'
                : '/monitoring/reliability'
            }
          >
            <EquipmentIcon kind="normal" />
            <strong>可靠度分析</strong>
            {editing && <small>選擇設備與運轉、過載點位</small>}
          </Link>
        )}
      </div>
    </section>
  );
}
