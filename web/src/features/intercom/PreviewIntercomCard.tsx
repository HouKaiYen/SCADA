import { useId, useRef, useState } from 'react';
import { EquipmentIcon } from '../../shared/ui/EquipmentIcon';
import { PointStatusBadge } from '../../shared/ui/PointStatusBadge';
import previewFloor from '../graphics/preview-floor-3-12f.png';
import '../graphics/gallery/floor-plan-preview.css';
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
    description: '未觸發',
  },
] as const;

type IntercomState = {
  expanded: boolean;
  alarm?: 'unacknowledged' | 'acknowledged';
};

export function PreviewIntercomCard({ floor = 3 }: { floor?: number }) {
  const cardId = useId();
  const marker = useRef<HTMLButtonElement>(null);
  const [floorStates, setFloorStates] = useState<
    Partial<Record<number, IntercomState>>
  >({});
  const { expanded, alarm } = floorStates[floor] ?? { expanded: false };

  function updateFloor(state: IntercomState) {
    setFloorStates((current) => ({ ...current, [floor]: state }));
  }

  return (
    <>
      <div className="intercom-floor-plan">
        <img
          src={previewFloor}
          alt={`${floor} 樓平面圖`}
          width={1515}
          height={1080}
        />
        <button
          ref={marker}
          type="button"
          className="floor-marker__button intercom-floor-plan__marker"
          aria-label="梯廳對講機 IC-01"
          aria-expanded={expanded}
          aria-controls={cardId}
          data-point-alarm={alarm}
          onClick={() => updateFloor({ expanded: !expanded, alarm })}
        >
          <EquipmentIcon kind="intercom" state="stopped" />
          {alarm && <PointStatusBadge state={alarm} />}
        </button>
        <section
          id={cardId}
          hidden={!expanded}
          className="intercom-card"
          aria-label="對講機監控卡片"
        >
          <header className="intercom-card__header">
            <EquipmentIcon kind="intercom" state="stopped" />
            <div>
              <h3>梯廳對講機</h3>
              <span>{`IC-01 · ${floor} 樓梯廳`}</span>
            </div>
            <button
              type="button"
              className="intercom-card__close"
              aria-label="收起對講機卡片"
              onClick={() => {
                updateFloor({ expanded: false, alarm });
                marker.current?.focus();
              }}
            >
              ×
            </button>
          </header>
          <ul className="intercom-card__points">
            {points.map(({ id, kind, label, description }) => (
              <li
                key={id}
                hidden={alarm !== undefined && kind !== 'sos'}
                data-point-alarm={kind === 'sos' ? alarm : undefined}
              >
                <EquipmentIcon
                  kind={kind}
                  state={kind === 'sos' && alarm ? 'fault' : 'normal'}
                />
                <span className="intercom-card__point">
                  <strong>{label}</strong>
                  <small>{id}</small>
                </span>
                <div className="intercom-card__feedback">
                  <span
                    className="intercom-card__state"
                    aria-live={kind === 'sos' ? 'polite' : undefined}
                  >
                    {kind === 'sos' && alarm && (
                      <PointStatusBadge state={alarm} />
                    )}
                    {kind === 'sos' && alarm === 'acknowledged'
                      ? '已確認・未復歸'
                      : kind === 'sos' && alarm
                        ? '未確認警報'
                        : description}
                  </span>
                  {kind === 'sos' && (
                    <button
                      type="button"
                      className="intercom-card__acknowledge"
                      aria-label="確認緊急求救警報"
                      hidden={alarm !== 'unacknowledged'}
                      onClick={() =>
                        updateFloor({ expanded: true, alarm: 'acknowledged' })
                      }
                    >
                      確認
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <button
        type="button"
        className="intercom-floor-plan__simulate"
        onClick={() =>
          updateFloor(
            alarm
              ? { expanded: false }
              : { expanded: true, alarm: 'unacknowledged' },
          )
        }
      >
        {alarm ? '模擬求救復歸' : '模擬緊急求救'}
      </button>
    </>
  );
}
