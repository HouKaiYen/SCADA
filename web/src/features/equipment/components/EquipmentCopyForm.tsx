import { useState } from 'react';
import { equipmentPlace, refreshAlarmTexts } from '../model/alarm-defaults';
import { copyEquipment, suggestedOffset } from '../model/equipment-copy';
import { isNameTaken } from '../model/equipment-edit';
import { formatRef } from '@/features/communication';
import { type Equipment, type EquipmentData } from '../model/equipment';
import { hasPages } from '@/features/subsystems';
import { siteInfo } from '../model/point-shared';
import { Dialog, DialogClose } from '@/shared/ui';
import { HomePageOptions } from './HomePageOptions';
import './equipment.css';

/** 複製設備：新名稱、頁面與位址位移，點位位址依位移遞增（例如每戶對講機 +16）。 */
export function EquipmentCopyForm({
  equipment,
  data,
  onCopied,
  onCancel,
}: {
  equipment: Equipment;
  data: EquipmentData;
  onCopied: (next: EquipmentData, equipmentId: string) => void;
  onCancel: () => void;
}) {
  const site = siteInfo();
  const pages = site.homePagesOf(equipment.subsystemId);
  const [name, setName] = useState(`${equipment.name}（複製）`);
  const [pageId, setFloorId] = useState(equipment.pageId);
  const [offsetText, setOffsetText] = useState(
    String(suggestedOffset(data, equipment.id)),
  );
  const [missing, setMissing] = useState<string[]>([]);
  const offset = Number(offsetText);
  const validOffset = Number.isInteger(offset) && offsetText.trim() !== '';

  const paged = hasPages(equipment.subsystemId);
  const duplicate = isNameTaken(data.equipment, {
    name,
    subsystemId: equipment.subsystemId,
    pageId: paged ? pageId : '',
  });
  const ready = name.trim() !== '' && validOffset && !duplicate;

  // 位址範圍預覽：依區段列出起訖
  const used = data.points
    .filter((item) => item.equipmentId === equipment.id)
    .flatMap((point) => {
      const address = data.addresses.find((a) => a.id === point.addressId);
      return address ? [address] : [];
    });
  const ranges = [...new Set(used.map((item) => item.area))].map((area) => {
    const offsets = used
      .filter((item) => item.area === area)
      .map((item) => item.offset);
    const from = Math.min(...offsets);
    const to = Math.max(...offsets);
    const label = (shift: number) =>
      from === to
        ? formatRef(area, from + shift)
        : `${formatRef(area, from + shift)}–${formatRef(area, to + shift)}`;
    return `${label(0)} → ${validOffset ? label(offset) : '？'}`;
  });

  return (
    <Dialog
      title={`複製「${equipment.name}」`}
      width={440}
      closeOnBackdrop={false}
      onClose={onCancel}
    >
      <form
        className="new-equipment-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!ready) return;
          const result = copyEquipment(
            data,
            equipment.id,
            { name: name.trim(), pageId, offset },
            () => crypto.randomUUID(),
          );
          setMissing(result.missing);
          if (!result.equipment) return;
          const copy = result.equipment;
          // 仍為預設值的警報文字改為新設備的名稱與頁面
          const refreshed = refreshAlarmTexts(
            result.data.points.filter((item) => item.equipmentId === copy.id),
            equipmentPlace(equipment, site.pageName),
            equipmentPlace(copy, site.pageName),
          );
          onCopied(
            {
              ...result.data,
              points: result.data.points.map(
                (item) => refreshed.find((p) => p.id === item.id) ?? item,
              ),
            },
            copy.id,
          );
        }}
      >
        <label>
          設備名稱
          <input
            value={name}
            autoFocus
            aria-invalid={duplicate || undefined}
            onChange={(event) => setName(event.target.value)}
          />
          {duplicate && (
            <span className="field-error" role="alert">
              {paged ? '此頁面已有相同名稱的設備' : '已有相同名稱的設備'}
            </span>
          )}
        </label>
        {paged && (
          <label>
            頁面
            <select
              value={pageId}
              onChange={(event) => setFloorId(event.target.value)}
            >
              <HomePageOptions pages={pages} />
            </select>
          </label>
        )}
        <label>
          位址位移
          <input
            inputMode="numeric"
            value={offsetText}
            onChange={(event) => {
              setOffsetText(event.target.value);
              setMissing([]);
            }}
          />
        </label>
        <p className="hint">
          點位位址在同模組、同區段往後移動，例如對講機每戶 16 點填
          16。小數位與放大倍率來源維持原位址。
        </p>
        {ranges.map((item) => (
          <p key={item} className="hint">
            {item}
          </p>
        ))}
        {missing.length > 0 && (
          <p className="field-error">
            ② 尚未建立 {missing.join('、')}，請先建立通訊位址或調整位移。
          </p>
        )}
        <div className="new-equipment-actions">
          <button className="primary" disabled={!ready}>
            複製設備
          </button>
          <DialogClose>取消</DialogClose>
        </div>
      </form>
    </Dialog>
  );
}
