import {
  formatExpiry,
  formatPoints,
  formatRemaining,
  usageOf,
  type LicenseStatus,
} from '../model/license';
import {
  licenseNotices,
  licenseStateText,
  usageLevelText,
} from '../model/license-status';

/** 授權狀態、期限與點位額度。 */
export function LicenseStatusSection({ status }: { status: LicenseStatus }) {
  const { usedPoints, pointLimit } = status;
  const usage = usageOf(usedPoints, pointLimit);
  const problems = licenseNotices(status, new Date());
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
          {licenseStateText(status)}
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
              {usageLevelText[usage.level]}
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
