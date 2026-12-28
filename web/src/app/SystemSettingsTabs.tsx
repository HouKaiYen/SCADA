import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { SegmentedTabs } from '@/shared/ui';
import './system-settings-tabs.css';

const tabs = [
  { value: '/engineering/system', label: '主機與授權' },
  { value: '/engineering/system/versions', label: '專案存檔與還原' },
  { value: '/engineering/system/backup', label: '完整備份' },
];

/** 系統設定的分頁列；各分頁有自己的網址。 */
export function SystemSettingsTabs({ children }: { children: ReactNode }) {
  const path = useLocation().pathname.replace(/\/$/, '');
  const navigate = useNavigate();
  return (
    <div className="system-settings-tabs">
      <SegmentedTabs
        tabs
        label="系統設定"
        options={tabs}
        value={path}
        onChange={(next) => void navigate(next)}
      />
      {children}
    </div>
  );
}
