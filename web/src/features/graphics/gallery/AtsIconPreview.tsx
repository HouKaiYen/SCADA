import { EquipmentIcon } from '../../../shared/ui/EquipmentIcon';
import { PointStatusBadge } from '../../../shared/ui/PointStatusBadge';
import './ats-icon-preview.css';

const atsFeedback = [
  { utility: 1, generator: 0, state: 'ats-normal', label: '台電供電' },
  { utility: 0, generator: 1, state: 'ats-backup', label: '發電機供電警報' },
  { utility: 0, generator: 0, state: 'ats-no-feedback', label: '無到位回授' },
  {
    utility: 1,
    generator: 1,
    state: 'ats-dual-feedback',
    label: '兩側皆有回授',
  },
] as const;

export function AtsIconPreview() {
  return (
    <section className="panel wide" id="ats-preview">
      <h2>ATS 自動切換開關</h2>
      <p>DI 1 表示該側到位。此預覽將切到發電機供電視為警報，實際依案場設定。</p>
      <ul className="ats-preview__cases">
        {atsFeedback.map(({ utility, generator, state, label }) => {
          const alarm = state === 'ats-backup';
          return (
            <li key={state}>
              <div className="ats-preview__sources">
                <span data-supplying={state === 'ats-normal'}>
                  台電側 <small>DI {utility}</small>
                </span>
                <span data-supplying={alarm}>
                  發電機側 <small>DI {generator}</small>
                </span>
              </div>
              <div
                className="ats-preview__marker icon-catalog__marker"
                data-point-alarm={alarm ? 'unacknowledged' : undefined}
              >
                <EquipmentIcon kind="ats" state={state} />
                {alarm && <PointStatusBadge state="unacknowledged" />}
              </div>
              <span className="ats-preview__load">負載</span>
              <strong>{label}</strong>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
