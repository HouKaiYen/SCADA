import type { SiteFloor } from '../model/site-floors';
import { usePlanSrc } from '../hooks/use-plan-src';
import './page-plan.css';

/** 頁面清單的圖面縮圖，點選開啟圖面設定。 */
export function PlanButton({
  floor,
  onClick,
}: {
  floor: SiteFloor;
  onClick: () => void;
}) {
  const src = usePlanSrc(floor.plan);
  return (
    <button
      type="button"
      className="plan-button"
      aria-label={`${floor.name} ${floor.plan ? '更換平面圖' : '上傳平面圖'}`}
      title={floor.plan?.name}
      onClick={onClick}
    >
      <span className="plan-button__image" data-empty={!src || undefined}>
        {src ? <img src={src} alt="" /> : '＋'}
      </span>
      {floor.plan ? '更換圖面' : '上傳圖面'}
    </button>
  );
}
