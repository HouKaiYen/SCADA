import type { ReactNode } from 'react';
import { PageTabs } from '../../shared/ui/PageTabs';
import { hasFirePanel, isFirePanelPage } from './fire-view';
import './fire.css';

/** 消防：受信總機的警報群組，以及泵浦、水箱等設備的平面圖；沒有受信總機時直接顯示平面圖。 */
export function FirePages({
  path,
  panel,
  plan,
}: {
  path: string;
  panel: ReactNode;
  plan: ReactNode;
}) {
  if (!hasFirePanel()) return plan;
  const base = path.replace(/\/plan$/, '');
  const onPanel = isFirePanelPage(path);
  return (
    <>
      <div className="fire-pages">
        <PageTabs
          label="消防頁面"
          pages={[
            { href: base, name: '受信總機' },
            { href: `${base}/plan`, name: '設備平面圖' },
          ]}
          current={onPanel ? base : `${base}/plan`}
        />
      </div>
      {onPanel ? panel : plan}
    </>
  );
}
