import { useEffect, useId, useRef, useState } from 'react';
import { siteInfo } from './point-shared';
import { SubsystemSelect } from '../subsystems/SubsystemSelect';
import './io.css';

/** 新增設備的彈出視窗。點背景不關閉，避免誤觸遺失輸入；以取消或 Esc 離開。 */
export function NewEquipmentDialog({
  defaultSubsystem,
  defaultFloor,
  onCreate,
  onCancel,
}: {
  defaultSubsystem?: string;
  defaultFloor?: string;
  onCreate: (values: {
    name: string;
    subsystemId: string;
    floorId: string;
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
  const floors = site.floorsOf(subsystemId);
  const [floorId, setFloorId] = useState(defaultFloor ?? floors[0]?.id ?? '');
  const [name, setName] = useState('');
  const validFloor = floors.some((item) => item.id === floorId);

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
              floorId,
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
              setFloorId(site.floorsOf(id)[0]?.id ?? '');
            }}
          />
        </label>
        <label>
          頁面
          <select
            value={validFloor ? floorId : ''}
            onChange={(event) => setFloorId(event.target.value)}
          >
            {floors.length === 0 && (
              <option value="">此子系統尚未配置頁面</option>
            )}
            {[...floors].reverse().map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          設備名稱
          <input
            value={name}
            placeholder="例如 空調箱 AHU-02"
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
