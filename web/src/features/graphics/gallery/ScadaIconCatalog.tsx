import { useState } from 'react';
import {
  EquipmentIcon,
  isEquipmentAlarmState,
} from '../../../shared/ui/EquipmentIcon';
import { StatusMarker } from '../../../shared/ui/StatusMarker';
import {
  alarmRows,
  equipmentRows,
  subsystemIcons,
  type AlarmPreviewState,
  type Row,
} from './icon-catalog-data';
import './scada-icon-catalog.css';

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
                  <StatusMarker
                    {...icon}
                    frame={pointAlarm}
                    badge={pointAlarm ? { type: pointAlarm } : null}
                  />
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
      <StatusMarker
        kind="waterLeak"
        state="fault"
        frame={alarmState}
        badge={{ type: alarmState }}
      />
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
                <a href="#intercom-preview">{label}</a>
              ) : (
                <span>{label}</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
