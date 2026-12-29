import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { sessionQuery } from '@/features/auth';
import { SegmentedTabs } from '@/shared/ui';
import {
  categoryNames,
  recordCategories,
  type RecordCategory,
} from '../model/audit-records';
import { ConfigRecords, LoginRecords } from './AuditRecords';
import { OperationLog } from './OperationLog';
import { ValueRecords } from './ValueRecords';

/** 紀錄頁：操作、數值、登入與設定變更；登入與設定變更只有工程人員看得到，免登入查看只有操作。 */
export function RecordsPage() {
  const { data: session } = useQuery(sessionQuery);
  const categories = recordCategories(session);
  const [picked, setPicked] = useState<RecordCategory>('operation');
  const category = categories.includes(picked) ? picked : 'operation';

  return (
    <section className="panel records-page" data-wide>
      <h2>紀錄</h2>
      {categories.length > 1 && (
        <SegmentedTabs
          tabs
          label="紀錄分類"
          options={categories.map((item) => ({
            value: item,
            label: categoryNames[item],
          }))}
          value={category}
          onChange={setPicked}
        />
      )}
      {category === 'operation' && <OperationLog />}
      {category === 'value' && <ValueRecords />}
      {category === 'login' && <LoginRecords />}
      {category === 'config' && <ConfigRecords />}
    </section>
  );
}
