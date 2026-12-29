import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import {
  changedNotes,
  communicationQuery,
  loadConnections,
  readingsKey,
  syncBacnet,
  syncModbus,
  withNotes,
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

/** 通訊連線頁的資料與儲存。 */
export function useCommunicationChanges() {
  const queryClient = useQueryClient();
  const [connections, setConnections] = useState(loadConnections);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [rejection, setRejection] = useState<{ id: number; text: string }>();
  const closeRejection = () => setRejection(undefined);
  const [io, setIo] = useState(loadEquipmentData);
  // 伺服器目前的內容；排隊中的修改送出時以此比對
  const stored = useRef({ connections, io });
  const queue = useRef(Promise.resolve());
  // 已顯示在畫面上、還沒存完的備註
  const [pendingNotes] = useState(() => new Map<string, string>());

  /** 依序送出，前一項存完才送下一項。 */
  function enqueue(work: () => Promise<void>) {
    queue.current = queue.current.then(work);
    return queue.current;
  }

  async function apply(
    nextConnections: ModbusConnection[],
    nextIo: EquipmentData,
    text: string,
    reportError = reject,
  ): Promise<boolean> {
    // 編輯備註時不擋其他操作，也不被其他操作擋下
    const notes =
      nextConnections === connections ? changedNotes(io, nextIo) : undefined;
    if (notes) {
      await saveNotes(notes);
      return true;
    }
    if (saving) return false;
    setSaving(true);
    let saved = false;
    await enqueue(async () => {
      saved = await send(nextConnections, nextIo, text, reportError);
    });
    setSaving(false);
    return saved;
  }

  function saveNotes(notes: ReadonlyMap<string, string>) {
    for (const [id, note] of notes) pendingNotes.set(id, note);
    setIo(withNotes(io, notes));
    return enqueue(async () => {
      for (const [id, note] of notes)
        if (pendingNotes.get(id) === note) pendingNotes.delete(id);
      const current = stored.current;
      await send(current.connections, withNotes(current.io, notes), '');
    });
  }

  /**
   * 把修改送到伺服器並立即生效；通訊設定須先於引用它的設備點位。
   * 失敗時不套用並提示原因；不論成功或失敗，畫面都以伺服器目前的內容為準。
   */
  async function send(
    nextConnections: ModbusConnection[],
    nextIo: EquipmentData,
    text: string,
    reportError = reject,
  ): Promise<boolean> {
    const before = stored.current;
    try {
      await syncModbus(
        { connections: before.connections, data: before.io },
        { connections: nextConnections, data: nextIo },
      );
      await syncBacnet(before.io, nextIo);
      saveEquipmentData(nextIo);
      if (text) setMessage(text);
      closeRejection();
      return true;
    } catch (error) {
      reportError(
        error instanceof Error
          ? allMessages(error)
              .map((item) => item.message)
              .join('；')
          : '儲存失敗',
      );
      return false;
    } finally {
      await reload();
    }
  }

  async function reload() {
    await queryClient.refetchQueries({ queryKey: communicationQuery.queryKey });
    // 新增的位址或改過的站號立即重讀，不必等下一次推送
    void queryClient.invalidateQueries({ queryKey: readingsKey });
    stored.current = {
      connections: loadConnections(),
      io: loadEquipmentData(),
    };
    setConnections(stored.current.connections);
    setIo(withNotes(stored.current.io, pendingNotes));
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

  /** 儲存連線；回傳是否成功 */
  const commit = (
    next: ModbusConnection[],
    text: string,
    reportError?: (message: string) => void,
  ) => apply(next, io, text, reportError);

  function reject(text: string) {
    setMessage('');
    setRejection((current) => ({ id: (current?.id ?? 0) + 1, text }));
  }

  /** 通訊資料併回預覽資料（設備與點位不變） */
  const changeCommunication = (
    next: CommunicationData,
    text: string,
    reportError?: (message: string) => void,
  ) => apply(connections, { ...io, ...next }, text, reportError);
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
