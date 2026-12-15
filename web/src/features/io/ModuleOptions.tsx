import { connectionLabel } from '@/features/communication/communication';
import { loadConnections } from '@/features/communication/communication-store';
import { isBacnet, modulesOf, type IoModule } from './io';

/** 通訊模組選單的選項：Modbus 模組依連線分組，BACnet/IP 設備另成一組。 */
export function ModuleOptions({ modules }: { modules: readonly IoModule[] }) {
  const devices = modules.filter(isBacnet);
  return (
    <>
      {loadConnections().map((connection) => {
        const own = modulesOf(modules, connection.id);
        if (own.length === 0) return null;
        return (
          <optgroup key={connection.id} label={connectionLabel(connection)}>
            {own.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}（Unit {item.unitId}）
              </option>
            ))}
          </optgroup>
        );
      })}
      {devices.length > 0 && (
        <optgroup label="BACnet/IP">
          {devices.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}（{item.host}）
            </option>
          ))}
        </optgroup>
      )}
    </>
  );
}
