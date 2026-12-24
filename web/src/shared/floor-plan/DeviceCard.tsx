import { EquipmentIcon, PointStatusBadge } from '@/shared/ui';
import { arrangeRows, isTile } from './card-layout';
import { cardPoints, pointIconState } from './device-status';
import type { FloorDevice, FloorPoint } from './types';
import { useCardArrange } from './use-card-arrange';

type BlockProps = ReturnType<ReturnType<typeof useCardArrange>>;

function PointTile({ point, block }: { point: FloorPoint; block: BlockProps }) {
  return (
    <li
      {...block}
      className="device-card__tile"
      data-level={point.level}
      data-disarmed={point.disarmed || undefined}
      title={`${point.label} ${point.code}${point.disarmed ? '（警報開關關閉）' : ''}`}
    >
      <span className="device-card__tile-icon">
        <EquipmentIcon kind={point.kind} state={pointIconState(point)} />
        {point.level !== 'normal' && point.level !== 'disabled' && (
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

function PointValue({
  point,
  block,
}: {
  point: FloorPoint;
  block: BlockProps;
}) {
  return (
    <div {...block} data-level={point.level}>
      <dt>{point.label}</dt>
      <dd>
        {point.value}
        {point.level !== 'normal' && point.level !== 'disabled' && (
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
  );
}

/** 相鄰的數值列合為一個清單，圖示磚每列一個清單。 */
function cardSections(rows: FloorPoint[][]) {
  const sections: { tiles: boolean; points: FloorPoint[] }[] = [];
  for (const row of rows) {
    const tiles = isTile(row[0]);
    const last = sections.at(-1);
    if (!tiles && last && !last.tiles) last.points.push(...row);
    else sections.push({ tiles, points: [...row] });
  }
  return sections;
}

export function DeviceCard({
  device,
  onAcknowledge,
  onArrange,
}: {
  device: FloorDevice;
  onAcknowledge?: (point: FloorPoint) => void;
  /** 提供時可拖曳點位區塊調整排列；警報與控制固定在下方 */
  onArrange?: (rows: string[][]) => void;
}) {
  const rows = arrangeRows(cardPoints(device), device.cardRows);
  const blockOf = useCardArrange(rows, onArrange);
  const alarms = device.points.filter(({ level }) => level === 'alarm');
  return (
    <>
      <header className="device-card__header">
        <strong>{device.label}</strong>
        <small>
          {[device.code ?? device.id, device.room].filter(Boolean).join(' · ')}
        </small>
      </header>
      {rows.length > 0 && (
        <div
          className="device-card__points"
          data-arrange-card={onArrange ? true : undefined}
        >
          {cardSections(rows).map(({ tiles, points }) =>
            tiles ? (
              <ul key={points[0].id} className="device-card__tiles">
                {points.map((point) => (
                  <PointTile
                    key={point.id}
                    point={point}
                    block={blockOf(point)}
                  />
                ))}
              </ul>
            ) : (
              <dl key={points[0].id} className="device-card__values">
                {points.map((point) => (
                  <PointValue
                    key={point.id}
                    point={point}
                    block={blockOf(point)}
                  />
                ))}
              </dl>
            ),
          )}
        </div>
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
                    disabled={point.acknowledging}
                    onClick={() => onAcknowledge(point)}
                  >
                    確認
                  </button>
                )}
                {!acknowledged && point.ackFailed && (
                  <p className="field-error" role="alert">
                    確認失敗，請再試一次。
                  </p>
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
