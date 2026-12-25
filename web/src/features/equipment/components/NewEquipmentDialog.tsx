import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { HomePageOptions } from './HomePageOptions';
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
  const pages = site.homePagesOf(subsystemId);
  const [pageId, setFloorId] = useState(defaultFloor ?? pages[0]?.id ?? '');
  const [name, setName] = useState('');
  const [meterKind, setMeterKind] = useState<MeterKind>('electric');
  const [moduleId, setModuleId] = useState(() => defaultMeterModule(data));
  const isMeter = subsystemId === energySubsystem;
  const isFire = subsystemId === 'fire';
  // 能源管理的設備不指定頁面
  const validFloor = isMeter || pages.some((item) => item.id === pageId);

  // 與伺服器的規則相同：同一子系統同一頁面不可同名，不分大小寫
  const duplicate = data.equipment.some(
    (item) =>
      item.subsystemId === subsystemId &&
      (item.pageId || '') === (isMeter ? '' : pageId) &&
      item.name.toLowerCase() === name.trim().toLowerCase(),
  );
  const ready = name.trim() !== '' && validFloor && !duplicate;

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
          if (ready && subsystemId)
            onCreate({
              name: name.trim(),
              subsystemId,
              pageId: isMeter ? '' : pageId,
              ...(isMeter && { meter: { kind: meterKind, moduleId } }),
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
              setFloorId(site.homePagesOf(id)[0]?.id ?? '');
            }}
          />
        </label>
        {!isMeter && (
          <label>
            頁面
            <select
              value={validFloor ? pageId : ''}
              onChange={(event) => setFloorId(event.target.value)}
            >
              {pages.length === 0 && (
                <option value="">（沒有可選的頁面）</option>
              )}
              <HomePageOptions pages={pages} />
            </select>
          </label>
        )}
        {!isMeter && pages.length === 0 && (
          <p className="hint">
            此子系統沒有頁面。請先配置一個平面圖頁或點位總表。{' '}
            <Link to="/engineering?step=pages">前往「子系統及頁面」</Link>
          </p>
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
            aria-invalid={duplicate || undefined}
            onChange={(event) => setName(event.target.value)}
          />
          {duplicate && (
            <span className="field-error" role="alert">
              {isMeter ? '已有相同名稱的計量設備' : '此頁面已有相同名稱的設備'}
            </span>
          )}
        </label>
        <div className="new-equipment-actions">
          <button className="primary" disabled={!ready}>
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
