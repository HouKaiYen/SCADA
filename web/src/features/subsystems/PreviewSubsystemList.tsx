import { EquipmentIcon } from '../../shared/ui/EquipmentIcon';
import { isConfigured } from './preview-subsystems';
import { orderedSubsystems } from './subsystem-order';
import { subsystemIcon } from './subsystem-icons';
import './preview-subsystems.css';

export function PreviewSubsystemList({
  editing = false,
}: {
  editing?: boolean;
}) {
  const prefix = editing ? '/engineering/graphics' : '/monitoring/subsystems';
  const items = editing
    ? orderedSubsystems()
    : orderedSubsystems().filter((item) => isConfigured(item.id));
  return (
    <section className="panel wide">
      <h2>{editing ? '圖控管理' : '子系統'}</h2>
      <div className="subsystems">
        {items.length === 0 && <p>此案場尚未配置子系統。</p>}
        {items.map((item) => (
          <a
            className="subsystem subsystem-entry"
            data-editing={editing || undefined}
            key={item.id}
            href={`${prefix}/${item.id}`}
          >
            <EquipmentIcon kind={subsystemIcon(item.id)} />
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
          className="subsystem subsystem-entry"
          data-editing={editing || undefined}
          href={
            editing
              ? '/engineering/graphics/reliability'
              : '/monitoring/reliability'
          }
        >
          <EquipmentIcon kind="normal" />
          <strong>可靠度分析</strong>
          {editing && <small>選擇設備與運轉、過載點位</small>}
        </a>
      </div>
    </section>
  );
}
