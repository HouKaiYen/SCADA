import {
  exportSheet,
  timeValue,
  type ExportSheet,
} from '@/features/record-export';
import {
  detailRows,
  hoursOf,
  kindNames,
  kindUnits,
  metered,
  sectionNames,
  shareOf,
  subMeters,
  type ReportData,
  type SectionId,
} from './report';

const usageSheets = (data: ReportData): ExportSheet[] => {
  const reports = metered(data.usage);
  const meters = reports.flatMap((report) => [
    ...(report.total
      ? [{ report, meter: report.total, type: '總計', share: null }]
      : []),
    ...[
      { type: '各表', items: subMeters(report) },
      { type: '虛擬電表', items: report.virtualMeters },
    ].flatMap(({ type, items }) =>
      items.map((meter) => ({
        report,
        meter,
        type,
        share: shareOf(report, meter),
      })),
    ),
  ]);
  return [
    exportSheet(
      sectionNames.usage,
      [
        { name: '種類', value: ({ report }) => kindNames[report.kind] },
        { name: '類別', value: ({ type }) => type },
        { name: '表', value: ({ meter }) => meter.name },
        { name: '用量', value: ({ meter }) => meter.usage },
        { name: '單位', value: ({ report }) => kindUnits[report.kind] },
        { name: '佔比（%）', value: ({ share }) => share },
        { name: '最高需量（kW）', value: ({ meter }) => meter.peak?.kw },
        { name: '發生時間', value: ({ meter }) => timeValue(meter.peak?.at) },
        {
          name: '費用試算（元）',
          value: ({ report, type }) =>
            type === '總計' && report.charge
              ? Math.round(report.charge.total)
              : null,
        },
        {
          name: '計費方案',
          value: ({ report, type }) =>
            type === '總計' ? report.charge?.planName : null,
        },
        {
          name: '備註',
          value: ({ meter }) =>
            meter.usage === null
              ? '沒有資料'
              : meter.partial
                ? '資料不完整'
                : null,
        },
      ],
      meters,
    ),
    exportSheet(
      `${sectionNames.usage}明細`,
      [
        { name: '時間', value: ({ label }) => label },
        ...reports.map(({ kind }, index) => ({
          name: `用${kindNames[kind]}量（${kindUnits[kind]}）`,
          value: ({ usage }: { usage: readonly (number | null)[] }) =>
            usage[index],
        })),
      ],
      detailRows(data),
    ),
  ];
};

const sheetsOf: Record<SectionId, (data: ReportData) => ExportSheet[]> = {
  usage: usageSheets,
  values: ({ values }) => [
    exportSheet(
      sectionNames.values,
      [
        { name: '設備', value: ({ equipmentName }) => equipmentName },
        { name: '數值', value: ({ name }) => name },
        { name: '最低', value: ({ minimum }) => minimum },
        { name: '平均', value: ({ average }) => average },
        { name: '最高', value: ({ maximum }) => maximum },
        { name: '單位', value: ({ unit }) => unit },
      ],
      values,
    ),
  ],
  alarms: ({ alarms }) => [
    exportSheet(
      sectionNames.alarms,
      [
        { name: '統計', value: ({ group }) => group },
        { name: '項目', value: ({ name }) => name },
        { name: '設備', value: ({ equipment }) => equipment },
        { name: '數量', value: ({ count }) => count },
        { name: '單位', value: ({ unit }) => unit },
      ],
      [
        { group: '合計', name: '警報次數', count: alarms.total, unit: '次' },
        {
          group: '合計',
          name: '尚未確認',
          count: alarms.unacknowledged,
          unit: '則',
        },
        {
          group: '合計',
          name: '平均確認時間',
          count: alarms.averageAckMinutes,
          unit: '分鐘',
        },
        ...alarms.levels.map(({ level, count }) => ({
          group: '依等級',
          name: level,
          count,
          unit: '次',
        })),
        ...alarms.subsystems.map(({ id, name, count }) => ({
          group: '依子系統',
          name: name ?? id ?? '未分類',
          count,
          unit: '次',
        })),
        ...alarms.top.map(({ name, equipmentName, count }) => ({
          group: '最常發生',
          name,
          equipment: equipmentName,
          count,
          unit: '次',
        })),
      ] as readonly {
        group: string;
        name: string;
        equipment?: string | null;
        count: number | null;
        unit: string;
      }[],
    ),
  ],
  equipment: ({ equipment }) => [
    exportSheet(
      sectionNames.equipment,
      [
        { name: '設備', value: ({ name }) => name },
        {
          name: '運轉（小時）',
          value: ({ operatingSeconds }) => hoursOf(operatingSeconds),
        },
        {
          name: '過載（小時）',
          value: ({ overloadSeconds }) => hoursOf(overloadSeconds),
        },
        {
          name: '離線（小時）',
          value: ({ offlineSeconds }) => hoursOf(offlineSeconds),
        },
      ],
      equipment,
    ),
  ],
};

/** 匯出的工作表：報表資訊之後，依畫面順序列出勾選的項目。 */
export const reportSheets = (
  data: ReportData,
  sections: readonly SectionId[],
  facts: readonly (readonly [string, string])[],
): ExportSheet[] => [
  exportSheet(
    '報表資訊',
    [
      { name: '項目', value: ([name]) => name },
      { name: '內容', value: ([, value]) => value },
    ],
    facts,
  ),
  ...sections.flatMap((id) => sheetsOf[id](data)),
];
