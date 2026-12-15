import { useState } from 'react';
import type { Equipment } from '@/features/io/io';
import { loadIo } from '@/features/io/io-store';
import { siteInfo } from '@/features/io/point-shared';
import { orderedSubsystems } from '@/features/subsystems/subsystem-order';
import {
  bindingErrors,
  hasSignal,
  signalOptions,
  suggestBinding,
  type ReliabilityBinding,
  type ReliabilityBindings,
  type Signal,
  type SignalOption,
} from './reliability';
import { loadBindings, saveBindings } from './reliability-store';
import './reliability.css';

const signalKey = ({ pointId, value }: Signal) =>
  JSON.stringify([pointId, value]);

function SignalSelect({
  label,
  options,
  signal,
  error,
  onChange,
}: {
  label: string;
  options: readonly SignalOption[];
  signal?: Signal;
  error?: string;
  onChange: (signal: Signal | undefined) => void;
}) {
  return (
    <>
      <select
        aria-label={label}
        aria-invalid={error !== undefined}
        value={hasSignal(options, signal) ? signalKey(signal) : ''}
        onChange={(event) => {
          const option = options.find(
            (item) => signalKey(item) === event.currentTarget.value,
          );
          onChange(option && { pointId: option.pointId, value: option.value });
        }}
      >
        <option value="">請選擇</option>
        {options.map((option) => (
          <option key={signalKey(option)} value={signalKey(option)}>
            {option.label}
          </option>
        ))}
      </select>
      {error && <small className="reliability__error">{error}</small>}
    </>
  );
}

function EquipmentRow({
  equipment,
  place,
  options,
  binding,
  showErrors,
  onChange,
  onToggle,
}: {
  equipment: Equipment;
  place: string;
  options: readonly SignalOption[];
  binding?: ReliabilityBinding;
  showErrors: boolean;
  onChange: (binding: ReliabilityBinding) => void;
  onToggle: (selected: boolean) => void;
}) {
  const errors = binding && showErrors ? bindingErrors(binding, options) : {};
  return (
    <tr>
      <th scope="row">
        <label className="reliability__pick">
          <input
            type="checkbox"
            checked={binding !== undefined}
            disabled={!binding && options.length < 2}
            onChange={(event) => onToggle(event.currentTarget.checked)}
          />
          {equipment.name}
        </label>
      </th>
      <td>{place}</td>
      {binding ? (
        <>
          <td>
            <SignalSelect
              label={`${equipment.name} 運轉點位`}
              options={options}
              signal={binding.run}
              error={errors.run}
              onChange={(run) => onChange({ ...binding, run })}
            />
          </td>
          <td>
            <SignalSelect
              label={`${equipment.name} 過載點位`}
              options={options}
              signal={binding.overload}
              error={errors.overload}
              onChange={(overload) => onChange({ ...binding, overload })}
            />
          </td>
        </>
      ) : (
        <td colSpan={2} className="reliability__hint">
          {options.length < 2
            ? '狀態點位不足兩個，請先到「設備與點位」新增'
            : ''}
        </td>
      )}
    </tr>
  );
}

/** 工程區：勾選納入分析的設備，並指定運轉與過載點位。 */
export function ReliabilityEditor() {
  const [{ equipment, points }] = useState(loadIo);
  const [site] = useState(siteInfo);
  const [bindings, setBindings] = useState(loadBindings);
  const [subsystemId, setSubsystemId] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState('');

  const subsystemIds = orderedSubsystems()
    .map(({ id }) => id)
    .filter((id) => equipment.some((item) => item.subsystemId === id));
  const visible = equipment.filter(
    (item) => !subsystemId || item.subsystemId === subsystemId,
  );
  const selected = equipment.filter(({ id }) => bindings[id]);

  function update(next: ReliabilityBindings) {
    setBindings(next);
    setDirty(true);
    setStatus('');
  }

  function toggle(item: Equipment, checked: boolean) {
    const next: Record<string, ReliabilityBinding> = { ...bindings };
    if (checked) next[item.id] = suggestBinding(item, points);
    else delete next[item.id];
    update(next);
  }

  function save() {
    const invalid = selected.filter(
      ({ id }) =>
        Object.keys(bindingErrors(bindings[id], signalOptions(id, points)))
          .length > 0,
    );
    setAttempted(true);
    if (invalid.length > 0) {
      setSubsystemId('');
      setStatus(
        `尚未儲存，請確認點位：${invalid.map(({ name }) => name).join('、')}。`,
      );
      return;
    }
    saveBindings(
      Object.fromEntries(selected.map(({ id }) => [id, bindings[id]])),
    );
    setAttempted(false);
    setDirty(false);
    setStatus('已儲存，監控區的可靠度分析會列出這些設備。');
  }

  return (
    <form
      className="panel reliability"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <h2>選擇分析設備</h2>
      <p>勾選要分析的設備，再指定代表運轉與過載的點位。</p>
      <label className="reliability__filter">
        子系統
        <select
          value={subsystemId}
          onChange={(event) => setSubsystemId(event.currentTarget.value)}
        >
          <option value="">全部</option>
          {subsystemIds.map((id) => (
            <option key={id} value={id}>
              {site.subsystemName(id)}
            </option>
          ))}
        </select>
        <span>已選 {selected.length} 台</span>
      </label>
      <div className="reliability__scroll">
        <table className="reliability__table">
          <thead>
            <tr>
              <th scope="col">設備</th>
              <th scope="col">子系統／頁面</th>
              <th scope="col">運轉點位</th>
              <th scope="col">過載點位</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((item) => (
              <EquipmentRow
                key={item.id}
                equipment={item}
                place={`${site.subsystemName(item.subsystemId)}／${site.floorName(item.floorId)}`}
                options={signalOptions(item.id, points)}
                binding={bindings[item.id]}
                showErrors={attempted}
                onChange={(binding) =>
                  update({ ...bindings, [item.id]: binding })
                }
                onToggle={(checked) => toggle(item, checked)}
              />
            ))}
          </tbody>
        </table>
      </div>
      <div className="reliability__actions">
        <button className="primary" disabled={!dirty}>
          儲存可靠度設定
        </button>
        <output aria-live="polite">
          {status || (dirty ? '有未儲存的變更。' : '')}
        </output>
      </div>
    </form>
  );
}
