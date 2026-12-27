import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import {
  type Equipment,
  loadEquipmentData,
  siteInfo,
} from '@/features/equipment';
import { orderedSubsystems } from '@/features/subsystems';
import { LoadError, LoadingBlock, PageSave } from '@/shared/ui';
import {
  bindingErrors,
  hasSignal,
  signalOptions,
  suggestBinding,
  type ReliabilityBinding,
  type ReliabilityBindings,
  type Signal,
  type SignalOption,
} from '../model/reliability';
import { bindingsQuery, useSaveReliability } from '../api/reliability-queries';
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
      <td data-label="位置">{place}</td>
      {binding ? (
        <>
          <td data-label="運轉點位">
            <SignalSelect
              label={`${equipment.name} 運轉點位`}
              options={options}
              signal={binding.run}
              error={errors.run}
              onChange={(run) => onChange({ ...binding, run })}
            />
          </td>
          <td data-label="過載點位">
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
            ? '唯讀的狀態點位不足兩個，請先到「設備與點位」新增'
            : ''}
        </td>
      )}
    </tr>
  );
}

const sameBinding = (a: ReliabilityBinding, b?: ReliabilityBinding) =>
  b !== undefined && JSON.stringify(a) === JSON.stringify(b);

/** 工程區：勾選納入分析的設備，並指定運轉與過載點位。 */
export function ReliabilityEditor() {
  const saved = useQuery(bindingsQuery);
  if (saved.data) return <ReliabilityForm saved={saved.data} />;
  return (
    <section className="panel reliability">
      <h2>選擇分析設備</h2>
      {saved.isError ? (
        <LoadError
          what="可靠度設定"
          error={saved.error}
          onRetry={() => void saved.refetch()}
        />
      ) : (
        <LoadingBlock what="可靠度設定" minHeight={200} />
      )}
    </section>
  );
}

function ReliabilityForm({ saved }: { saved: ReliabilityBindings }) {
  const [{ equipment, points }] = useState(loadEquipmentData);
  const [site] = useState(siteInfo);
  // 尚未修改時跟著伺服器的內容
  const [draft, setDraft] = useState<ReliabilityBindings>();
  // 儲存完成時用來判斷途中有沒有再修改
  const latestDraft = useRef(draft);
  const bindings = draft ?? saved;
  const save = useSaveReliability();
  const [subsystemId, setSubsystemId] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [status, setStatus] = useState('');

  const subsystemIds = orderedSubsystems()
    .map(({ id }) => id)
    .filter((id) => equipment.some((item) => item.subsystemId === id));
  const visible = equipment.filter(
    (item) => !subsystemId || item.subsystemId === subsystemId,
  );
  const selected = equipment.filter(({ id }) => bindings[id]);

  const dirty = draft !== undefined;

  function update(next: ReliabilityBindings) {
    latestDraft.current = next;
    setDraft(next);
    setStatus('');
  }

  function toggle(item: Equipment, checked: boolean) {
    const next: Record<string, ReliabilityBinding> = { ...bindings };
    if (checked) next[item.id] = suggestBinding(item, points);
    else delete next[item.id];
    update(next);
  }

  function submit() {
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
    setStatus('');
    save.mutate(
      {
        saved: selected
          .filter(({ id }) => !sameBinding(bindings[id], saved[id]))
          .map(
            ({ id }) =>
              [id, bindings[id] as Required<ReliabilityBinding>] as const,
          ),
        removed: Object.keys(saved).filter((id) => !bindings[id]),
      },
      {
        onSuccess: () => {
          if (latestDraft.current !== draft) return;
          setDraft(undefined);
          setAttempted(false);
          setStatus('已儲存，監控區的可靠度分析會列出這些設備。');
        },
        onError: (error) => setStatus(`儲存失敗：${error.message}`),
      },
    );
  }

  return (
    <form
      className="panel reliability"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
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
                place={`${site.subsystemName(item.subsystemId)}／${site.pageName(item.pageId)}`}
                options={signalOptions(item.id, points)}
                binding={bindings[item.id]}
                showErrors={attempted || saved[item.id] !== undefined}
                onChange={(binding) =>
                  update({ ...bindings, [item.id]: binding })
                }
                onToggle={(checked) => toggle(item, checked)}
              />
            ))}
          </tbody>
        </table>
      </div>
      <PageSave
        dirty={dirty}
        saving={save.isPending}
        status={status}
        error={dirty ? status : ''}
      />
    </form>
  );
}
