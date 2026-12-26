import { Dialog, DialogClose } from '@/shared/ui';
import './site-settings.css';

/** 儲存前確認：取消使用的頁面已有圖控版面，列出受影響的子系統與頁面。 */
export function RemoveLayoutsDialog({
  places,
  onConfirm,
  onClose,
}: {
  places: readonly string[];
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      title={`儲存會刪除 ${places.length} 頁的圖控版面`}
      width={520}
      onClose={onClose}
    >
      <p className="hint">
        下列頁面的標記位置、燈具與總表分區會刪除，重新勾選也不會恢復。設備與點位不會刪除，其他頁面的標記不變。
      </p>
      <ul className="displaced-list displaced-places">
        {places.map((place) => (
          <li key={place}>{place}</li>
        ))}
      </ul>
      <div className="dialog__actions">
        <DialogClose>取消</DialogClose>
        <button type="button" className="primary" onClick={onConfirm}>
          刪除版面並儲存
        </button>
      </div>
    </Dialog>
  );
}
