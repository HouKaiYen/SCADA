import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  loadPublicView,
  savePublicView,
  type PublicNetwork,
  type PublicView,
} from '@/features/site';
import './public-view.css';

const publicViewKey = ['site', 'public-view'] as const;

/** IPv4 網段，例如 192.168.1.0/24；單一電腦可省略斜線。 */
export function isNetwork(text: string) {
  const match = /^(\d+)\.(\d+)\.(\d+)\.(\d+)(?:\/(\d+))?$/.exec(text);
  return (
    !!match &&
    match.slice(1, 5).every((part) => Number(part) <= 255) &&
    Number(match[5] ?? 32) <= 32 &&
    Number(match[5] ?? 32) >= 8
  );
}

export function PublicViewSection({
  subsystems,
}: {
  /** 已啟用的子系統，依顯示順序 */
  subsystems: readonly { readonly id: string; readonly name: string }[];
}) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: publicViewKey,
    queryFn: loadPublicView,
  });
  const save = useMutation({
    mutationFn: savePublicView,
    onSuccess: (saved) => client.setQueryData(publicViewKey, saved),
    // 例如他人剛改過（409）：重新讀取伺服器上的設定
    onError: () => client.invalidateQueries({ queryKey: publicViewKey }),
  });
  if (!query.data)
    return (
      <section className="wide panel public-view">
        <h2>免登入查看</h2>
        {query.isError ? (
          <p className="field-error" role="alert">
            無法讀取免登入查看設定。
          </p>
        ) : (
          <p className="hint">讀取中…</p>
        )}
      </section>
    );

  const value = query.data;
  const shown = subsystems.filter(({ id }) => value.subsystems.includes(id));

  /** 立即儲存；停用的子系統已由伺服器取消開放，不再送出。 */
  function update(next: Partial<PublicView>) {
    const merged = { ...value, ...next };
    save.mutate({
      ...merged,
      subsystems: merged.subsystems.filter((id) =>
        subsystems.some((item) => item.id === id),
      ),
    });
  }
  const busy = save.isPending;

  return (
    <section className="wide panel public-view">
      <h2>免登入查看</h2>
      {save.isError && (
        <p className="field-error" role="alert">
          儲存失敗，已重新讀取伺服器上的設定。
        </p>
      )}
      <p className="hint">
        勾選的子系統，在現場內部網路打開監控畫面不用登入。從外部連線預設要登入。
      </p>
      <div className="public-view__row" role="group" aria-label="開放的子系統">
        <strong>開放的子系統</strong>
        {subsystems.length === 0 && (
          <span className="hint">請先在上方啟用子系統</span>
        )}
        {subsystems.map(({ id, name }) => (
          <label key={id}>
            <input
              type="checkbox"
              disabled={busy}
              checked={value.subsystems.includes(id)}
              onChange={(event) =>
                update({
                  subsystems: event.target.checked
                    ? [...value.subsystems, id]
                    : value.subsystems.filter((item) => item !== id),
                })
              }
            />
            {name}
          </label>
        ))}
      </div>
      {shown.length > 0 && (
        <>
          <NetworkRow
            title="內部網段"
            add="新增內部網段"
            button="＋網段"
            placeholder="192.168.1.0/24"
            excluded={false}
            networks={value.networks}
            disabled={busy}
            onChange={(networks) => update({ networks })}
          />
          <NetworkRow
            title="排除位址（例如路由器）"
            add="新增排除位址"
            button="＋排除"
            placeholder="192.168.1.1"
            excluded
            networks={value.networks}
            disabled={busy}
            onChange={(networks) => update({ networks })}
          />
          <div className="public-view__row">
            <strong>外部入口</strong>
            <label>
              <input
                type="checkbox"
                disabled={busy}
                checked={value.externalEntry}
                onChange={(event) =>
                  update({ externalEntry: event.target.checked })
                }
              />
              外部入口也可免登入查看
            </label>
            {value.externalEntry && (
              <span className="field-error">
                從外部連進來的人都能看到
                {shown.map(({ name }) => name).join('、')}
                的現場狀態，不需要帳號。
              </span>
            )}
          </div>
          {!value.networks.some((item) => !item.excluded) && (
            <p className="field-error">
              {value.externalEntry
                ? '沒有內部網段，現場內部網路的人仍要登入。'
                : '沒有內部網段，目前所有人都要登入。'}
            </p>
          )}
          <dl className="public-view__scope">
            <dt>不登入可以看</dt>
            <dd>
              {shown.map(({ name }) => name).join('、')}
              的圖控與即時狀態、即時警報、警報歷史、排程與控制紀錄
            </dd>
            <dt>仍要登入</dt>
            <dd>控制設備、確認警報、攝影機畫面、其他子系統、工程區</dd>
          </dl>
        </>
      )}
    </section>
  );
}

function NetworkRow({
  title,
  add,
  button,
  placeholder,
  excluded,
  networks,
  disabled,
  onChange,
}: {
  title: string;
  add: string;
  button: string;
  placeholder: string;
  excluded: boolean;
  /** 兩種清單合併的全部網段 */
  networks: PublicNetwork[];
  disabled: boolean;
  onChange: (networks: PublicNetwork[]) => void;
}) {
  const [draft, setDraft] = useState('');
  const text = draft.trim();
  const problem = !text
    ? ''
    : !isNetwork(text)
      ? '格式例如 192.168.1.0/24 或 192.168.1.20'
      : networks.some((item) => item.network === text)
        ? '已在清單中'
        : '';

  function submit() {
    if (!text || problem || disabled) return;
    onChange([...networks, { network: text, excluded, description: '' }]);
    setDraft('');
  }

  return (
    <div className="public-view__row">
      <strong>{title}</strong>
      {networks
        .filter((item) => item.excluded === excluded)
        .map((item) => (
          <span
            className="public-view__network"
            key={item.network}
            title={item.description}
          >
            {item.network}
            <button
              type="button"
              aria-label={`移除 ${item.network}`}
              disabled={disabled}
              onClick={() =>
                onChange(networks.filter((other) => other !== item))
              }
            >
              ×
            </button>
          </span>
        ))}
      <input
        aria-label={add}
        placeholder={placeholder}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          submit();
        }}
      />
      <button
        type="button"
        disabled={!text || !!problem || disabled}
        onClick={submit}
      >
        {button}
      </button>
      {problem && <span className="field-error">{problem}</span>}
    </div>
  );
}
