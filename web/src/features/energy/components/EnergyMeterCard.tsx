import { EquipmentIcon } from '@/shared/ui';
import type { CSSProperties } from 'react';
import type { MeterCard } from '../model/meters';
import './energy.css';
import './meter-history.css';

/** 能源管理的卡片；監控區與「設備與點位」的預覽共用。 */
export function EnergyMeterCard({
  card,
  place,
  borderColor,
  onOpen,
}: {
  card: MeterCard;
  place: string;
  borderColor?: string;
  /** 點卡片時（例如開啟歷史趨勢）；未提供時卡片不可點 */
  onOpen?: () => void;
}) {
  return (
    <article
      className={`panel meter-card${onOpen ? ' meter-card--open' : ''}`}
      style={borderColor ? { borderColor } : undefined}
    >
      {onOpen && (
        <button
          type="button"
          className="meter-card__open"
          aria-label={`查看${card.equipment.name}歷史趨勢`}
          onClick={onOpen}
        />
      )}
      <header
        style={
          borderColor
            ? ({ '--meter-card-color': borderColor } as CSSProperties)
            : undefined
        }
      >
        <EquipmentIcon kind={card.kind === 'water' ? 'waterMeter' : 'meter'} />
        <div>
          <h2>{card.equipment.name}</h2>
          {place && <small>{place}</small>}
        </div>
        <span className="status" data-state={card.status}>
          {card.status}
        </span>
      </header>
      <dl>
        {card.readings.map(({ label, value, unit }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {value} <small>{unit}</small>
            </dd>
          </div>
        ))}
      </dl>
    </article>
  );
}
