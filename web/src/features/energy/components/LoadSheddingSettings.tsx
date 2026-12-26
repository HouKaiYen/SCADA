import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { loadEquipmentData } from '@/features/equipment';
import { ConflictError, saveFailure } from '@/shared/api';
import { LoadError, LoadingBlock, SegmentedTabs } from '@/shared/ui';
import {
  demandSettingsQuery,
  loadSwitchesQuery,
  saveDemandSettings,
  type DemandSettings,
} from '../api/demand-shedding';
import {
  problemsOf,
  removedStages,
  setStageCount,
  toDraft,
  toSettings,
  type LoadShedding,
  type StageCount,
} from '../model/load-shedding';
import type { VirtualMeter } from '../model/virtual-meter';
import { useDirtyReport } from '../hooks/use-dirty-report';
import { SheddingSharedFields } from './SheddingSharedFields';
import { SheddingStageTable } from './SheddingStageTable';

const stageCounts: readonly { value: StageCount; label: string }[] = [
  { value: 2, label: '2 階段' },
  { value: 3, label: '3 階段' },
];

/** 需量卸載分頁的設定：開啟、階段數、共用門檻，以及各階段的設備群組與警報。 */
export function LoadSheddingSettings({
  virtuals,
  onDirtyChange,
}: {
  virtuals: readonly VirtualMeter[];
  onDirtyChange?: (dirty: boolean) => void;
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
  return (
    <Editor
      server={settings.data}
      virtuals={virtuals}
      onDirtyChange={onDirtyChange}
    />
  );
}

function Editor({
  server,
  virtuals,
  onDirtyChange,
}: {
  server: DemandSettings;
  virtuals: readonly VirtualMeter[];
  onDirtyChange?: (dirty: boolean) => void;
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
  useDirtyReport(dirty, onDirtyChange);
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
        <SegmentedTabs
          label="階段數"
          options={stageCounts}
          value={config.stageCount}
          onChange={(count) => change(setStageCount(config, count))}
        />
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

      <SheddingSharedFields config={config} onChange={change} />

      <SheddingStageTable
        config={config}
        switches={switches}
        controllable={controllable}
        nameOf={nameOf}
        onChange={change}
      />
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
