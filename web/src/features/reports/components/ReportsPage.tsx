import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { canViewSubsystem, sessionQuery } from '@/features/auth';
import { siteInfo } from '@/features/equipment';
import { ExportButton } from '@/features/record-export';
import { siteQuery } from '@/features/site';
import { PeriodNav } from '@/shared/date-fields';
import { dateKey, periodText, type Period } from '@/shared/lib';
import { KeepContent, LoadError, LoadingBlock } from '@/shared/ui';
import { reportQuery } from '../api/report-source';
import {
  reportNames,
  sectionNames,
  type ReportData,
  type SectionId,
} from '../model/report';
import { reportSheets } from '../model/report-sheets';
import { ReportPreview } from './ReportPreview';
import './reports.css';

const allSections = Object.keys(sectionNames) as SectionId[];

const timeText = (time: string) =>
  new Date(time).toLocaleString('zh-TW', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

const scopeText = (ids: ReportData['subsystems']) =>
  ids === null
    ? '全部子系統'
    : siteInfo()
        .enabledSubsystems.filter(({ id }) => ids.includes(id))
        .map(({ name }) => name)
        .join('、') || '沒有可查看的子系統';

/** 管理報表：左邊選類型、日期與內容，右邊預覽。 */
export function ReportsPage() {
  const [when, setWhen] = useState<{ period: Period; date: string }>(() => ({
    period: 'month',
    date: dateKey(new Date()),
  }));
  const [picked, setPicked] = useState<readonly SectionId[]>(allSections);
  const { data: session } = useQuery(sessionQuery);
  const { data: site } = useQuery(siteQuery);
  const client = useQueryClient();
  const report = useQuery(reportQuery(client, when.period, when.date));
  const available = allSections.filter(
    (id) => id !== 'usage' || canViewSubsystem(session, 'energy'),
  );
  const sections = available.filter((id) => picked.includes(id));
  const { data } = report;
  const facts: (readonly [string, string])[] = data
    ? [
        ['期間', periodText(data.period, data.from)],
        ['範圍', scopeText(data.subsystems)],
        ['產生時間', timeText(data.generatedAt)],
        ['產生人', session?.username ?? ''],
        ...(data.asOf === null
          ? []
          : ([['資料截至', timeText(data.asOf)]] as const)),
      ]
    : [];
  const siteName = site?.name || '（尚未設定案場名稱）';

  return (
    <section className="panel mgmt-page" data-wide>
      <div className="mgmt-page__side">
        <h2>報表</h2>
        <PeriodNav names={reportNames} {...when} onChange={setWhen} />
        <fieldset>
          <legend>納入內容</legend>
          {available.map((id) => (
            <label key={id}>
              <input
                type="checkbox"
                checked={picked.includes(id)}
                onChange={(event) =>
                  setPicked(
                    event.target.checked
                      ? [...picked, id]
                      : picked.filter((item) => item !== id),
                  )
                }
              />
              {sectionNames[id]}
            </label>
          ))}
        </fieldset>
        <div className="mgmt-page__actions">
          <button type="button" disabled={!data} onClick={() => window.print()}>
            列印
          </button>
          <ExportButton
            content="management-report"
            empty={!data || sections.length === 0}
            load={() =>
              Promise.resolve(
                reportSheets(data!, sections, [
                  ['案場', siteName],
                  ['報表', reportNames[data!.period]],
                  ...facts,
                ]),
              )
            }
          />
        </div>
      </div>
      <div className="mgmt-page__main">
        {report.isError && !data ? (
          <LoadError
            what="報表"
            error={report.error}
            onRetry={() => void report.refetch()}
          />
        ) : (
          <KeepContent
            loading={!data}
            placeholder={<LoadingBlock what="報表" minHeight={300} />}
          >
            {data && (
              <ReportPreview
                data={data}
                title={`${siteName}\u3000${reportNames[data.period]}`}
                facts={facts}
                sections={sections}
              />
            )}
          </KeepContent>
        )}
      </div>
    </section>
  );
}
