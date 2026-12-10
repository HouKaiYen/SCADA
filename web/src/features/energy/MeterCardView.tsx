import { EquipmentIcon } from '../../shared/ui/EquipmentIcon';
import type { MeterCard } from './meters';
import './energy.css';

/** 能源管理的卡片；監控區與「設備與點位」的預覽共用。 */
export function MeterCardView({
  card,
  place,
}: {
  card: MeterCard;
  place: string;
}) {
  return (
    <article className="panel meter-card">
      <header>
        <EquipmentIcon kind={card.kind === 'water' ? 'waterMeter' : 'meter'} />
        <div>
          <h2>{card.equipment.name}</h2>
          <small>{place}</small>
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
