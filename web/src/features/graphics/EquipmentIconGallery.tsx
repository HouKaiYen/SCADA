import { EquipmentIcon } from '../../shared/ui/EquipmentIcon';
import { PointStatusBadge } from '../../shared/ui/PointStatusBadge';
import type { ComponentProps } from 'react';
import { useEffect, useState } from 'react';
import { LightingCircuitPreview } from './LightingCircuitPreview';
import { CameraCoveragePreview } from './CameraCoveragePreview';
import { ScadaIconCatalog } from './ScadaIconCatalog';

type IconSample = ComponentProps<typeof EquipmentIcon> & { label: string };

const atsFeedback = [
  { normal: 1, backup: 0, state: 'ats-normal', label: '常用側到位' },
  { normal: 0, backup: 1, state: 'ats-backup', label: '備用側到位' },
  { normal: 0, backup: 0, state: 'ats-no-feedback', label: '無到位回授' },
  { normal: 1, backup: 1, state: 'ats-dual-feedback', label: '兩側皆有回授' },
] as const;

const groups: { name: string; samples: IconSample[] }[] = [
  {
    name: '共用狀態',
    samples: [
      { kind: 'normal', state: 'normal', label: '正常' },
      { kind: 'fault', state: 'fault', label: '故障' },
      { kind: 'offline', state: 'offline', label: '通訊離線' },
    ],
  },
  {
    name: '空調與通風',
    samples: [
      { kind: 'fan', state: 'running', label: '風機運轉' },
      { kind: 'fan', state: 'stopped', label: '風機停止' },
      { kind: 'acSwitch', state: 'on', label: '空調開關開啟' },
      { kind: 'acSwitch', state: 'off', label: '空調開關關閉' },
    ],
  },
  {
    name: '給排水',
    samples: [
      { kind: 'pump', state: 'running', label: '泵浦運轉' },
      { kind: 'pump', state: 'stopped', label: '泵浦停止' },
      { kind: 'valve', state: 'stopped', label: '閥門' },
      { kind: 'waterLevel', state: 'water-high', label: '高水位' },
      { kind: 'waterLevel', state: 'water-normal', label: '水位正常' },
      { kind: 'waterLevel', state: 'water-low', label: '低水位' },
      { kind: 'flood', state: 'normal', label: '未偵測淹水' },
      { kind: 'flood', state: 'flood-detected', label: '偵測到淹水' },
      { kind: 'waterLeak', state: 'normal', label: '未偵測漏水' },
      { kind: 'waterLeak', state: 'fault', label: '漏水警報' },
      { kind: 'tankHatch', state: 'stopped', label: '水箱蓋' },
    ],
  },
  {
    name: '照明',
    samples: [
      { kind: 'light', state: 'on', label: '燈光開啟' },
      { kind: 'light', state: 'off', label: '燈光關閉' },
      { kind: 'switch', state: 'on', label: '開關開啟' },
      { kind: 'switch', state: 'off', label: '開關關閉' },
      { kind: 'pointLight', state: 'on', label: '點光開啟' },
      { kind: 'pointLight', state: 'off', label: '點光關閉' },
      { kind: 'areaLight', state: 'on', label: '區域照明開啟' },
      { kind: 'areaLight', state: 'off', label: '區域照明關閉' },
    ],
  },
  {
    name: '電力',
    samples: [
      { kind: 'breaker', state: 'on', label: '斷路器合閘' },
      { kind: 'breaker', state: 'off', label: '斷路器分閘' },
      { kind: 'meter', state: 'stopped', label: '電表' },
      { kind: 'voltage', state: 'normal', label: '電壓正常' },
      { kind: 'voltage', state: 'fault', label: '電壓異常' },
    ],
  },
  {
    name: '影像監控',
    samples: [{ kind: 'camera', state: 'stopped', label: '攝影機' }],
  },
  {
    name: '門位與出入口',
    samples: [
      { kind: 'door', state: 'stopped', label: '門位' },
      { kind: 'window', state: 'stopped', label: '窗戶' },
      { kind: 'shutter', state: 'stopped', label: '捲門' },
      { kind: 'ladderHatch', state: 'stopped', label: '爬梯蓋' },
      { kind: 'infrared', state: 'stopped', label: '紅外線感知' },
    ],
  },
  {
    name: '求救與押扣',
    samples: [
      { kind: 'sos', state: 'fault', label: '緊急求救' },
      { kind: 'intercom', state: 'stopped', label: '對講機' },
      { kind: 'pushButton', state: 'stopped', label: '押扣' },
      { kind: 'alarmHorn', state: 'stopped', label: '喇叭待命' },
      { kind: 'alarmHorn', state: 'sounding', label: '喇叭警報鳴響' },
    ],
  },
  {
    name: '氣體偵測',
    samples: [
      { kind: 'carbonMonoxide', state: 'normal', label: '一氧化碳正常' },
      { kind: 'carbonMonoxide', state: 'fault', label: '一氧化碳警報' },
      { kind: 'gasLeak', state: 'normal', label: '未偵測瓦斯外洩' },
      { kind: 'gasLeak', state: 'fault', label: '瓦斯外洩警報' },
    ],
  },
];

const floorPoints = [
  {
    kind: 'door',
    state: 'stopped',
    id: 'DOOR-01',
    label: '大門',
    room: '入口',
    status: '關閉',
  },
  {
    kind: 'intercom',
    state: 'fault',
    id: 'IC-01',
    label: '對講機',
    room: '梯廳',
    status: '緊急求救',
  },
  {
    kind: 'tankHatch',
    state: 'stopped',
    id: 'TK-01',
    label: '水箱蓋',
    room: '設備間',
    status: '開啟',
  },
  {
    kind: 'infrared',
    state: 'offline',
    id: 'PIR-01',
    label: '紅外線',
    room: '走廊',
    status: '離線',
  },
  {
    kind: 'voltage',
    state: 'normal',
    id: 'V-01',
    label: '電壓',
    room: '配電室',
    status: '正常',
    reading: '220 V',
  },
  {
    kind: 'carbonMonoxide',
    state: 'fault',
    id: 'CO-01',
    label: '一氧化碳',
    room: '停車區',
    status: '一氧化碳警報',
  },
  {
    kind: 'gasLeak',
    state: 'fault',
    id: 'GAS-01',
    label: '瓦斯偵測器',
    room: '廚房',
    status: '瓦斯外洩警報',
  },
  {
    kind: 'waterLeak',
    state: 'fault',
    id: 'WL-01',
    label: '漏水感知器',
    room: '管道間',
    status: '漏水警報',
  },
  {
    kind: 'alarmHorn',
    state: 'sounding',
    id: 'HORN-01',
    label: '警報喇叭',
    room: '警衛室',
    status: '鳴響中',
  },
] as const;

function FloorPlanIconPreview() {
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const [pinned, setPinned] = useState<string>();
  const [acknowledged, setAcknowledged] = useState(() => new Set(['WL-01']));
  const active = pinned ?? focused ?? hovered;

  useEffect(() => {
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        document.activeElement
          ?.closest('.floor-marker__detail')
          ?.parentElement?.querySelector<HTMLButtonElement>(
            '.floor-marker__button',
          )
          ?.focus();
        setPinned(undefined);
        setHovered(undefined);
        setFocused(undefined);
      }
    }
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, []);

  return (
    <section className="panel wide" id="floor-point-preview">
      <h2>平面圖標記預覽</h2>
      <p>移到設備圖示上可看詳情，點選可固定卡片，再點一次收起。</p>
      <div className="floor-plan">
        {floorPoints.map((point) => {
          const { id, kind, state, label, room, status } = point;
          const isAlarm = state === 'fault' || state === 'sounding';
          const isAcknowledged = isAlarm && acknowledged.has(id);
          const alarmState = isAcknowledged ? 'acknowledged' : 'unacknowledged';
          return (
            <div className="floor-plan__room" key={id}>
              <span className="floor-plan__room-name">{room}</span>
              <div
                className="floor-marker"
                data-state={isAlarm ? 'fault' : state}
                data-open={active === id}
                data-acknowledged={isAcknowledged}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) {
                    setFocused((current) =>
                      current === id ? undefined : current,
                    );
                  }
                }}
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse') setHovered(id);
                }}
                onPointerLeave={() =>
                  setHovered((current) =>
                    current === id ? undefined : current,
                  )
                }
              >
                <button
                  type="button"
                  className="floor-marker__button"
                  aria-label={`${label}，${status}${isAcknowledged ? '，已確認・未復歸' : ''}`}
                  aria-expanded={active === id}
                  aria-controls={`floor-detail-${id}`}
                  data-point-alarm={isAlarm ? alarmState : undefined}
                  onFocus={(event) => {
                    if (event.currentTarget.matches(':focus-visible'))
                      setFocused(id);
                  }}
                  onClick={() => {
                    setPinned(pinned === id ? undefined : id);
                    setHovered(undefined);
                    setFocused(undefined);
                  }}
                >
                  <EquipmentIcon kind={kind} state={state} />
                  {(isAlarm || state === 'offline') && (
                    <PointStatusBadge
                      state={isAlarm ? alarmState : 'offline'}
                    />
                  )}
                </button>
                {isAcknowledged && (
                  <span className="floor-marker__ack-label">
                    已確認・未復歸
                  </span>
                )}
                <div
                  className="floor-marker__detail"
                  id={`floor-detail-${id}`}
                  aria-hidden={active !== id}
                >
                  <strong>{label}</strong>
                  <span className="floor-marker__status">{status}</span>
                  {'reading' in point && <span>{point.reading}</span>}
                  <small>
                    {id} · {room}
                  </small>
                  {isAlarm && (
                    <button
                      type="button"
                      aria-disabled={isAcknowledged}
                      onClick={() => {
                        if (isAcknowledged) return;
                        setPinned(id);
                        setAcknowledged((current) => new Set([...current, id]));
                      }}
                    >
                      {isAcknowledged ? '已確認・未復歸' : '示範確認警報'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function EquipmentIconGallery() {
  return (
    <div className="overview">
      <ScadaIconCatalog />
      <LightingCircuitPreview />
      <CameraCoveragePreview />
      <FloorPlanIconPreview />
      <h2 className="wide">其他設備與既有圖例</h2>
      <section className="panel wide">
        <h2>ATS 自動切換開關</h2>
        <p>
          左側為常用電源，右側為備用電源，下方為負載。DI 1
          代表該側到位回授有效。
        </p>
        <ul className="icon-samples">
          {atsFeedback.map(({ normal, backup, state, label }) => (
            <li key={state}>
              <EquipmentIcon kind="ats" state={state} />
              <strong>{label}</strong>
              <small>
                常用 DI {normal} · 備用 DI {backup}
              </small>
            </li>
          ))}
        </ul>
      </section>
      {groups.map(({ name, samples }) => (
        <section className="panel" key={name}>
          <h2>{name}</h2>
          <ul className="icon-samples">
            {samples.map(({ label, ...icon }) => (
              <li key={label}>
                <EquipmentIcon {...icon} />
                {icon.kind === 'normal' ? (
                  <span className="status" data-state="正常">
                    {label}
                  </span>
                ) : (
                  <span>{label}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
