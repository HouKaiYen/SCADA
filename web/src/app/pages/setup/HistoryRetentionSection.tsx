import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type KeyboardEvent } from 'react';
import {
  loadHistoryRetention,
  saveHistoryRetention,
  type HistoryRetention,
} from '@/features/site';
import './site-basics.css';

const retentionKey = ['history-retention'] as const;
const fields = [
  ['pointYears', '一般點位'],
  ['energyYears', '能源管理資料'],
] as const;
type Years = Record<(typeof fields)[number][0], string>;

/** 歷史讀值保存幾年；一般點位與能源管理資料分開設定。 */
export function HistoryRetentionSection() {
  const client = useQueryClient();
  const [savedNow, setSavedNow] = useState(false);
  const retention = useQuery({
    queryKey: retentionKey,
    queryFn: loadHistoryRetention,
  });
  return (
    <section className="panel site-basics">
      <h2>歷史讀值保存多久</h2>
      {retention.data ? (
        <RetentionRow
          key={retention.data.revision}
          saved={retention.data}
          status={savedNow ? '期限已儲存' : ''}
          onEdit={() => setSavedNow(false)}
          onSaved={(value) => {
            client.setQueryData(retentionKey, value);
            setSavedNow(true);
          }}
        />
      ) : retention.isError ? (
        <p className="field-error" role="alert">
          無法讀取保存期限。
        </p>
      ) : (
        <p className="hint">讀取中…</p>
      )}
    </section>
  );
}

const isYears = (text: string) =>
  /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= 20;

/** 期限的刪除界線，例如 2025-12-26 */
function cutoff(years: number) {
  const day = new Date();
  day.setFullYear(day.getFullYear() - years);
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');
}

function RetentionRow({
  saved,
  status,
  onEdit,
  onSaved,
}: {
  saved: HistoryRetention;
  status: string;
  onEdit: () => void;
  onSaved: (value: HistoryRetention) => void;
}) {
  const client = useQueryClient();
  const [years, setYears] = useState<Years>({
    pointYears: String(saved.pointYears),
    energyYears: String(saved.energyYears),
  });
  const [confirming, setConfirming] = useState(false);
  const save = useMutation({
    mutationFn: saveHistoryRetention,
    onSuccess: onSaved,
    // 例如他人剛改過（409）：重新讀取伺服器上的設定
    onError: () => client.invalidateQueries({ queryKey: retentionKey }),
  });
  const valid = fields.every(([field]) => isYears(years[field]));
  const shortened = fields.filter(
    ([field]) => Number(years[field]) < saved[field],
  );

  function submit(confirmRemoval: boolean) {
    if (!valid || save.isPending) return;
    if (shortened.length > 0 && !confirmRemoval) return setConfirming(true);
    setConfirming(false);
    save.mutate({
      revision: saved.revision,
      pointYears: Number(years.pointYears),
      energyYears: Number(years.energyYears),
      confirmRemoval,
    });
  }

  return (
    <>
      <div className="site-basics__row" role="group" aria-label="保存期限">
        {fields.map(([field, label]) => (
          <span key={field} className="site-basics__years">
            <label>
              {label}
              <input
                type="number"
                min={1}
                max={20}
                value={years[field]}
                onChange={(event) => {
                  setYears({ ...years, [field]: event.target.value });
                  setConfirming(false);
                  onEdit();
                  save.reset();
                }}
                onKeyDown={(event: KeyboardEvent) => {
                  if (event.key === 'Enter') submit(false);
                }}
              />
            </label>
            年
          </span>
        ))}
        <button
          type="button"
          disabled={!valid || save.isPending}
          onClick={() => submit(false)}
        >
          儲存期限
        </button>
        <output aria-live="polite">{save.error?.message ?? status}</output>
      </div>
      {!valid && <p className="field-error">請輸入 1 到 20 年的整數</p>}
      <p className="hint">
        超過期限的歷史讀值每天自動刪除，之後查不到那段時間的趨勢與用電用水量。設備累計運轉時數，以及警報、控制與操作紀錄不受影響。
      </p>
      {confirming && (
        <div className="site-basics__confirm" role="alert">
          <strong>
            {shortened
              .map(
                ([field, label]) =>
                  `${label} ${cutoff(Number(years[field]))} 以前的讀值會永久刪除`,
              )
              .join('；')}
            ，無法復原。
          </strong>
          <button type="button" onClick={() => setConfirming(false)}>
            取消
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => submit(true)}
          >
            永久刪除並儲存
          </button>
        </div>
      )}
    </>
  );
}
