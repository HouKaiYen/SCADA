import { useState } from 'react';
import './public-view.css';

/** 【畫面範例】免登入查看設定暫存於瀏覽器；正式版隨案場設定存伺服器並由伺服器判斷。 */
const key = 'scada-sample-public-view';

type PublicView = {
  readonly subsystems: readonly string[];
  readonly networks: readonly string[];
};

const empty: PublicView = { subsystems: [], networks: ['192.168.1.0/24'] };

export function loadPublicView(): PublicView {
  try {
    return { ...empty, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
  } catch {
    return empty;
  }
}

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
  const [value, setValue] = useState(loadPublicView);
  const [network, setNetwork] = useState('');
  const shown = subsystems.filter(({ id }) => value.subsystems.includes(id));
  const text = network.trim();
  const problem = !text
    ? ''
    : !isNetwork(text)
      ? '格式例如 192.168.1.0/24 或 192.168.1.20'
      : value.networks.includes(text)
        ? '已在清單中'
        : '';

  function update(next: Partial<PublicView>) {
    const merged = { ...value, ...next };
    setValue(merged);
    localStorage.setItem(key, JSON.stringify(merged));
  }

  function addNetwork() {
    if (!text || problem) return;
    update({ networks: [...value.networks, text] });
    setNetwork('');
  }

  return (
    <section className="wide panel public-view">
      <h2>
        免登入查看 <small className="hint">畫面範例，尚未實際生效</small>
      </h2>
      <p className="hint">
        勾選的子系統，在現場內部網路打開監控畫面不用登入。從外部連線一律要登入。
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
          <div className="public-view__row">
            <strong>內部網段</strong>
            {value.networks.map((item) => (
              <span className="public-view__network" key={item}>
                {item}
                <button
                  type="button"
                  aria-label={`移除 ${item}`}
                  onClick={() =>
                    update({
                      networks: value.networks.filter(
                        (other) => other !== item,
                      ),
                    })
                  }
                >
                  ×
                </button>
              </span>
            ))}
            <input
              aria-label="新增內部網段"
              placeholder="192.168.1.0/24"
              value={network}
              onChange={(event) => setNetwork(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                addNetwork();
              }}
            />
            <button
              type="button"
              disabled={!text || !!problem}
              onClick={addNetwork}
            >
              ＋網段
            </button>
            {problem && <span className="field-error">{problem}</span>}
          </div>
          {value.networks.length === 0 && (
            <p className="field-error">沒有內部網段，目前所有人都要登入。</p>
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
