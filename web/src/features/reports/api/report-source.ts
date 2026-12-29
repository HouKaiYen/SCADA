import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { loadPeriodCharge } from '@/features/energy';
import { api, send } from '@/shared/api';
import type { Period } from '@/shared/lib';
import { monthsOf, type ReportData, type UsageReport } from '../model/report';

type ReportBody = Omit<ReportData, 'usage'> & {
  readonly usage: readonly Omit<UsageReport, 'charge'>[] | null;
};

/** 報表內容；月報與年報的電費、水費以能源管理的費率公式試算後併入。 */
async function loadReport(
  client: QueryClient,
  period: Period,
  date: string,
): Promise<ReportData> {
  const body = (await send(
    api.GET('/api/reports/{period}/{date}', {
      params: { path: { period, date } },
    }),
  )) as unknown as ReportBody;
  const usage =
    body.usage &&
    (await Promise.all(
      body.usage.map(async (item) => ({
        ...item,
        charge:
          period === 'day' || item.total === null
            ? null
            : await loadPeriodCharge(client, item.kind, monthsOf(body)),
      })),
    ));
  return { ...body, usage };
}

export const reportQuery = (
  client: QueryClient,
  period: Period,
  date: string,
) =>
  queryOptions({
    queryKey: ['management-report', period, date],
    queryFn: () => loadReport(client, period, date),
    // 看報表時數字不自行變動；重新進入頁面或換期間才重讀
    refetchOnWindowFocus: false,
  });
