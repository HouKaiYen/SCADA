import { IntercomFloorPlan } from '@/features/intercom/IntercomFloorPlan';
import { previewFloorImage } from '../devices/preview-floor';
import { AtsIconPreview } from './AtsIconPreview';
import { CameraCoveragePreview } from './CameraCoveragePreview';
import { FloorPlanDemo } from './FloorPlanDemo';
import { LightingCircuitPreview } from './LightingCircuitPreview';
import { MultiPointDemo } from './MultiPointDemo';
import { ScadaIconCatalog } from './ScadaIconCatalog';
import './gallery.css';

const sections = [
  ['#equipment-states', '設備運轉狀態'],
  ['#alarm-states', '警報與確認'],
  ['#subsystem-icons', '子系統導覽'],
  ['#floor-point-preview', '平面圖標記'],
  ['#multi-point-equipment-preview', '多點位設備'],
  ['#intercom-preview', '對講機卡片'],
  ['#ats-preview', 'ATS 圖示'],
  ['#lighting-preview', '照明圖例與迴路'],
  ['#camera-preview', '攝影機視角'],
] as const;

export function EquipmentIconGallery() {
  return (
    <div className="overview">
      <nav className="gallery-links" aria-label="圖例分區">
        {sections.map(([href, label]) => (
          <a key={href} href={href}>
            {label}
          </a>
        ))}
      </nav>
      <ScadaIconCatalog />
      <FloorPlanDemo />
      <MultiPointDemo />
      <section className="panel wide" id="intercom-preview">
        <h2>對講機子系統</h2>
        <p>
          平時卡片收起。模擬緊急求救時卡片自動展開並只列警報點位，確認後保留到復歸，復歸後自動收起。
        </p>
        <IntercomFloorPlan image={previewFloorImage()} />
      </section>
      <AtsIconPreview />
      <LightingCircuitPreview />
      <CameraCoveragePreview />
    </div>
  );
}
