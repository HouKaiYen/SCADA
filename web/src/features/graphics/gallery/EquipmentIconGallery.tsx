import { LightingCircuitPreview } from './LightingCircuitPreview';
import { CameraCoveragePreview } from './CameraCoveragePreview';
import { ScadaIconCatalog } from './ScadaIconCatalog';
import { AtsIconPreview } from './AtsIconPreview';
import { FloorPlanIconPreview } from './FloorPlanIconPreview';
import { MultiPointEquipmentPreview } from './MultiPointEquipmentPreview';

export function EquipmentIconGallery() {
  return (
    <div className="overview">
      <ScadaIconCatalog />
      <LightingCircuitPreview />
      <CameraCoveragePreview />
      <FloorPlanIconPreview />
      <MultiPointEquipmentPreview />
      <AtsIconPreview />
    </div>
  );
}
