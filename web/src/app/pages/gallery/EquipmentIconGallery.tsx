import type { ComponentType } from 'react';
import { Link, useLocation } from 'react-router';
import { IntercomFloorPlan } from '@/features/intercom';
import { sampleFloorImage } from '@/features/site';
import { AtsIconPreview } from './AtsIconPreview';
import { CameraCoveragePreview } from './CameraCoveragePreview';
import { FloorPlanDemo } from './FloorPlanDemo';
import { LightingCircuitPreview } from './LightingCircuitPreview';
import { MultiPointDemo } from './MultiPointDemo';
import {
  AlarmStateIcons,
  EquipmentStateIcons,
  SubsystemIcons,
} from './ScadaIconCatalog';
import './gallery.css';

const sections: readonly {
  hash: string;
  label: string;
  Content: ComponentType;
}[] = [
  {
    hash: '#equipment-states',
    label: '設備運轉狀態',
    Content: EquipmentStateIcons,
  },
  { hash: '#alarm-states', label: '警報與確認', Content: AlarmStateIcons },
  { hash: '#subsystem-icons', label: '子系統導覽', Content: SubsystemIcons },
  { hash: '#floor-point-preview', label: '平面圖標記', Content: FloorPlanDemo },
  {
    hash: '#multi-point-equipment-preview',
    label: '多點位設備',
    Content: MultiPointDemo,
  },
  { hash: '#intercom-preview', label: '對講機卡片', Content: IntercomPreview },
  { hash: '#ats-preview', label: 'ATS 圖示', Content: AtsIconPreview },
  {
    hash: '#lighting-preview',
    label: '照明圖例與迴路',
    Content: LightingCircuitPreview,
  },
  {
    hash: '#camera-preview',
    label: '攝影機視角',
    Content: CameraCoveragePreview,
  },
];

/** 設備與狀態圖例：一次顯示一個分區，分區存在網址，可直接連到。 */
export function EquipmentIconGallery() {
  const { hash } = useLocation();
  const current = sections.find((item) => item.hash === hash) ?? sections[0]!;
  return (
    <div className="overview" data-wide>
      <nav className="gallery-links" aria-label="圖例分區">
        {sections.map((item) => (
          <Link
            key={item.hash}
            to={item.hash}
            replace
            aria-current={item === current || undefined}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      <current.Content />
    </div>
  );
}

function IntercomPreview() {
  return (
    <section className="panel wide gallery-plan">
      <h2>對講機子系統</h2>
      <p>
        平時卡片收起。模擬緊急求救時卡片自動展開並只列警報點位，確認後保留到復歸，復歸後自動收起。
      </p>
      <IntercomFloorPlan image={sampleFloorImage()} />
    </section>
  );
}
