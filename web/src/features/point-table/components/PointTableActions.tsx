import { useState } from 'react';
import { pointTableUrl } from '../api/point-table-source';
import { PointTableDialog } from './PointTableDialog';
import './point-table.css';

/** ③ 設備與點位的點表下載與匯入。 */
export function PointTableActions({
  onImported,
}: {
  /** 套用成功後通知，由呼叫端重新讀取設備 */
  onImported: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="point-table-actions">
      <a href={pointTableUrl} download>
        下載設備點位表
      </a>
      <button type="button" onClick={() => setOpen(true)}>
        匯入設備點位表
      </button>
      {open && (
        <PointTableDialog
          onCancel={() => setOpen(false)}
          onImported={(message) => {
            setOpen(false);
            onImported(message);
          }}
        />
      )}
    </div>
  );
}
