import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { sessionQuery } from '@/features/auth';
import {
  canViewAudit,
  categoryNames,
  recordCategories,
  type RecordCategory,
} from '../model/audit-records';
import { ConfigRecords, LoginRecords } from './AuditRecords';
import { OperationLog } from './OperationLog';

/** 紀錄頁：操作、登入、設定變更三類；登入與設定變更只有具稽核查閱權（工程人員）看得到。 */
export function RecordsPage() {
  const { data: session } = useQuery(sessionQuery);
  const categories = recordCategories(canViewAudit(session));
  const [picked, setPicked] = useState<RecordCategory>('operation');
  const category = categories.includes(picked) ? picked : 'operation';

  return (
    <section className="panel records-page">
      <h2>紀錄</h2>
      {categories.length > 1 && (
        <div className="segmented" role="tablist" aria-label="紀錄分類">
          {categories.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={item === category}
              onClick={() => setPicked(item)}
            >
              {categoryNames[item]}
            </button>
          ))}
        </div>
      )}
      {category === 'operation' && <OperationLog />}
      {category === 'login' && <LoginRecords />}
      {category === 'config' && <ConfigRecords />}
    </section>
  );
}
