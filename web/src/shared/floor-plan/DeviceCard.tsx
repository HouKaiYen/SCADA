import { EquipmentIcon } from '../ui/EquipmentIcon';
import { PointStatusBadge } from '../ui/PointStatusBadge';
import { cardPoints, pointIconState } from './device-status';
import type { FloorDevice, FloorPoint } from './types';

function PointTile({ point }: { point: FloorPoint }) {
  return (
    <li
      className="device-card__tile"
      data-level={point.level}
      data-disarmed={point.disarmed || undefined}
      title={`${point.label} ${point.code}${point.disarmed ? '（警報開關關閉）' : ''}`}
    >
      <span className="device-card__tile-icon">
        <EquipmentIcon kind={point.kind} state={pointIconState(point)} />
        {point.level !== 'normal' && (
          <PointStatusBadge
            state={
              point.level === 'offline'
                ? 'offline'
                : (point.ack ?? 'unacknowledged')
            }
          />
        )}
      </span>
      <strong>{point.value}</strong>
      <small>{point.label}</small>
      <span className="floor-plan-sr-only">{point.code}</span>
      {point.signal && (
        <span className="device-card__signal" aria-hidden="true">
          {point.signal}
        </span>
      )}
    </li>
  );
}

export function DeviceCard({
  device,
  onAcknowledge,
}: {
  device: FloorDevice;
  onAcknowledge?: (point: FloorPoint) => void;
}) {
  const points = cardPoints(device);
  const tiles = points.filter(({ display }) => display !== 'value');
  const values = points.filter(({ display }) => display === 'value');
  const alarms = device.points.filter(({ level }) => level === 'alarm');
  return (
    <>
      <header className="device-card__header">
        <strong>{device.label}</strong>
        <small>
          {device.id}
          {device.room ? ` · ${device.room}` : ''}
        </small>
      </header>
      {tiles.length > 0 && (
        <ul className="device-card__tiles">
          {tiles.map((point) => (
            <PointTile key={point.id} point={point} />
          ))}
        </ul>
      )}
      {values.length > 0 && (
        <dl className="device-card__values">
          {values.map((point) => (
            <div key={point.id} data-level={point.level}>
              <dt>{point.label}</dt>
              <dd>
                {point.value}
                {point.level !== 'normal' && (
                  <PointStatusBadge
                    state={
                      point.level === 'offline'
                        ? 'offline'
                        : (point.ack ?? 'unacknowledged')
                    }
                  />
                )}
                <span className="floor-plan-sr-only">{point.code}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {alarms.length > 0 && (
        <ul className="device-card__alarms" aria-live="polite">
          {alarms.map((point) => {
            const acknowledged = point.ack === 'acknowledged';
            return (
              <li key={point.id}>
                <PointStatusBadge
                  state={acknowledged ? 'acknowledged' : 'unacknowledged'}
                />
                <span>
                  <strong>{point.label}</strong>{' '}
                  {acknowledged ? '已確認・未復歸' : '未確認'}
                </span>
                {!acknowledged && onAcknowledge && (
                  <button
                    type="button"
                    aria-label={`確認${point.label}警報`}
                    onClick={() => onAcknowledge(point)}
                  >
                    確認
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {device.controls && (
        <div className="device-card__controls">{device.controls}</div>
      )}
    </>
  );
}
