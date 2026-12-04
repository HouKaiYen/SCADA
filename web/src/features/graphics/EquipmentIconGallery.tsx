import { EquipmentIcon } from '../../shared/ui/EquipmentIcon';
import type { ComponentProps } from 'react';

type IconSample = ComponentProps<typeof EquipmentIcon> & { label: string };

const groups: { name: string; samples: IconSample[] }[] = [
  {
    name: '共用狀態',
    samples: [
      { kind: 'fault', state: 'fault', label: '故障' },
      { kind: 'offline', state: 'offline', label: '通訊離線' },
    ],
  },
  {
    name: '空調與通風',
    samples: [
      { kind: 'fan', state: 'running', label: '風機運轉' },
      { kind: 'fan', state: 'stopped', label: '風機停止' },
    ],
  },
  {
    name: '給排水',
    samples: [
      { kind: 'pump', state: 'running', label: '泵浦運轉' },
      { kind: 'pump', state: 'stopped', label: '泵浦停止' },
      { kind: 'valve', state: 'stopped', label: '閥門' },
    ],
  },
  {
    name: '照明',
    samples: [
      { kind: 'light', state: 'on', label: '燈光開啟' },
      { kind: 'light', state: 'off', label: '燈光關閉' },
      { kind: 'switch', state: 'on', label: '開關開啟' },
      { kind: 'switch', state: 'off', label: '開關關閉' },
    ],
  },
  {
    name: '電力',
    samples: [
      { kind: 'breaker', state: 'on', label: '斷路器合閘' },
      { kind: 'breaker', state: 'off', label: '斷路器分閘' },
      { kind: 'meter', state: 'stopped', label: '電表' },
    ],
  },
  {
    name: '影像監控',
    samples: [{ kind: 'camera', state: 'stopped', label: '攝影機' }],
  },
];

export function EquipmentIconGallery() {
  return (
    <div className="overview">
      {groups.map(({ name, samples }) => (
        <section className="panel" key={name}>
          <h2>{name}</h2>
          <ul className="icon-samples">
            {samples.map(({ label, ...icon }) => (
              <li key={label}>
                <EquipmentIcon {...icon} />
                <span>{label}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
