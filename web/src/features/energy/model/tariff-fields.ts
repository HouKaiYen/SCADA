import { bandNames, bands } from './tariff-calendar';
import { plans, type Plan } from './tariffs';
import { calibers, waterPlans, type WaterPlan } from './water-tariffs';

/** 費率表的一列；items 依欄位順序，null 表示該欄沒有這個單價。 */
export type RateRow = {
  readonly label: string;
  readonly unit: string;
  readonly items: readonly (string | null)[];
};

export type RateTable = {
  readonly planId: string;
  readonly title: string;
  readonly kind: 'electric' | 'water';
  readonly columns: readonly string[];
  readonly rows: readonly RateRow[];
};

const tierLabel = (index: number, upTo: number) =>
  `第 ${index + 1} 段${upTo === Infinity ? '' : `（≤${upTo} 度）`}`;

const seasonal = (label: string, unit: string, name: string): RateRow => ({
  label,
  unit,
  items: [`${name}.summer`, `${name}.other`],
});

function electricRows({ basic, household, energy }: Plan): RateRow[] {
  const perKw = '元／瓩·月';
  const perMonth = '元／戶·月';
  const unit = '元／度';
  if (energy.type === 'tiered')
    return energy.tiers.map((upTo, index) =>
      seasonal(tierLabel(index, upTo), unit, `tier${index + 1}`),
    );
  const contract = basic === 'kW';
  const rows = [
    seasonal(
      contract ? '經常契約' : '基本電費',
      contract ? perKw : perMonth,
      'basic',
    ),
  ];
  if (energy.type === 'flat')
    return [...rows, seasonal('流動電費', unit, 'energy')];
  const three = energy.schedule === 'three';
  if (contract) {
    if (three) rows.push(seasonal('半尖峰契約', perKw, 'basicHalf'));
    rows.push(seasonal('離峰與週六半尖峰契約', perKw, 'basicOff'));
  }
  if (household) rows.push(seasonal('每戶基本電費', perMonth, 'household'));
  for (const band of bands) {
    if (band === 'half' && !three) continue;
    if (band === 'sat' && !energy.saturdayHalf) continue;
    const row = seasonal(bandNames[band], unit, band);
    // 三段式非夏月沒有尖峰時段
    rows.push(
      three && band === 'peak' ? { ...row, items: [row.items[0], null] } : row,
    );
  }
  if (energy.extraAbove)
    rows.push(
      seasonal(
        `超過 ${energy.extraAbove.toLocaleString()} 度加計`,
        unit,
        'extra',
      ),
    );
  return rows;
}

const waterRows = ({ tiers, levies }: WaterPlan): RateRow[] => [
  ...tiers.map((upTo, index) => ({
    label: tierLabel(index, upTo),
    unit: '元／度',
    items: [`tier${index + 1}`],
  })),
  ...calibers.map((caliber) => ({
    label: `基本費 ${caliber} mm`,
    unit: '元／月',
    items: [`basic.${caliber}`],
  })),
  ...levies.map(({ item, name, basis }) => ({
    label: name,
    unit: basis === 'usage' ? '% 未稅用水費' : '元／度',
    items: [item],
  })),
];

export const rateTables: readonly RateTable[] = [
  ...plans.map((plan) => ({
    planId: plan.id,
    title: `${plan.group} ${plan.name}`,
    kind: 'electric' as const,
    columns: ['夏月', '非夏月'],
    rows: electricRows(plan),
  })),
  ...waterPlans.map((plan) => ({
    planId: plan.id,
    title: `${plan.group} ${plan.name}`,
    kind: 'water' as const,
    columns: ['金額'],
    rows: waterRows(plan),
  })),
];

/** 輸入框與錯誤訊息使用的欄位名稱。 */
export const fieldLabel = (table: RateTable, row: RateRow, column: number) =>
  table.columns.length > 1
    ? `${row.label} ${table.columns[column]}`
    : row.label;

/** 全部欄位：單價項目代碼與顯示名稱。 */
export const rateFields = (table: RateTable) =>
  table.rows.flatMap((row) =>
    row.items.flatMap((item, column) =>
      item ? [{ item, label: fieldLabel(table, row, column) }] : [],
    ),
  );
