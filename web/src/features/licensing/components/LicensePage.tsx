import { useState } from 'react';
import { loadEquipmentData } from '@/features/equipment';
import {
  demoLicenseFile,
  readLicenseFile,
  requestFile,
  usageOf,
  usedPoints,
  type LicenseGrant,
} from '../model/license';
import {
  downloadText,
  loadGrant,
  loadHostId,
  saveGrant,
} from '../api/license-store';
import './licensing.css';

const levelText = {
  none: '未授權',
  ok: '正常',
  near: '接近上限',
  over: '超過額度',
} as const;

/** 軟體授權：查看授權狀態與點位額度、匯出申請檔、匯入授權檔。 */
export function LicensePage() {
  const [hostId] = useState(loadHostId);
  const [grant, setGrant] = useState<LicenseGrant | undefined>(loadGrant);
  const [used] = useState(() => usedPoints(loadEquipmentData()));
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [copied, setCopied] = useState(false);
  const [demoLimit, setDemoLimit] = useState(500);
  const usage = usageOf(used, grant);

  async function importFile(file: File) {
    const result = readLicenseFile(await file.text(), hostId);
    if (!result.ok) {
      setMessage({ ok: false, text: result.reason });
      return;
    }
    const before = grant?.pointLimit;
    if (
      before !== undefined &&
      !window.confirm(
        `目前點位額度為 ${before}，匯入後改為 ${result.grant.pointLimit}，要繼續嗎？`,
      )
    )
      return;
    saveGrant(result.grant);
    setGrant(result.grant);
    setMessage({
      ok: true,
      text:
        before === undefined
          ? `已啟用授權，點位額度 ${result.grant.pointLimit}。`
          : `已更新授權，點位額度由 ${before} 改為 ${result.grant.pointLimit}。`,
    });
  }

  return (
    <div className="license">
      <section className="panel" aria-labelledby="license-status">
        <header className="license__head">
          <h2 id="license-status">授權狀態</h2>
          <span
            className="status"
            data-state={
              grant ? (usage.level === 'over' ? '異常' : '正常') : '離線'
            }
          >
            {grant ? '已授權' : '未授權'}
          </span>
        </header>
        <dl className="license__facts">
          <div>
            <dt>主機識別碼</dt>
            <dd>
              <code>{hostId}</code>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(hostId);
                  setCopied(true);
                }}
              >
                {copied ? '已複製' : '複製'}
              </button>
            </dd>
          </div>
          <div>
            <dt>點位額度</dt>
            <dd>
              <strong>
                {used.toLocaleString('en-US')} ／{' '}
                {grant ? grant.pointLimit.toLocaleString('en-US') : '—'}
              </strong>
              <span className="license__level" data-level={usage.level}>
                {levelText[usage.level]}
              </span>
            </dd>
          </div>
        </dl>
        {grant && (
          <div
            className="license__bar"
            role="img"
            aria-label={`已使用 ${used}，上限 ${grant.pointLimit}`}
          >
            <span
              data-level={usage.level}
              style={{ width: `${Math.min(usage.percent, 100)}%` }}
            />
          </div>
        )}
        <p className="hint">
          目前以「有點位使用的通訊位址」每個計 1
          點顯示，計算方式待販售方案確定。超過額度或未授權時不能再啟用新的通訊位址，已啟用的點位繼續採集。
        </p>
      </section>

      <section className="panel" aria-labelledby="license-request">
        <h2 id="license-request">1. 申請授權</h2>
        <p>
          下載申請檔，交給供應商簽發這台主機的授權檔。申請檔只包含主機識別碼，不含案場資料。
        </p>
        <button
          type="button"
          className="primary"
          onClick={() =>
            downloadText('scada-license-request.json', requestFile(hostId))
          }
        >
          下載申請檔
        </button>
      </section>

      <section className="panel" aria-labelledby="license-import">
        <h2 id="license-import">2. 匯入授權檔</h2>
        <p>
          選擇供應商提供的授權檔（.json）。增加額度時，匯入新的授權檔即可取代原授權。
        </p>
        <label className="license__file">
          <input
            type="file"
            accept=".json,application/json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void importFile(file);
            }}
          />
        </label>
        {message && (
          <p
            className={message.ok ? 'license__ok' : 'license__error'}
            role={message.ok ? 'status' : 'alert'}
          >
            {message.text}
          </p>
        )}
        <p className="hint">
          更換主機時，原授權檔在新主機會被拒絕，請以新主機的申請檔重新發證。簽章由伺服器驗證。
        </p>
      </section>

      <details className="panel license__demo">
        <summary>預覽工具（正式版不提供）</summary>
        <p className="hint">
          產生給這台主機的示範授權檔，用來試匯入流程；簽章是假的，正式版只接受供應商簽發的授權檔。
        </p>
        <div className="license__demo-row">
          <label>
            點位額度
            <input
              type="number"
              min={1}
              step={1}
              value={demoLimit}
              onChange={(event) => setDemoLimit(event.target.valueAsNumber)}
            />
          </label>
          <button
            type="button"
            disabled={!(demoLimit > 0)}
            onClick={() =>
              downloadText(
                'scada-license-demo.json',
                demoLicenseFile(hostId, Math.floor(demoLimit)),
              )
            }
          >
            下載示範授權檔
          </button>
          <button
            type="button"
            disabled={!grant}
            onClick={() => {
              saveGrant(undefined);
              setGrant(undefined);
              setMessage(undefined);
            }}
          >
            清除授權
          </button>
        </div>
      </details>
    </div>
  );
}
