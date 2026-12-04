import { isConfigured, subsystems } from './preview-subsystems';
import './preview-subsystems.css';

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
      <h2>{editing ? '圖控管理' : '案場子系統'}</h2>
      <div className="subsystems">
        {items.length === 0 && <p>此案場尚未配置子系統。</p>}
        {items.map((item) => (
          <a className="subsystem" key={item.id} href={`${prefix}/${item.id}`}>
            <strong>{item.name}</strong>
            <span className="status" data-state={item.state}>
              {item.state}
            </span>
            <small>{item.asset}</small>
          </a>
        ))}
      </div>
    </section>
  );
}
