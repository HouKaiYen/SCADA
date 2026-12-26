import { Dialog, DialogClose } from '@/shared/ui';
import type { Displaced } from '../model/placed-equipment';
import './site-settings.css';

export type DisplacedRow = Displaced & {
  /** 子系統與頁面，例如「空調／B1」 */
  readonly place: string;
  readonly href: string;
};

const reasons: Record<Displaced['reason'], string> = {
  subsystem: '停用子系統',
  floor: '取消頁面',
};

/** 儲存被拒：列出仍在使用的設備，點選跳至 ③ 開啟該設備。 */
export function DisplacedEquipmentDialog({
  rows,
  onOpen,
  onClose,
}: {
  rows: readonly DisplacedRow[];
  onOpen: (equipmentId: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      title={`無法儲存：還有 ${rows.length} 台設備使用中`}
      width={520}
      onClose={onClose}
    >
      <p className="hint">
        請先到 ③
        更換設備的子系統或頁面，或刪除設備，再回來儲存；或關閉視窗，把勾選改回來。
      </p>
      <ul className="displaced-list">
        {rows.map(({ equipment, reason, place, href }) => (
          <li key={equipment.id}>
            <a
              href={href}
              onClick={(event) => {
                event.preventDefault();
                onOpen(equipment.id);
              }}
            >
              <span>
                <strong>{equipment.name}</strong>
                <small>
                  {place}｜{reasons[reason]}
                </small>
              </span>
              <span>前往設備 →</span>
            </a>
          </li>
        ))}
      </ul>
      <div className="dialog__actions">
        <DialogClose>關閉</DialogClose>
      </div>
    </Dialog>
  );
}
