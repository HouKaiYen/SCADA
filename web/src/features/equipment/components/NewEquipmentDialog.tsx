import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { firePanelTypes } from '../model/fire-panel';
import type { Equipment, EquipmentData, MeterKind } from '../model/equipment';
import {
  defaultMeterModule,
  energySubsystem,
  meterItems,
  meterKindNames,
} from '../model/meter';
import { ModuleOptions } from '@/features/communication';
import { siteInfo } from '../model/point-shared';
import { SubsystemSelect } from '@/features/subsystems';
import './equipment.css';

/** 新增設備的彈出視窗。點背景不關閉，避免誤觸遺失輸入；以取消或 Esc 離開。 */
export function NewEquipmentDialog({
  data,
  defaultSubsystem,
  defaultFloor,
  onCreate,
  onCancel,
}: {
  data: EquipmentData;
  defaultSubsystem?: string;
  defaultFloor?: string;
  onCreate: (values: {
    name: string;
    subsystemId: string;
    pageId: string;
    meter?: Equipment['meter'];
    firePanel?: boolean;
  }) => void;
  onCancel: () => void;
}) {
  const site = siteInfo();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const [subsystemId, setSubsystemId] = useState(
    defaultSubsystem ?? site.enabledSubsystems[0]?.id ?? '',
  );
  const pages = site.pagesOf(subsystemId);
  const [pageId, setFloorId] = useState(defaultFloor ?? pages[0]?.id ?? '');
  const [name, setName] = useState('');
  const [meterKind, setMeterKind] = useState<MeterKind>('electric');
  const [moduleId, setModuleId] = useState(() => defaultMeterModule(data));
  const isMeter = subsystemId === energySubsystem;
  const isFire = subsystemId === 'fire';
  const [fireType, setFireType] = useState('equipment');
  // 能源管理的設備與受信總機不放在平面圖，不選頁面
  const offPlan = isMeter || (isFire && fireType === 'panel');
  const validFloor = offPlan || pages.some((item) => item.id === pageId);

  useEffect(() => {
    dialog.current?.showModal();
    nameInput.current?.focus();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="icon-dialog new-equipment-dialog"
      aria-labelledby={titleId}
      onClose={onCancel}
    >
      <form
        className="icon-dialog-body new-equipment-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim() && subsystemId && validFloor)
            onCreate({
              name: name.trim(),
              subsystemId,
              pageId: offPlan ? '' : pageId,
              ...(isMeter && { meter: { kind: meterKind, moduleId } }),
              ...(isFire && { firePanel: fireType === 'panel' }),
            });
        }}
      >
        <header className="icon-dialog-head">
          <h3 id={titleId}>新增設備</h3>
        </header>
        <label>
          子系統
          <SubsystemSelect
            items={site.enabledSubsystems}
            value={subsystemId}
            onSelect={(id) => {
              setSubsystemId(id);
              setFloorId(site.pagesOf(id)[0]?.id ?? '');
            }}
          />
        </label>
        {!offPlan && (
          <label>
            頁面
            <select
              value={validFloor ? pageId : ''}
              onChange={(event) => setFloorId(event.target.value)}
            >
              {pages.length === 0 && (
                <option value="">（沒有可選的平面圖頁）</option>
              )}
              {[...pages].reverse().map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {!offPlan && pages.length === 0 && (
          <p className="hint">
            此子系統沒有平面圖頁，設備不能只放在點位總表。請先配置一個平面圖頁，不必上傳圖面。{' '}
            <Link to="/engineering?step=pages">前往「子系統及頁面」</Link>
          </p>
        )}
        {isFire && (
          <>
            <label>
              類型
              <select
                value={fireType}
                onChange={(event) => setFireType(event.target.value)}
              >
                {firePanelTypes.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <p className="hint">
              {fireType === 'panel'
                ? '不放在平面圖，不必選頁面；可將點位或警報群組放上消防的點位總表。'
                : '顯示在消防的設備平面圖，與給排水、電力等設備相同。'}
            </p>
          </>
        )}
        {isMeter && (
          <>
            <label>
              類型
              <select
                value={meterKind}
                onChange={(event) =>
                  setMeterKind(event.target.value as MeterKind)
                }
              >
                {Object.entries(meterKindNames).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              通訊模組
              <select
                value={moduleId}
                onChange={(event) => setModuleId(event.target.value)}
              >
                <ModuleOptions modules={data.modules} />
              </select>
            </label>
            <p className="hint">
              顯示項目：
              {meterItems[meterKind].map(({ label }) => label).join('、')}。
              <br />
              模組有多個迴路時，每個迴路建立一顆{meterKindNames[meterKind]}。
            </p>
          </>
        )}
        <label>
          設備名稱
          <input
            value={name}
            placeholder={
              isFire
                ? '例如 消防泵浦 FP-01'
                : !isMeter
                  ? '例如 空調箱 AHU-02'
                  : meterKind === 'water'
                    ? '例如 冷卻水塔補水表'
                    : '例如 3F 插座迴路'
            }
            ref={nameInput}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="new-equipment-actions">
          <button
            className="primary"
            disabled={name.trim() === '' || !validFloor}
          >
            建立設備
          </button>
          <button type="button" onClick={() => dialog.current?.close()}>
            取消
          </button>
        </div>
      </form>
    </dialog>
  );
}
