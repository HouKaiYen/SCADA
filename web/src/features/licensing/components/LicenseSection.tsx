import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { allMessages } from '@/shared/api';
import { confirmAction, LoadError, LoadingBlock } from '@/shared/ui';
import { licenseStatusQuery, useImportLicense } from '../api/license-queries';
import { describeTerms, readLicenseFile } from '../model/license';
import { LicenseDrivesSection } from './LicenseDrivesSection';
import { LicenseStatusSection } from './LicenseStatusSection';
import './licensing.css';

/** 授權與試用：查看授權狀態與點位額度、再次啟用試用、下載申請檔、匯入授權檔。 */
export function LicenseSection() {
  return (
    <section className="panel license" aria-labelledby="license-title">
      <h2 id="license-title">授權與試用</h2>
      <LicenseContent />
    </section>
  );
}

function LicenseContent() {
  const query = useQuery(licenseStatusQuery);
  const importer = useImportLicense();
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();

  if (query.isPending) return <LoadingBlock what="授權狀態" minHeight={160} />;
  if (query.isError)
    return (
      <LoadError
        what="授權狀態"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  const status = query.data;

  async function importFile(file: File) {
    const result = readLicenseFile(await file.text());
    if (!result.ok) {
      setMessage({ ok: false, text: result.reason });
      return;
    }
    const before = status.pointLimit === null ? null : describeTerms(status);
    if (
      before !== null &&
      !(await confirmAction({
        action: '取代',
        message: `目前授權：${before}\n新的授權：${describeTerms(result.terms)}\n\n要以新的授權取代嗎？`,
      }))
    )
      return;
    try {
      const next = describeTerms(await importer.mutateAsync(result.document));
      setMessage({
        ok: true,
        text:
          before === null
            ? `已啟用授權：${next}。`
            : `已更新授權，由 ${before} 改為 ${next}。`,
      });
    } catch (error) {
      setMessage({
        ok: false,
        text: allMessages(error)
          .map((item) => item.message)
          .join(''),
      });
    }
  }

  return (
    <>
      <LicenseStatusSection status={status} />
      <LicenseDrivesSection status={status} />
      <section aria-labelledby="license-import">
        <h3 id="license-import">匯入授權檔</h3>
        <p>
          隨身碟內已有授權檔時會自動啟用，不需匯入。收到供應商重新簽發的授權檔（.json）時，插著同一支隨身碟並在這裡選擇檔案。
        </p>
        <label className="license__file">
          <input
            type="file"
            aria-label="選擇授權檔"
            accept=".json,application/json"
            disabled={importer.isPending}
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
      </section>
    </>
  );
}
