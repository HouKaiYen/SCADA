import { EquipmentIcon } from '../../shared/ui/EquipmentIcon';
import type { MeterCard } from './meters';
import './energy.css';
import './meter-history.css';

/** 能源管理的卡片；監控區與「設備與點位」的預覽共用。 */
export function MeterCardView({
  card,
  place,
  onOpen,
}: {
  card: MeterCard;
  place: string;
  /** 點卡片時（例如開啟歷史趨勢）；未提供時卡片不可點 */
  onOpen?: () => void;
}) {
  return (
    <article className={`panel meter-card${onOpen ? ' meter-card--open' : ''}`}>
      {onOpen && (
        <button
          type="button"
          className="meter-card__open"
          aria-label={`查看${card.equipment.name}歷史趨勢`}
          onClick={onOpen}
        />
      )}
      <header>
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
