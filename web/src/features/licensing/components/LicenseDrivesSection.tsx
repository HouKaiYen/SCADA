import { useState } from 'react';
import { requestFileUrl } from '../api/license-source';
import type { LicenseStatus } from '../model/license';

/** 插著的隨身碟；可複製識別碼、下載申請檔。 */
export function LicenseDrivesSection({ status }: { status: LicenseStatus }) {
  const [copied, setCopied] = useState<string>();
  return (
    <section className="panel" aria-labelledby="license-drives">
      <h2 id="license-drives">隨身碟</h2>
      <p>
        授權綁定一支 USB
        隨身碟，換電腦時把它插到新電腦即可。增加點數或延長期限時，下載申請檔交給供應商；申請檔只含隨身碟識別碼，不含案場資料。
      </p>
      {status.drives.length === 0 && <p>目前沒有插著的隨身碟。</p>}
      <ul className="license__drives">
        {status.drives.map(({ id, name }, index) => (
          <li key={id ?? `${name}-${index}`}>
            <strong>{name}</strong>
            {id === null ? (
              <span className="license__level" data-level="none">
                沒有自身序號，不能用來授權，請換一支
              </span>
            ) : (
              <>
                {id === status.driveId && (
                  <span className="license__level">授權使用中</span>
                )}
                <code>{id}</code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(id);
                    setCopied(id);
                  }}
                >
                  {copied === id ? '已複製' : '複製'}
                </button>
                <a href={requestFileUrl(id)} download>
                  下載申請檔
                </a>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
