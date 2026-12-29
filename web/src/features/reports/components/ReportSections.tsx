import type { ReactNode } from 'react';
import {
  detailRows,
  hoursOf,
  kindNames,
  kindUnits,
  metered,
  numberText,
  shareOf,
  subMeters,
  type MeterReport,
  type ReportData,
  type SectionId,
  type UsageReport,
} from '../model/report';

const peakTime = (at: string) =>
  new Date(at).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

function ReportTable({
  columns,
  className,
  children,
}: {
  columns: readonly string[];
  className?: string;
  children: ReactNode;
}) {
  return (
    <table className={className}>
      <thead>
        <tr>
          {columns.map((name) => (
            <th scope="col" key={name}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

const amountText = (kind: UsageReport['kind'], usage: number | null) =>
  numberText(usage) + (usage === null ? '' : ` ${kindUnits[kind]}`);

function MeterRow({
  report,
  meter,
  name = meter.name,
}: {
  report: UsageReport;
  meter: MeterReport;
  name?: string;
}) {
  const share = meter === report.total ? null : shareOf(report, meter);
  return (
    <tr>
      <td>
        {name}
        {meter.partial && meter.usage !== null && '（資料不完整）'}
      </td>
      <td>{amountText(report.kind, meter.usage)}</td>
      <td>{share === null ? '—' : `${numberText(share)}%`}</td>
      {report.kind === 'electric' && (
        <>
          <td>{meter.peak ? `${numberText(meter.peak.kw)} kW` : '—'}</td>
          <td>{meter.peak ? peakTime(meter.peak.at) : '—'}</td>
        </>
      )}
    </tr>
  );
}

/** 總表本身是其中一個實體表時，其他表沒有資料不影響總計。 */
function missingText({ total, meters }: UsageReport) {
  const names = meters
    .filter(({ usage }) => usage === null)
    .map(({ name }) => name)
    .join('、');
  if (!names) return undefined;
  return total && !meters.some(({ id }) => id === total.id)
    ? `總計未包含沒有資料的表：${names}`
    : `沒有資料的表：${names}`;
}

function UsageKind({
  report,
  period,
}: {
  report: UsageReport;
  period: ReportData['period'];
}) {
  const { kind, total, charge } = report;
  const name = kindNames[kind];
  const missing = missingText(report);
  const columns = [
    '用量',
    '佔比',
    ...(kind === 'electric' ? ['最高需量', '發生時間'] : []),
  ];
  return (
    <>
      <ReportTable
        className="mgmt-report__meters"
        columns={[`${name}表`, ...columns]}
      >
        {total && (
          <MeterRow
            report={report}
            meter={total}
            name={`總用${name}量（${total.name}）`}
          />
        )}
        {subMeters(report).map((meter) => (
          <MeterRow key={meter.id} report={report} meter={meter} />
        ))}
      </ReportTable>
      {missing && <p>{missing}</p>}
      {report.virtualMeters.length > 0 && (
        <>
          <ReportTable
            className="mgmt-report__meters"
            columns={['虛擬電表', ...columns]}
          >
            {report.virtualMeters.map((meter) => (
              <MeterRow key={meter.id} report={report} meter={meter} />
            ))}
          </ReportTable>
          <p>同一顆電表可屬於多個虛擬電表，各項不可相加。</p>
        </>
      )}
      {period !== 'day' && total && (
        <p>
          {name}費試算：
          {charge
            ? `${numberText(charge.total, 0)} 元（${charge.planName}${
                period === 'year' ? `，${charge.months} 個月合計` : ''
              }）`
            : '沒有用量，無法試算'}
          {charge?.withoutContract &&
            '。沒有契約容量，依容量計收的基本電費與超約附加未計入'}
        </p>
      )}
    </>
  );
}

function UsageSection({ data }: { data: ReportData }) {
  const reports = metered(data.usage);
  if (reports.length === 0) return <p>目前沒有水電表。</p>;
  return (
    <>
      {reports.map((report) => (
        <UsageKind key={report.kind} report={report} period={data.period} />
      ))}
      <h4>總用量明細</h4>
      <ReportTable
        columns={[
          '時間',
          ...reports.map(
            ({ kind }) => `用${kindNames[kind]}量（${kindUnits[kind]}）`,
          ),
        ]}
      >
        {detailRows(data).map((row) => (
          <tr key={row.label}>
            <td>{row.label}</td>
            {reports.map(({ kind }, index) => (
              <td key={kind}>{numberText(row.usage[index]!)}</td>
            ))}
          </tr>
        ))}
      </ReportTable>
    </>
  );
}

function ValueSection({ data: { values } }: { data: ReportData }) {
  if (values.length === 0) return <p>這段期間沒有記錄中的數值。</p>;
  return (
    <ReportTable columns={['設備', '數值', '最低', '平均', '最高', '單位']}>
      {values.map((item) => (
        <tr key={item.id}>
          <td>{item.equipmentName}</td>
          <td>{item.name}</td>
          <td>{numberText(item.minimum)}</td>
          <td>{numberText(item.average)}</td>
          <td>{numberText(item.maximum)}</td>
          <td>{item.unit}</td>
        </tr>
      ))}
    </ReportTable>
  );
}

function AlarmSection({ data: { alarms } }: { data: ReportData }) {
  if (alarms.total === 0) return <p>這段期間沒有警報。</p>;
  const counts = [
    [
      '依等級',
      alarms.levels.map(({ level, count }) => ({ name: level, count })),
    ],
    [
      '依子系統',
      alarms.subsystems.map(({ id, name, count }) => ({
        name: name ?? id ?? '未分類',
        count,
      })),
    ],
    [
      '最常發生的 10 項警報',
      alarms.top.map(({ name, equipmentName, count }) => ({
        name: equipmentName ? `${equipmentName}\u3000${name}` : name,
        count,
      })),
    ],
  ] as const;
  return (
    <>
      <p>
        共 {alarms.total} 次，尚未確認 {alarms.unacknowledged} 則，平均確認時間
        {alarms.averageAckMinutes === null
          ? '沒有資料'
          : ` ${numberText(alarms.averageAckMinutes)} 分鐘`}
      </p>
      <div className="mgmt-report__columns">
        {counts.map(([title, rows]) => (
          <ReportTable key={title} columns={[title, '次數']}>
            {rows.map(({ name, count }) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{count}</td>
              </tr>
            ))}
          </ReportTable>
        ))}
      </div>
    </>
  );
}

function EquipmentSection({ data: { equipment } }: { data: ReportData }) {
  if (equipment.length === 0)
    return <p>沒有設定可靠度分析的設備，無法計算運轉時數。</p>;
  const unknown = equipment.some(
    (item) =>
      item.operatingSeconds === null ||
      item.overloadSeconds === null ||
      item.offlineSeconds === null,
  );
  return (
    <>
      <ReportTable
        columns={['設備', '運轉（小時）', '過載（小時）', '離線（小時）']}
      >
        {equipment.map((item) => (
          <tr key={item.id}>
            <td>{item.name}</td>
            <td>{numberText(hoursOf(item.operatingSeconds))}</td>
            <td>{numberText(hoursOf(item.overloadSeconds))}</td>
            <td>{numberText(hoursOf(item.offlineSeconds))}</td>
          </tr>
        ))}
      </ReportTable>
      {unknown && (
        <p>
          沒有資料：這段期間沒有可判斷的運轉狀態，或可靠度分析的設定需要重新選擇點位。
        </p>
      )}
    </>
  );
}

export const sectionViews: Record<
  SectionId,
  (props: { data: ReportData }) => ReactNode
> = {
  usage: UsageSection,
  values: ValueSection,
  alarms: AlarmSection,
  equipment: EquipmentSection,
};
