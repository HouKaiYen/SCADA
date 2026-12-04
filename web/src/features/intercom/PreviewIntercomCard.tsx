import { EquipmentIcon } from '../../shared/ui/EquipmentIcon';
import { PointStatusBadge } from '../../shared/ui/PointStatusBadge';
import './preview-intercom-card.css';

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
    id: 'IC-GAS-01',
    kind: 'gasLeak',
    label: '瓦斯偵測',
    description: '未偵測外洩',
  },
  {
    id: 'IC-SOS-01',
    kind: 'sos',
    label: '緊急求救',
    description: '未確認警報',
  },
] as const;

export function PreviewIntercomCard() {
  return (
    <section className="intercom-card" aria-label="對講機監控卡片">
      <header className="intercom-card__header">
        <EquipmentIcon kind="intercom" state="stopped" />
        <div>
          <h3>梯廳對講機</h3>
          <span>IC-01 · 一樓梯廳</span>
        </div>
      </header>
      <ul className="intercom-card__points">
        {points.map(({ id, kind, label, description }) => (
          <li
            key={id}
            data-point-alarm={kind === 'sos' ? 'unacknowledged' : undefined}
          >
            <EquipmentIcon
              kind={kind}
              state={kind === 'sos' ? 'fault' : 'normal'}
            />
            <span className="intercom-card__point">
              <strong>{label}</strong>
              <small>{id}</small>
            </span>
            <span className="intercom-card__state">
              {kind === 'sos' && <PointStatusBadge state="unacknowledged" />}
              {description}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
