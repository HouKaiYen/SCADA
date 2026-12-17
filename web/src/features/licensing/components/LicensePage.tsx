import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { loadEquipmentData } from '@/features/equipment';
import { LoadError, LoadingBlock } from '@/shared/ui';
import {
  grantQuery,
  hostIdQuery,
  useImportLicense,
} from '../api/license-queries';
import {
  readLicenseFile,
  requestFile,
  usageOf,
  usedPoints,
} from '../model/license';
import { downloadText } from './download-text';
import './licensing.css';

const levelText = {
  none: '未授權',
  ok: '正常',
  near: '接近上限',
  over: '超過額度',
} as const;

/** 軟體授權：查看授權狀態與點位額度、匯出申請檔、匯入授權檔；資料來自伺服器。 */
export function LicensePage() {
  const hostQuery = useQuery(hostIdQuery);
  const grantResult = useQuery(grantQuery);
  const importer = useImportLicense();
  // 已使用數待設備與點位改接後端（任務 3.3）後改由伺服器提供
  const [used] = useState(() => usedPoints(loadEquipmentData()));
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [copied, setCopied] = useState(false);

  if (hostQuery.isPending || grantResult.isPending)
    return <LoadingBlock what="授權狀態" minHeight={160} />;
  if (hostQuery.isError || grantResult.isError)
    return (
      <LoadError
        what="授權狀態"
        error={hostQuery.error ?? grantResult.error}
        onRetry={() => {
          void hostQuery.refetch();
          void grantResult.refetch();
        }}
      />
    );

  const hostId = hostQuery.data;
  const grant = grantResult.data ?? undefined;
  const usage = usageOf(used, grant);

  async function importFile(file: File) {
    const result = readLicenseFile(await file.text());
    if (!result.ok) {
      setMessage({ ok: false, text: result.reason });
      return;
    }
    const before = grant?.pointLimit;
    if (
      before !== undefined &&
      !window.confirm(
        `目前點位額度為 ${before}，匯入後會以新的授權檔取代，要繼續嗎？`,
      )
    )
      return;
    try {
      const next = await importer.mutateAsync(result.document);
      setMessage({
        ok: true,
        text:
          before === undefined
            ? `已啟用授權，點位額度 ${next.pointLimit}。`
            : `已更新授權，點位額度由 ${before} 改為 ${next.pointLimit}。`,
      });
    } catch (error) {
      setMessage({
        ok: false,
        text: error instanceof Error ? error.message : '匯入失敗',
      });
    }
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
    </div>
  );
}
