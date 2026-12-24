import { useEffect, useRef } from 'react';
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
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="displaced-dialog"
      aria-labelledby="remove-layouts-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className="displaced-body">
        <h3 id="remove-layouts-title">
          儲存會刪除 {places.length} 頁的圖控版面
        </h3>
        <p className="hint">
          下列頁面的標記位置、燈具與總表分區會刪除，重新勾選也不會恢復。設備與點位不會刪除，其他頁面的標記不變。
        </p>
        <ul className="displaced-places">
          {places.map((place) => (
            <li key={place}>{place}</li>
          ))}
        </ul>
        <div className="displaced-actions">
          <button type="button" onClick={() => dialog.current?.close()}>
            取消
          </button>
          <button type="button" className="primary" onClick={onConfirm}>
            刪除版面並儲存
          </button>
        </div>
      </div>
    </dialog>
  );
}
