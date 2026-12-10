import { EquipmentIcon } from '../../shared/ui/EquipmentIcon';
import { isConfigured, subsystems } from './preview-subsystems';
import './preview-subsystems.css';

const navigationIcons = {
  hvac: 'fan',
  power: 'power',
  lighting: 'light',
  intercom: 'intercom',
  ventilation: 'fan',
  water: 'water',
  safety: 'carbonMonoxide',
  fire: 'alarmHorn',
  parking: 'shutter',
  elevator: 'elevator',
  surveillance: 'camera',
  access: 'doorClosed',
} as const;

export function PreviewSubsystemList({
  editing = false,
}: {
  editing?: boolean;
}) {
  const prefix = editing ? '/engineering/graphics' : '/monitoring/subsystems';
  const items = editing
    ? subsystems
    : subsystems.filter((item) => isConfigured(item.id));
  return (
    <section className="panel wide">
      <h2>{editing ? '圖控管理' : '子系統'}</h2>
      <div className="subsystems">
        {items.length === 0 && <p>此案場尚未配置子系統。</p>}
        {items.map((item) => (
          <a
            className={editing ? 'subsystem' : 'subsystem subsystem-entry'}
            key={item.id}
            href={`${prefix}/${item.id}`}
          >
            {!editing && <EquipmentIcon kind={navigationIcons[item.id]} />}
            <strong>{item.name}</strong>
            {editing && (
              <>
                <span className="status" data-state={item.state}>
                  {item.state}
                </span>
                <small>{item.asset}</small>
              </>
            )}
          </a>
        ))}
        <a
          className={editing ? 'subsystem' : 'subsystem subsystem-entry'}
          href={
            editing
              ? '/engineering/graphics/reliability'
              : '/monitoring/reliability'
          }
        >
          {!editing && <EquipmentIcon kind="normal" />}
          <strong>可靠度分析</strong>
          {editing && <small>選擇設備與運轉、過載點位</small>}
        </a>
      </div>
    </section>
  );
}
