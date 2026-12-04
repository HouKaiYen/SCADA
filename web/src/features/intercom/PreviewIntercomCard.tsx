import { useState } from 'react';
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

export function PreviewIntercomCard({ floor }: { floor?: number }) {
  const [acknowledgedFloors, setAcknowledgedFloors] = useState(
    () => new Set<number>(),
  );
  const acknowledged = floor !== undefined && acknowledgedFloors.has(floor);
  const alarmState = acknowledged ? 'acknowledged' : 'unacknowledged';
  const location = floor === undefined ? '一樓梯廳' : `${floor} 樓梯廳`;

  return (
    <section className="intercom-card" aria-label="對講機監控卡片">
      <header className="intercom-card__header">
        <EquipmentIcon kind="intercom" state="stopped" />
        <div>
          <h3>梯廳對講機</h3>
          <span>{`IC-01 · ${location}`}</span>
        </div>
      </header>
      <ul className="intercom-card__points">
        {points.map(({ id, kind, label, description }) => (
          <li
            key={id}
            data-point-alarm={kind === 'sos' ? alarmState : undefined}
          >
            <EquipmentIcon
              kind={kind}
              state={kind === 'sos' ? 'fault' : 'normal'}
            />
            <span className="intercom-card__point">
              <strong>{label}</strong>
              <small>{id}</small>
            </span>
            <span
              className="intercom-card__state"
              aria-live={kind === 'sos' ? 'polite' : undefined}
            >
              {kind === 'sos' && <PointStatusBadge state={alarmState} />}
              {kind === 'sos' && acknowledged ? '已確認・未復歸' : description}
            </span>
            {kind === 'sos' && floor !== undefined && (
              <button
                type="button"
                className="intercom-card__acknowledge"
                disabled={acknowledged}
                onClick={() =>
                  setAcknowledgedFloors(
                    (current) => new Set([...current, floor]),
                  )
                }
              >
                {acknowledged ? '已確認' : '確認緊急求救警報'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
