import { EquipmentIcon } from '../../shared/ui/EquipmentIcon';
import { PointStatusBadge } from '../../shared/ui/PointStatusBadge';

const points = [
  {
    id: 'IC-DOOR-01',
    kind: 'doorClosed',
    label: '大門門位',
    description: '關閉',
  },
  {
    id: 'IC-WINDOW-01',
    kind: 'window',
    label: '窗戶磁簧',
    description: '關閉',
  },
  {
    id: 'IC-CO-01',
    kind: 'carbonMonoxide',
    label: '一氧化碳',
    description: '正常',
  },
  {
    id: 'IC-SOS-01',
    kind: 'sos',
    label: '緊急求救',
    description: '未確認警報',
  },
] as const;

export function PreviewIntercomPoints() {
  return (
    <section aria-labelledby="intercom-points-title">
      <h3 id="intercom-points-title">對講機監控點位</h3>
      <ul className="subsystems intercom-points">
        {points.map(({ id, kind, label, description }) => (
          <li className="subsystem" key={id}>
            <EquipmentIcon
              kind={kind}
              state={kind === 'sos' ? 'fault' : 'normal'}
            />
            <div>
              <strong>{label}</strong>
              <div>
                {kind === 'sos' && <PointStatusBadge state="unacknowledged" />}{' '}
                {description}
              </div>
              <small>{id}</small>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
