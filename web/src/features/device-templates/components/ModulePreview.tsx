import { builtInTemplates } from '../model/built-in-templates';
import type { DeviceTemplate } from '../model/device-template';
export function ModulePreview({
  template,
  addresses,
  chosenLoops,
  withEquipment,
}: {
  template?: DeviceTemplate;
  addresses?: readonly unknown[];
  chosenLoops?: readonly number[];
  withEquipment: boolean;
}) {
  return (
    <>
      {' '}
      {template ? (
        <p className="hint">
          {addresses && chosenLoops ? (
            <>
              建立 1 個模組、{addresses.length} 個通訊位址
              {withEquipment
                ? `、${chosenLoops.length} 台設備、${chosenLoops.length * template.points.length} 個點位。`
                : '。設備與點位留到③再分配。'}
            </>
          ) : (
            '請檢查迴路範圍。'
          )}
          {builtInTemplates.some(({ id }) => id === template.id) &&
            '內建設定檔請先核對設備手冊的位址；不同時到設定檔編輯器複製一份修改。'}
        </p>
      ) : (
        <p className="hint">不使用設定檔時只建立模組。</p>
      )}
    </>
  );
}
