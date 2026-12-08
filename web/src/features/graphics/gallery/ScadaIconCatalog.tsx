import { useState, type ComponentProps } from 'react';
import {
  EquipmentIcon,
  isEquipmentAlarmState,
} from '../../../shared/ui/EquipmentIcon';
import { PointStatusBadge } from '../../../shared/ui/PointStatusBadge';
import { PreviewIntercomCard } from '../../intercom/PreviewIntercomCard';
import './scada-icon-catalog.css';

type Icon = Required<ComponentProps<typeof EquipmentIcon>>;
type Sample = Icon & { label: string };
type Row = { name: string; samples: Sample[] };
type AlarmPreviewState = 'unacknowledged' | 'acknowledged';

function sample(
  kind: Icon['kind'],
  state: Icon['state'],
  label: string,
): Sample {
  return { kind, state, label };
}

const equipmentRows: Row[] = [
  {
    name: '斷路器 · 只顯示狀態',
    samples: [
      sample('breaker', 'on', '合閘'),
      sample('breaker', 'off', '分閘'),
    ],
  },
  {
    name: '通用開關',
    samples: [sample('switch', 'on', '開啟'), sample('switch', 'off', '關閉')],
  },
  {
    name: '泵浦',
    samples: [
      sample('pump', 'running', '運轉'),
      sample('pump', 'stopped', '停止'),
    ],
  },
  {
    name: '發電機',
    samples: [
      sample('generator', 'running', '運轉'),
      sample('generator', 'stopped', '停止'),
    ],
  },
  {
    name: '風機',
    samples: [
      sample('fan', 'running', '運轉'),
      sample('fan', 'stopped', '停止'),
    ],
  },
  {
    name: '空調',
    samples: [
      sample('acSwitch', 'running', '運轉'),
      sample('acSwitch', 'stopped', '停止'),
    ],
  },
  {
    name: '電梯',
    samples: [
      sample('elevator', 'going-up', '上行'),
      sample('elevator', 'going-down', '下行'),
      sample('elevator', 'stopped', '停止'),
    ],
  },
  {
    name: '門位 · 常開',
    samples: [
      sample('door', 'normal', '開啟'),
      sample('doorClosed', 'stopped', '關閉'),
    ],
  },
  {
    name: '門位 · 常關',
    samples: [
      sample('doorClosed', 'normal', '關閉'),
      sample('door', 'stopped', '開啟'),
    ],
  },
  {
    name: '喇叭',
    samples: [
      sample('alarmHorn', 'stopped', '待命'),
      sample('alarmHorn', 'sounding', '鳴響'),
    ],
  },
];

const alarmRows: Row[] = [
  {
    name: '風機 · 運轉與故障分開顯示',
    samples: [
      sample('fan', 'running', '運轉中'),
      sample('fault', 'fault', '風機故障'),
    ],
  },
  {
    name: '斷路器 · 分合與故障分開顯示',
    samples: [
      sample('breaker', 'on', '合閘'),
      sample('fault', 'fault', '斷路器故障'),
    ],
  },
  {
    name: '空調 · 運轉與故障分開顯示',
    samples: [
      sample('acSwitch', 'running', '運轉中'),
      sample('fault', 'fault', '空調故障'),
    ],
  },
  {
    name: '淹水感知',
    samples: [
      sample('flood', 'normal', '未偵測淹水'),
      sample('flood', 'flood-detected', '淹水警報'),
    ],
  },
  {
    name: '押扣',
    samples: [
      sample('pushButton', 'normal', '未觸發'),
      sample('pushButton', 'fault', '押扣觸發'),
    ],
  },
  {
    name: '門位 · 常開',
    samples: [
      sample('door', 'normal', '開啟・無警報'),
      sample('doorClosed', 'fault', '關閉警報'),
    ],
  },
  {
    name: '門位 · 常關',
    samples: [
      sample('doorClosed', 'normal', '關閉・無警報'),
      sample('door', 'fault', '開啟警報'),
    ],
  },
  {
    name: '窗戶 · 常開',
    samples: [
      sample('windowOpen', 'normal', '開啟・無警報'),
      sample('window', 'fault', '關閉警報'),
    ],
  },
  {
    name: '窗戶 · 常關',
    samples: [
      sample('window', 'normal', '關閉・無警報'),
      sample('windowOpen', 'fault', '開啟警報'),
    ],
  },
  {
    name: '捲門 · 常開',
    samples: [
      sample('shutterOpen', 'normal', '開啟・無警報'),
      sample('shutter', 'fault', '關閉警報'),
    ],
  },
  {
    name: '捲門 · 常關',
    samples: [
      sample('shutter', 'normal', '關閉・無警報'),
      sample('shutterOpen', 'fault', '開啟警報'),
    ],
  },
  {
    name: '水箱蓋',
    samples: [
      sample('tankHatch', 'normal', '關閉'),
      sample('tankHatch', 'fault', '開啟警報'),
    ],
  },
  {
    name: '水位',
    samples: [
      sample('waterLevel', 'water-normal', '水位正常'),
      sample('waterLevel', 'water-high', '高水位警報'),
      sample('waterLevel', 'water-low', '低水位警報'),
    ],
  },
  {
    name: '緊急求救',
    samples: [
      sample('sos', 'normal', '待命'),
      sample('sos', 'fault', '緊急求救警報'),
      sample('sos', 'fault', '對講機求救'),
    ],
  },
  {
    name: '電壓',
    samples: [
      sample('voltage', 'normal', '電壓正常'),
      sample('voltage', 'fault', '電壓異常'),
    ],
  },
  {
    name: '溫度',
    samples: [
      sample('temperature', 'normal', '溫度正常'),
      sample('temperature', 'fault', '溫度異常'),
    ],
  },
  {
    name: '濾網壓差',
    samples: [
      sample('filter', 'normal', '壓差正常'),
      sample('filter', 'fault', '壓差偏高警報'),
    ],
  },
  {
    name: '油位',
    samples: [
      sample('oilLevel', 'normal', '油位正常'),
      sample('oilLevel', 'fault', '高油位警報'),
      sample('oilLevel', 'fault', '低油位警報'),
    ],
  },
  {
    name: '爬梯蓋',
    samples: [
      sample('ladderHatch', 'normal', '關閉'),
      sample('ladderHatch', 'fault', '開啟警報'),
    ],
  },
  {
    name: '喇叭',
    samples: [
      sample('alarmHorn', 'stopped', '待命'),
      sample('alarmHorn', 'sounding', '警報鳴響'),
    ],
  },
  {
    name: '紅外線',
    samples: [
      sample('infrared', 'normal', '未偵測'),
      sample('infrared', 'fault', '偵測警報'),
    ],
  },
  {
    name: '玻璃破碎（音頻偵測）',
    samples: [
      sample('glassBreak', 'normal', '未偵測'),
      sample('glassBreak', 'fault', '偵測警報'),
    ],
  },

  {
    name: '漏水',
    samples: [
      sample('waterLeak', 'normal', '未偵測漏水'),
      sample('waterLeak', 'fault', '漏水警報'),
    ],
  },
  {
    name: '一氧化碳',
    samples: [
      sample('carbonMonoxide', 'normal', '一氧化碳正常'),
      sample('carbonMonoxide', 'fault', '一氧化碳警報'),
    ],
  },
  {
    name: '瓦斯偵測',
    samples: [
      sample('gasLeak', 'normal', '未偵測外洩'),
      sample('gasLeak', 'fault', '瓦斯外洩警報'),
    ],
  },
  {
    name: '設備狀態',
    samples: [
      sample('normal', 'normal', '正常'),
      sample('fault', 'fault', '通用設備故障'),
      sample('offline', 'offline', '通訊離線'),
    ],
  },
];

const subsystemIcons: Sample[] = [
  sample('acSwitch', 'stopped', '空調與通風'),
  sample('water', 'stopped', '給排水'),
  sample('waterMeter', 'stopped', '水表頁面'),
  sample('power', 'stopped', '電力'),
  sample('meter', 'stopped', '電表頁面'),
  sample('light', 'stopped', '照明'),
  sample('elevator', 'stopped', '電梯'),
  sample('doorClosed', 'stopped', '門禁與出入口'),
  sample('camera', 'stopped', '影像監控'),
  sample('intercom', 'stopped', '對講機'),
  sample('gasLeak', 'stopped', '環境與氣體偵測'),
  sample('property', 'stopped', '物業管理'),
];

function CatalogRows({
  rows,
  alarmState,
}: {
  rows: Row[];
  alarmState?: AlarmPreviewState;
}) {
  return (
    <div className="icon-catalog__rows">
      {rows.map(({ name, samples }) => (
        <section className="icon-catalog__row" key={name}>
          <h3>{name}</h3>
          <ul className="icon-catalog__samples">
            {samples.map(({ label, ...icon }) => {
              const pointAlarm = isEquipmentAlarmState(icon.state)
                ? alarmState
                : undefined;
              return (
                <li key={label}>
                  <span
                    className="icon-catalog__marker"
                    data-point-alarm={pointAlarm}
                  >
                    <EquipmentIcon {...icon} />
                    {pointAlarm && <PointStatusBadge state={pointAlarm} />}
                  </span>
                  <span>{label}</span>
                  {pointAlarm && (
                    <small className="icon-catalog__alarm-state">
                      {pointAlarm === 'acknowledged'
                        ? '已確認・未復歸'
                        : '未確認'}
                    </small>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function AcknowledgmentPreview({
  alarmState,
  onToggle,
}: {
  alarmState: AlarmPreviewState;
  onToggle: () => void;
}) {
  const acknowledged = alarmState === 'acknowledged';
  return (
    <div className="icon-catalog__acknowledgment">
      <span className="icon-catalog__marker" data-point-alarm={alarmState}>
        <EquipmentIcon kind="waterLeak" state="fault" />
        <PointStatusBadge state={alarmState} />
      </span>
      <div>
        <h3>警報確認圖示</h3>
        <div role="status">
          <span className="status" data-state="異常">
            未復歸
          </span>{' '}
          <span>{acknowledged ? '已確認' : '未確認'}</span>
        </div>
      </div>
      <button
        className="icon-catalog__ack-action"
        type="button"
        onClick={onToggle}
      >
        <EquipmentIcon kind="acknowledged" state="acknowledged" />
        {acknowledged ? '重置示範' : '示範確認警報'}
      </button>
    </div>
  );
}

export function ScadaIconCatalog() {
  const [alarmState, setAlarmState] =
    useState<AlarmPreviewState>('unacknowledged');

  return (
    <>
      <div className="icon-catalog__links">
        <a href="#equipment-states">設備運轉狀態</a>
        <a href="#alarm-states">警報與確認</a>
        <a href="#subsystem-icons">子系統導覽</a>
        <a href="#intercom-subsystem">對講機卡片</a>
        <a href="#ats-preview">ATS 圖示</a>
        <a href="#lighting-preview">照明圖例與迴路</a>
        <a href="#floor-point-preview">平面圖示範</a>
      </div>
      <section className="panel wide" id="equipment-states">
        <h2>平面圖 · 設備運轉狀態</h2>
        <p>有動作回授的設備用動畫表示。門位的開啟與關閉使用固定圖示。</p>
        <CatalogRows rows={equipmentRows} />
      </section>
      <section className="panel wide" id="alarm-states">
        <h2>平面圖 · 警報與確認</h2>
        <p>
          設備故障一律以通用設備故障圖示顯示，不疊加在運轉或分合圖示上。門位、窗戶與捲門範例以異於設定的常態位置示範警報。點位接線與觸發條件依案場設定。
        </p>
        <AcknowledgmentPreview
          alarmState={alarmState}
          onToggle={() =>
            setAlarmState((current) =>
              current === 'acknowledged' ? 'unacknowledged' : 'acknowledged',
            )
          }
        />
        <CatalogRows rows={alarmRows} alarmState={alarmState} />
      </section>
      <section className="panel wide" id="subsystem-icons">
        <h2>子系統導覽圖示</h2>
        <ul className="icon-catalog__samples">
          {subsystemIcons.map(({ label, ...icon }) => (
            <li
              key={label}
              id={icon.kind === 'meter' ? 'power-page-icons' : undefined}
            >
              <EquipmentIcon {...icon} />
              {icon.kind === 'intercom' ? (
                <a href="#intercom-subsystem">{label}</a>
              ) : (
                <span>{label}</span>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section className="panel wide" id="intercom-subsystem">
        <h2>對講機子系統</h2>
        <PreviewIntercomCard />
      </section>
    </>
  );
}
