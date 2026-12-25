import {
  daysToExpiry,
  formatExpiry,
  formatPoints,
  formatRemaining,
  usageOf,
  type LicenseStatus,
} from '../model/license';

const levelText = {
  none: '未授權',
  ok: '正常',
  near: '接近上限',
  over: '超過額度',
} as const;

/** 需要處理的狀況與做法；沒有時為空。 */
function notices(status: LicenseStatus, today: Date): string[] {
  const { pointLimit, usedPoints, expiresOn } = status;
  const found: string[] = [];
  if (status.trialSeconds === 0)
    found.push(
      '試用已結束，監控與控制已停止；請重新啟動軟體，或插上授權隨身碟。工程設定仍可編輯。',
    );
  if (pointLimit === null) {
    if (status.foreignLicense)
      found.push('讀到的授權檔不屬於目前插著的隨身碟。');
    return found;
  }
  if (!status.drivePresent)
    found.push(
      `授權隨身碟已移除，還可正常使用 ${formatRemaining(status.graceSeconds)}，請插回隨身碟。`,
    );
  const days = daysToExpiry(expiresOn, today);
  if (status.expired)
    found.push('授權已到期，不能再啟用新的點位；已啟用的點位繼續運作。');
  else if (days !== undefined)
    found.push(
      days === 0
        ? '授權今天到期。'
        : `授權將在 ${days} 天後到期，請聯絡供應商。`,
    );
  if (usedPoints > pointLimit)
    found.push(
      `已啟用的點數超過授權，請減少 ${formatPoints(usedPoints - pointLimit)} 點或增加額度。`,
    );
  return found;
}

function stateText({
  trial,
  trialSeconds,
  pointLimit,
  expired,
}: LicenseStatus) {
  if (trial && trialSeconds === 0) return '試用已結束';
  if (trial && trialSeconds !== null) return '試用中';
  if (pointLimit === null) return '未授權';
  return expired ? '已到期' : '已授權';
}

/** 授權狀態、期限與點位額度。 */
export function LicenseStatusSection({ status }: { status: LicenseStatus }) {
  const { usedPoints, pointLimit } = status;
  const usage = usageOf(usedPoints, pointLimit);
  const problems = notices(status, new Date());
  return (
    <section className="panel" aria-labelledby="license-status">
      <header className="license__head">
        <h2 id="license-status">授權狀態</h2>
        <span
          className="status"
          data-state={
            pointLimit === null ? '離線' : problems.length ? '異常' : '正常'
          }
        >
          {stateText(status)}
        </span>
      </header>
      {problems.map((text) => (
        <p key={text} className="license__error" role="alert">
          {text}
        </p>
      ))}
      <dl className="license__facts">
        <div>
          <dt>點位額度</dt>
          <dd>
            <strong>
              {formatPoints(usedPoints)} ／{' '}
              {pointLimit === null ? '—' : formatPoints(pointLimit)}
            </strong>
            <span className="license__level" data-level={usage.level}>
              {levelText[usage.level]}
            </span>
          </dd>
        </div>
        {status.trial && status.trialSeconds !== 0 && (
          <div>
            <dt>試用剩餘時間</dt>
            <dd>
              {status.trialSeconds === null
                ? '開發版本不限制試用時間'
                : formatRemaining(status.trialSeconds)}
            </dd>
          </div>
        )}
        {pointLimit !== null && (
          <div>
            <dt>期限</dt>
            <dd>{formatExpiry(status.expiresOn)}</dd>
          </div>
        )}
      </dl>
      {pointLimit !== null && (
        <div
          className="license__bar"
          role="img"
          aria-label={`已使用 ${usedPoints}，上限 ${pointLimit}`}
        >
          <span
            data-level={usage.level}
            style={{ width: `${Math.min(usage.percent, 100)}%` }}
          />
        </div>
      )}
      <p className="hint">
        每個啟用的通訊位址計 1 點，多處共用只計一次；計算點與虛擬點不計。
      </p>
    </section>
  );
}
