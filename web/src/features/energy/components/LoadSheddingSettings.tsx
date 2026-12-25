import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  type AlarmLevel,
  loadEquipmentData,
  levels,
} from '@/features/equipment';
import { ConflictError, saveFailure } from '@/shared/api';
import { LoadError, LoadingBlock } from '@/shared/ui';
import {
  demandSettingsQuery,
  loadSwitchesQuery,
  saveDemandSettings,
  type DemandSettings,
  type LoadSwitch,
} from '../api/demand-shedding';
import {
  activeStages,
  assignEquipment,
  chooseSwitch,
  problemsOf,
  removedStages,
  setStageCount,
  toDraft,
  toSettings,
  unassignEquipment,
  updateStage,
  type LoadShedding,
  type StageCount,
} from '../model/load-shedding';
import type { VirtualMeter } from '../model/virtual-meter';

type SharedKey =
  'contractKw' | 'threshold' | 'delaySec' | 'restoreBelow' | 'restoreDelaySec';

/** 所有階段共用的設定：契約容量、卸載門檻與延遲、復歸值與延遲。 */
const sharedFields: readonly {
  key: SharedKey;
  label: string;
  unit: string;
}[] = [
  { key: 'contractKw', label: '契約容量', unit: 'kW' },
  { key: 'threshold', label: '卸載門檻', unit: 'kW' },
  { key: 'delaySec', label: '卸載延遲', unit: '秒' },
  { key: 'restoreBelow', label: '復歸低於', unit: 'kW' },
  { key: 'restoreDelaySec', label: '復歸延遲', unit: '秒' },
];

/** 清空輸入框時視為尚未填寫。 */
const numberOf = (input: HTMLInputElement) =>
  Number.isNaN(input.valueAsNumber) ? null : input.valueAsNumber;

/** 電表頁的需量卸載設定：開啟、階段數、共用門檻，以及各階段的設備群組與警報。 */
export function LoadSheddingSettings({
  virtuals,
}: {
  virtuals: readonly VirtualMeter[];
}) {
  const settings = useQuery(demandSettingsQuery);
  if (!settings.data)
    return settings.isError ? (
      <LoadError
        what="需量卸載設定"
        error={settings.error}
        onRetry={() => void settings.refetch()}
      />
    ) : (
      <LoadingBlock what="需量卸載設定" minHeight={200} />
    );
  return <Editor server={settings.data} virtuals={virtuals} />;
}

function Editor({
  server,
  virtuals,
}: {
  server: DemandSettings;
  virtuals: readonly VirtualMeter[];
}) {
  const client = useQueryClient();
  const [data] = useState(loadEquipmentData);
  const saved = toDraft(server);
  // 尚未儲存的內容；沒有修改時跟著伺服器
  const [edited, setConfig] = useState<LoadShedding>();
  const config = edited ?? saved;
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const switches =
    useQuery(
      loadSwitchesQuery(
        config.stages.flatMap(({ equipmentIds }) => equipmentIds).sort(),
      ),
    ).data ?? [];

  const meters = data.equipment.filter(
    ({ meter }) => meter?.kind === 'electric',
  );
  // 可卸載的設備：有可控制（寫入）點位的設備，不含電表本身
  const controllable = data.equipment.filter(
    ({ id, meter }) =>
      !meter &&
      data.points.some(
        ({ equipmentId, writable }) => equipmentId === id && writable,
      ),
  );
  const nameOf = (id: string) =>
    data.equipment.find((item) => item.id === id)?.name ?? '（已不存在）';
  const known = {
    meterIds: [...meters.map(({ id }) => id), ...virtuals.map(({ id }) => id)],
    equipmentIds: data.equipment.map(({ id }) => id),
    switches: switches.map(({ equipmentId, pointId, points }) => ({
      equipmentId,
      name: nameOf(equipmentId),
      ambiguous: pointId === null && points.length > 1,
    })),
  };
  const problems = problemsOf(config, known);
  // 第一次設定時帶入的建議值也還沒儲存
  const dirty =
    server.revision === 0 ||
    server.needsReview ||
    JSON.stringify(config) !== JSON.stringify(saved);
  // 目前儲存的設定比選擇的階段數多時，列出將被移除的階段與設備
  const dropped =
    saved.stageCount > config.stageCount
      ? removedStages(saved, config.stageCount)
      : [];

  const change = (next: LoadShedding) => {
    setConfig(next);
    setNotice('');
    setFailure('');
  };

  async function save() {
    setSaving(true);
    setFailure('');
    let keep = false;
    try {
      await saveDemandSettings(toSettings(config, server.revision));
      setNotice('已儲存需量卸載設定。');
    } catch (error) {
      setFailure(saveFailure(error));
      // 他人已修改時改顯示最新內容；其他原因保留輸入，修正後可再儲存
      keep = !(error instanceof ConflictError);
    }
    await client.invalidateQueries({ queryKey: ['demand-shedding'] });
    if (!keep) setConfig(undefined);
    setSaving(false);
  }

  return (
    <section className="panel shedding" aria-label="需量卸載">
      <div className="shedding__head">
        <h2>需量卸載</h2>
        <label>
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(event) =>
              change({ ...config, enabled: event.target.checked })
            }
          />
          啟用需量卸載
        </label>
        <label>
          需量來源電表
          <select
            value={config.sourceId ?? ''}
            onChange={(event) =>
              change({ ...config, sourceId: event.target.value || undefined })
            }
          >
            <option value="">請選擇</option>
            {meters.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
            {virtuals.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}（虛擬電表）
              </option>
            ))}
          </select>
        </label>
        <div className="segmented" role="group" aria-label="階段數">
          {([2, 3] as StageCount[]).map((count) => (
            <button
              key={count}
              type="button"
              aria-pressed={config.stageCount === count}
              onClick={() => change(setStageCount(config, count))}
            >
              {count} 階段
            </button>
          ))}
        </div>
      </div>
      {server.needsReview && (
        <p className="shedding__warn" role="status">
          這份設定由舊版轉換而來，請確認內容並儲存後才能啟用。
        </p>
      )}
      <p className="shedding__hint">
        需量超過卸載門檻並持續延遲時間後，卸載第 1
        階段；卸完若已回到門檻以下就停止，否則再等一次延遲，卸載下一階段。低於復歸值並持續復歸延遲後，依相反順序逐階段復歸。每個階段卸載時產生警報，復歸後自動解除。啟用後會依實際需量對各階段設備下卸載與復歸命令；按下儲存本身只保存設定，不會立即控制設備。
      </p>

      <fieldset className="shedding__shared">
        <legend>契約容量與共用門檻（所有階段共用）</legend>
        {sharedFields.map(({ key, label, unit }) => (
          <label key={key}>
            {label}
            <input
              type="number"
              min={0}
              value={config[key] ?? ''}
              onChange={(event) =>
                change({ ...config, [key]: numberOf(event.target) })
              }
            />
            {unit}
          </label>
        ))}
      </fieldset>

      <table className="shedding__table">
        <thead>
          <tr>
            <th scope="col">階段</th>
            <th scope="col">預估卸載量（kW）</th>
            <th scope="col">警報等級</th>
            <th scope="col">警報文字</th>
            <th scope="col">設備群組</th>
          </tr>
        </thead>
        <tbody>
          {activeStages(config).map((stage, index) => (
            <tr key={index}>
              <th scope="row">第 {index + 1} 階段</th>
              <td>
                <input
                  type="number"
                  min={0}
                  aria-label={`第 ${index + 1} 階段預估卸載量`}
                  value={stage.estimatedKw ?? ''}
                  onChange={(event) =>
                    change(
                      updateStage(config, index, {
                        estimatedKw: numberOf(event.target),
                      }),
                    )
                  }
                />
              </td>
              <td>
                <select
                  aria-label={`第 ${index + 1} 階段警報等級`}
                  value={stage.alarmLevel}
                  onChange={(event) =>
                    change(
                      updateStage(config, index, {
                        alarmLevel: event.target.value as AlarmLevel,
                      }),
                    )
                  }
                >
                  {levels.map((level) => (
                    <option key={level} value={level}>
                      {level}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                <input
                  className="shedding__text"
                  aria-label={`第 ${index + 1} 階段警報文字`}
                  value={stage.alarmText}
                  onChange={(event) =>
                    change(
                      updateStage(config, index, {
                        alarmText: event.target.value,
                      }),
                    )
                  }
                />
              </td>
              <td>
                <ul className="shedding__devices">
                  {stage.equipmentIds.map((id) => (
                    <li key={id}>
                      {nameOf(id)}
                      <SwitchChoice
                        name={nameOf(id)}
                        device={switches.find(
                          (item) => item.equipmentId === id,
                        )}
                        value={stage.switchPoints[id] ?? ''}
                        onChange={(pointId) =>
                          change(chooseSwitch(config, index, id, pointId))
                        }
                      />
                      <button
                        type="button"
                        aria-label={`從第 ${index + 1} 階段移除${nameOf(id)}`}
                        onClick={() =>
                          change(unassignEquipment(config, index, id))
                        }
                      >
                        ×
                      </button>
                    </li>
                  ))}
                  <li>
                    <select
                      aria-label={`第 ${index + 1} 階段加入設備`}
                      value=""
                      onChange={(event) =>
                        event.target.value &&
                        change(
                          assignEquipment(config, index, event.target.value),
                        )
                      }
                    >
                      <option value="">＋ 加入設備</option>
                      {controllable
                        .filter(({ id }) => !stage.equipmentIds.includes(id))
                        .map(({ id, name }) => {
                          const at = config.stages.findIndex((item) =>
                            item.equipmentIds.includes(id),
                          );
                          return (
                            <option key={id} value={id}>
                              {name}
                              {at >= 0 ? ` 目前在第 ${at + 1} 階段` : ''}
                            </option>
                          );
                        })}
                    </select>
                  </li>
                </ul>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="shedding__hint">
        預估卸載量是該階段設備卸載後大約能降低的需量，用來判斷是否已達目標、是否可以復歸。
      </p>
      {dropped.length > 0 && (
        <p className="shedding__warn" role="status">
          儲存後將移除第 {dropped.map(({ number }) => number).join('、')}{' '}
          階段（含設備{' '}
          {dropped
            .flatMap(({ equipmentIds }) => equipmentIds.map(nameOf))
            .join('、')}
          ）；改回三階段時仍保留其設定。
        </p>
      )}
      {problems.length > 0 && (
        <ul className="shedding__problems" role="alert">
          {problems.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}
      <div className="energy__toolbar">
        <button
          type="button"
          className="primary"
          disabled={!dirty || saving || problems.length > 0}
          onClick={() => void save()}
        >
          儲存需量卸載
        </button>
        <button
          type="button"
          disabled={!edited}
          onClick={() => {
            setConfig(undefined);
            setNotice('');
            setFailure('');
          }}
        >
          還原
        </button>
        {failure && <p role="alert">{failure}</p>}
        <output aria-live="polite">
          {dirty ? '有未儲存的變更。' : notice}
        </output>
      </div>
    </section>
  );
}

/** 卸載時要操作哪個點位；只有一個或能判斷時不需選擇。 */
function SwitchChoice({
  name,
  device,
  value,
  onChange,
}: {
  name: string;
  device: LoadSwitch | undefined;
  value: string;
  onChange: (pointId: string) => void;
}) {
  if (!device) return null;
  const { points, pointId } = device;
  if (points.length === 0)
    return <small className="shedding__warn">沒有可用的啟停點</small>;
  if (points.length === 1 && !value) return null;
  const automatic = points.find((point) => point.pointId === pointId);
  return (
    <select
      aria-label={`${name}的啟停點`}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">
        {automatic ? `自動（${automatic.name}）` : '請選擇啟停點'}
      </option>
      {points.map((point) => (
        <option key={point.pointId} value={point.pointId}>
          {point.name}
        </option>
      ))}
    </select>
  );
}
