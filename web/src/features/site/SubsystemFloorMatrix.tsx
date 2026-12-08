import {
  toggleFloorColumn,
  toggleSubsystemFloor,
  toggleSubsystemRow,
  type SiteFloor,
  type SubsystemFloors,
} from './site-floors';
import './site-settings.css';

type SubsystemRow = { readonly id: string; readonly name: string };

/** 子系統 × 樓層的勾選矩陣，樓層欄由低到高。 */
export function SubsystemFloorMatrix({
  floors,
  subsystems,
  subsystemFloors,
  enabled,
  errors,
  onFloorsChange,
  onEnabledChange,
}: {
  floors: readonly SiteFloor[];
  subsystems: readonly SubsystemRow[];
  subsystemFloors: SubsystemFloors;
  enabled: Readonly<Record<string, boolean>>;
  errors: Readonly<Record<string, string>>;
  onFloorsChange: (value: SubsystemFloors) => void;
  onEnabledChange: (id: string, value: boolean) => void;
}) {
  const enabledIds = subsystems
    .filter((item) => enabled[item.id])
    .map((item) => item.id);
  return (
    <section className="panel wide" aria-labelledby="subsystem-floors">
      <h2 id="subsystem-floors">子系統樓層配置</h2>
      <p className="hint">
        點樓層標題切換所有已啟用子系統的該層，點子系統名稱切換它的所有樓層。
      </p>
      <div className="floor-matrix-scroll">
        <table className="floor-matrix">
          <thead>
            <tr>
              <th scope="col">子系統</th>
              <th scope="col">啟用</th>
              {floors.map((floor) => (
                <th scope="col" key={floor.id}>
                  <button
                    type="button"
                    disabled={enabledIds.length === 0}
                    aria-label={`切換所有已啟用子系統的 ${floor.name}`}
                    onClick={() =>
                      onFloorsChange(
                        toggleFloorColumn(
                          subsystemFloors,
                          floor.id,
                          enabledIds,
                          floors,
                        ),
                      )
                    }
                  >
                    {floor.name}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {subsystems.map((subsystem) => {
              const active = enabled[subsystem.id] ?? false;
              const selected = subsystemFloors[subsystem.id] ?? [];
              const error = errors[subsystem.id];
              return (
                <tr key={subsystem.id} data-disabled={!active || undefined}>
                  <th scope="row">
                    <div className="matrix-row-head">
                      <button
                        type="button"
                        disabled={!active}
                        aria-label={`切換${subsystem.name}的所有樓層`}
                        aria-describedby={
                          error ? `subsystem-error-${subsystem.id}` : undefined
                        }
                        onClick={() =>
                          onFloorsChange(
                            toggleSubsystemRow(
                              subsystemFloors,
                              subsystem.id,
                              floors,
                            ),
                          )
                        }
                      >
                        {subsystem.name}
                      </button>
                      {error && (
                        <span
                          className="field-error"
                          id={`subsystem-error-${subsystem.id}`}
                        >
                          {error}
                        </span>
                      )}
                    </div>
                  </th>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`啟用${subsystem.name}`}
                      checked={active}
                      onChange={(event) =>
                        onEnabledChange(subsystem.id, event.target.checked)
                      }
                    />
                  </td>
                  {floors.map((floor) => (
                    <td key={floor.id}>
                      <input
                        type="checkbox"
                        aria-label={`${subsystem.name} ${floor.name}`}
                        disabled={!active}
                        checked={selected.includes(floor.id)}
                        onChange={() =>
                          onFloorsChange(
                            toggleSubsystemFloor(
                              subsystemFloors,
                              subsystem.id,
                              floor.id,
                              floors,
                            ),
                          )
                        }
                      />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
