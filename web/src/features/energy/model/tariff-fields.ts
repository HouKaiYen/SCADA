import { bandNames, plans, type Band, type Plan } from './tariffs';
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

function electricRows({ basic, energy }: Plan): RateRow[] {
  const rows = [
    seasonal('基本電費', basic === 'kW' ? '元／瓩·月' : '元／戶·月', 'basic'),
  ];
  const unit = '元／度';
  if (energy.type === 'flat') rows.push(seasonal('流動電費', unit, 'energy'));
  else if (energy.type === 'tiered')
    rows.push(
      ...energy.tiers.map((upTo, index) =>
        seasonal(tierLabel(index, upTo), unit, `tier${index + 1}`),
      ),
    );
  else {
    const three = energy.schedule === 'three';
    const bands: Band[] = three ? ['peak', 'half', 'off'] : ['peak', 'off'];
    rows.push(
      ...bands.map((band) => {
        const row = seasonal(bandNames[band], unit, band);
        // 三段式非夏月沒有尖峰時段
        return three && band === 'peak'
          ? { ...row, items: [row.items[0], null] }
          : row;
      }),
    );
  }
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
    unit: basis === 'usage' ? '% 用水費' : '元／度',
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
