import { PageSave } from '@/shared/ui';
import { MarkerSizeFields } from '@/features/graphics';

/** 完整原因與重新讀取在編輯區，頁首只提醒沒有存成功。 */
const saveProblem = '尚未儲存，請看圖控編輯的說明。';

export function GraphicEditor({
  markerBaseSize,
  showLabels,
  moved,
  dirty,
  saved,
  error,
  onReload,
  onMarkerSizeChange,
  onShowLabelsChange,
  onResetPositions,
  onSave,
}: {
  markerBaseSize: number;
  showLabels: boolean;
  /** 本頁有標記不在預設位置 */
  moved: boolean;
  dirty: boolean;
  saved: boolean;
  /** 儲存失敗的原因 */
  error?: string;
  /** 被他人更新後重新讀取伺服器的內容 */
  onReload: () => void;
  onMarkerSizeChange: (value: number) => void;
  onShowLabelsChange: (value: boolean) => void;
  onResetPositions: () => void;
  onSave: () => void;
}) {
  return (
    <section className="panel wide">
      <h2>圖控編輯</h2>
      <form
        className="graphic-editor"
        onSubmit={(event) => {
          event.preventDefault();
          onSave();
        }}
      >
        <fieldset>
          <legend>標記位置</legend>
          <p>
            直接拖曳圖面上的標記。選取標記後可用方向鍵微調，按住 Shift
            移動較多。
          </p>
          <button type="button" disabled={!moved} onClick={onResetPositions}>
            恢復本頁預設位置
          </button>
        </fieldset>
        <MarkerSizeFields
          value={markerBaseSize}
          onChange={onMarkerSizeChange}
        />
        <fieldset>
          <legend>標記文字</legend>
          <label className="graphic-editor__check">
            <input
              type="checkbox"
              checked={showLabels}
              onChange={(event) =>
                onShowLabelsChange(event.currentTarget.checked)
              }
            />
            在標記下方顯示設備名稱
          </label>
          <small>套用到此子系統的所有頁面。</small>
        </fieldset>
        <PageSave
          dirty={dirty}
          status={saved ? '已儲存，監控圖控重新載入後更新。' : ''}
          error={error && saveProblem}
        />
        {error && (
          <p role="alert">
            {error}
            <button type="button" onClick={onReload}>
              重新讀取
            </button>
          </p>
        )}
      </form>
    </section>
  );
}
