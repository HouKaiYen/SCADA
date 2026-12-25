import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  communicationQuery,
  loadConnections,
  readingsKey,
  syncBacnet,
  syncModbus,
  type CommunicationData,
  type ModbusConnection,
} from '@/features/communication';
import {
  equipmentQuery,
  loadEquipmentData,
  saveEquipmentData,
  type EquipmentData,
} from '@/features/equipment';
import { allMessages } from '@/shared/api';

/** 通訊連線頁的資料與儲存；onApplied 在儲存成功後呼叫。 */
export function useCommunicationChanges(onApplied: () => void) {
  const queryClient = useQueryClient();
  const [connections, setConnections] = useState(loadConnections);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [rejection, setRejection] = useState<{ id: number; text: string }>();
  const closeRejection = () => setRejection(undefined);
  const [io, setIo] = useState(loadEquipmentData);

  /**
   * 把修改送到伺服器並立即生效；通訊設定須先於引用它的設備點位。
   * 失敗時不套用並提示原因；不論成功或失敗，畫面都以伺服器目前的內容為準。
   */
  async function apply(
    nextConnections: ModbusConnection[],
    nextIo: EquipmentData,
    text: string,
  ) {
    if (saving) return;
    setSaving(true);
    try {
      await syncModbus(
        { connections, data: io },
        { connections: nextConnections, data: nextIo },
      );
      await syncBacnet(io, nextIo);
      saveEquipmentData(nextIo);
      onApplied();
      if (text) setMessage(text);
      closeRejection();
    } catch (error) {
      reject(
        error instanceof Error
          ? allMessages(error)
              .map((item) => item.message)
              .join('；')
          : '儲存失敗',
      );
    } finally {
      await reload();
      setSaving(false);
    }
  }

  async function reload() {
    await queryClient.refetchQueries({ queryKey: communicationQuery.queryKey });
    // 新增的位址或改過的站號立即重讀，不必等下一次推送
    void queryClient.invalidateQueries({ queryKey: readingsKey });
    setConnections(loadConnections());
    setIo(loadEquipmentData());
  }

  /** 匯入在伺服器完成：設備與點位、通訊資料都重新讀取 */
  async function imported(text: string) {
    setSaving(true);
    await queryClient.refetchQueries({ queryKey: equipmentQuery.queryKey });
    await reload();
    setSaving(false);
    setMessage(text);
    closeRejection();
  }

  const commit = (next: ModbusConnection[], text: string) =>
    apply(next, io, text);

  function reject(text: string) {
    setMessage('');
    setRejection((current) => ({ id: (current?.id ?? 0) + 1, text }));
  }

  const changeIo = (next: EquipmentData, text: string) =>
    apply(connections, next, text);

  /** 通訊資料併回預覽資料（設備與點位不變） */
  const changeCommunication = (next: CommunicationData, text: string) =>
    changeIo({ ...io, ...next }, text);
  return {
    connections,
    io,
    message,
    setMessage,
    rejection,
    closeRejection,
    reject,
    commit,
    changeCommunication,
    imported,
  };
}
