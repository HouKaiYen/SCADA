import { useQueryClient } from '@tanstack/react-query';
import { communicationQuery } from '@/features/communication';
import { PointTableActions } from '@/features/point-table';
import { useState } from 'react';
import {
  AddressCheck,
  pointsOnAddress,
  type EquipmentData,
  equipmentQuery,
  loadEquipmentData,
  saveEquipmentData,
} from '@/features/equipment';
import { pointLinks } from './point-links';
import { EquipmentSection } from './EquipmentSection';

type View = 'equipment' | 'address';

/** 建置流程 ③ 設備與點位：以設備為主，位址檢查為輔。 */
export function AssignmentPage({
  initialEquipment,
  initialPoint,
}: {
  /** 進入時開啟的設備 id */
  initialEquipment?: string;
  /** 進入時開啟設定的點位 id */
  initialPoint?: string;
}) {
  const [data, setData] = useState(loadEquipmentData);
  const [view, setView] = useState<View>('equipment');
  const client = useQueryClient();
  const [message, setMessage] = useState<string>();
  const [focusAddress, setFocusAddress] = useState<string>();

  function change(next: EquipmentData) {
    setData(next);
    saveEquipmentData(next);
  }

  /** 匯入在伺服器完成：重新讀取通訊位址、設備與點位 */
  async function imported(text: string) {
    await Promise.all(
      [communicationQuery, equipmentQuery].map(({ queryKey }) =>
        client.refetchQueries({ queryKey }),
      ),
    );
    setData(loadEquipmentData());
    setMessage(text);
  }

  const usedCount = data.addresses.filter(
    (item) => pointsOnAddress(item.id, data).length > 0,
  ).length;

  return (
    <div className="assignment">
      <div className="assignment-toolbar">
        <div className="segmented" role="tablist" aria-label="檢視方式">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'equipment'}
            onClick={() => setView('equipment')}
          >
            設備
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'address'}
            onClick={() => {
              setFocusAddress(undefined);
              setView('address');
            }}
          >
            位址檢查
          </button>
        </div>
        <span className="hint">
          {data.equipment.length} 台設備、{data.points.length} 個點位｜已使用{' '}
          {usedCount}／{data.addresses.length} 個通訊位址
        </span>
        <PointTableActions onImported={(text) => void imported(text)} />
      </div>
      {message && <p role="status">{message}</p>}

      {view === 'equipment' ? (
        <EquipmentSection
          data={data}
          initialEquipment={initialEquipment}
          initialPoint={initialPoint}
          onChange={change}
          onCheckAddress={(id) => {
            setFocusAddress(id);
            setView('address');
          }}
        />
      ) : (
        <AddressCheck
          key={focusAddress ?? 'all'}
          data={data}
          onChange={change}
          initialAddress={focusAddress}
          links={pointLinks}
        />
      )}
    </div>
  );
}
