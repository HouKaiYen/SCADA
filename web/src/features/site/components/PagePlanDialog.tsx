import { useEffect, useRef, useState } from 'react';
import {
  type SitePage,
  assignPlan,
  isBoardPage,
  reshapedPages,
} from '../model/site-pages';
import { planAccept, uploadPlan } from '../api/site-source';
import { usePlanSrc } from '../hooks/use-plan-src';
import './page-plan.css';

/** 頁面的平面圖：上傳或更換，並可一次套用到多個頁面。 */
export function PagePlanDialog({
  floor,
  pages,
  onApply,
  onClose,
}: {
  floor: SitePage;
  /** 清單由下到上 */
  pages: readonly SitePage[];
  onApply: (pages: readonly SitePage[], message: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [plan, setPlan] = useState(floor.plan ?? null);
  const [targets, setTargets] = useState<readonly string[]>([floor.id]);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const src = usePlanSrc(plan);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  // 點位總表不用平面圖
  const planPages = pages.filter((page) => !isBoardPage(page));
  const others = planPages.filter(({ id }) => id !== floor.id);
  const sharing = floor.plan
    ? others.filter((item) => item.plan?.id === floor.plan?.id)
    : [];
  const changed = pages.filter(
    (item) => targets.includes(item.id) && item.plan?.id !== plan?.id,
  );
  const reshaped = plan ? reshapedPages(pages, targets, plan) : [];

  async function choose(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      const read = await uploadPlan(file);
      if (read.ok) setPlan(read.plan);
      setError(read.ok ? '' : read.error);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '上傳失敗');
    } finally {
      setUploading(false);
    }
  }

  function apply(next: typeof plan, ids: readonly string[], message: string) {
    onApply(assignPlan(pages, ids, next), message);
    onClose();
  }

  return (
    <dialog
      ref={dialog}
      className="page-plan-dialog"
      aria-labelledby="page-plan-title"
      onClose={onClose}
    >
      <div className="page-plan-body">
        <h3 id="page-plan-title">{floor.name} 的平面圖</h3>
        <div
          className="page-plan-drop"
          data-dragging={dragging || undefined}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void choose(event.dataTransfer.files[0]);
          }}
        >
          {src && plan ? (
            <img src={src} alt={`${plan.name} 預覽`} />
          ) : (
            <p>
              {plan
                ? '找不到圖檔，請重新上傳。'
                : '把圖檔拖曳到這裡，或按下方「選擇圖檔」。'}
            </p>
          )}
        </div>
        <div className="page-plan-file">
          <button
            type="button"
            disabled={uploading}
            onClick={() => picker.current?.click()}
          >
            {uploading ? '上傳中…' : plan ? '更換圖檔' : '選擇圖檔'}
          </button>
          <input
            ref={picker}
            type="file"
            hidden
            accept={planAccept}
            aria-label="選擇平面圖檔"
            onChange={(event) => {
              void choose(event.currentTarget.files?.[0]);
              event.currentTarget.value = '';
            }}
          />
          <span className="hint">
            {plan
              ? `${plan.name}（${plan.width} × ${plan.height}）`
              : 'PNG 或 JPG，20 MB 以內'}
          </span>
        </div>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        {plan && others.length > 0 && (
          <fieldset className="page-plan-targets">
            <legend>套用到</legend>
            <div className="page-plan-quick">
              {sharing.length > 0 && plan.id !== floor.plan?.id && (
                <button
                  type="button"
                  onClick={() =>
                    setTargets([floor.id, ...sharing.map(({ id }) => id)])
                  }
                >
                  原本共用同一張圖的 {sharing.length + 1} 頁
                </button>
              )}
              <button
                type="button"
                onClick={() => setTargets(planPages.map(({ id }) => id))}
              >
                全部頁面
              </button>
              <button type="button" onClick={() => setTargets([floor.id])}>
                只有 {floor.name}
              </button>
            </div>
            <ul>
              {[...planPages].reverse().map(({ id, name, plan: current }) => (
                <li key={id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={targets.includes(id)}
                      disabled={id === floor.id}
                      onChange={(event) =>
                        setTargets(
                          event.currentTarget.checked
                            ? [...targets, id]
                            : targets.filter((item) => item !== id),
                        )
                      }
                    />
                    <span>
                      {name}
                      <small>
                        {!current
                          ? '沒有圖面'
                          : current.id === plan.id
                            ? '已使用這張圖'
                            : `將換掉 ${current.name}`}
                      </small>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        {reshaped.length > 0 && (
          <p className="page-plan-warning" role="status">
            新圖的長寬比例和原圖不同：
            {reshaped.map(({ name }) => name).join('、')}
            。設備會留在原本的相對位置，套用後請到「圖控」檢查。
          </p>
        )}
        <div className="page-plan-actions">
          {floor.plan && (
            <button
              type="button"
              onClick={() =>
                apply(null, [floor.id], `已移除 ${floor.name} 的圖面。`)
              }
            >
              移除 {floor.name} 的圖面
            </button>
          )}
          <span />
          <button type="button" onClick={() => dialog.current?.close()}>
            取消
          </button>
          <button
            type="button"
            className="primary"
            disabled={!plan || changed.length === 0}
            onClick={() =>
              apply(plan, targets, `圖面已套用到 ${changed.length} 頁。`)
            }
          >
            {changed.length > 1 ? `套用到 ${changed.length} 頁` : '套用'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
