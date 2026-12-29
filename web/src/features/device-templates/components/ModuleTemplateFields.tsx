import {
  areaNames,
  moduleBlocks,
  objectTypes,
  type Area,
  type ModuleTemplate,
  type TemplateAddress,
} from '@/features/communication';

const modbus = (
  name: string,
  addresses: readonly TemplateAddress[],
): ModuleTemplate => ({
  name,
  addresses,
  protocol: 'modbus',
  registerBlock: moduleBlocks[0].usual,
  coilBlock: moduleBlocks[1].usual,
});

export function blankModuleTemplate(): ModuleTemplate {
  return modbus('', []);
}

export function ModuleTemplateFields({
  value,
  onChange,
}: {
  value: ModuleTemplate;
  onChange: (next: ModuleTemplate) => void;
}) {
  const bacnet = value.protocol === 'bacnet';
  const areas = bacnet
    ? objectTypes.map(({ area, name }) => [area, name] as const)
    : Object.entries(areaNames);
  const numeric = (n: number) => (Number.isNaN(n) ? '' : n);
  const patch = (index: number, changes: Partial<TemplateAddress>) => {
    onChange({
      ...value,
      addresses: value.addresses.map((item, i) =>
        i === index ? { ...item, ...changes } : item,
      ),
    });
  };

  return (
    <>
      <div className="template-head">
        <label>
          設定檔名稱
          <input
            value={value.name}
            maxLength={100}
            onChange={(event) =>
              onChange({ ...value, name: event.target.value })
            }
          />
        </label>
        <label>
          協定
          <select
            value={value.protocol}
            disabled={value.addresses.length > 0}
            onChange={(event) =>
              onChange(
                event.target.value === 'bacnet'
                  ? {
                      protocol: 'bacnet',
                      name: value.name,
                      roundPauseMs: 100,
                      addresses: [],
                    }
                  : modbus(value.name, []),
              )
            }
          >
            <option value="modbus">Modbus</option>
            <option value="bacnet">BACnet/IP</option>
          </select>
        </label>
        {value.protocol === 'bacnet' ? (
          <label>
            每輪間隔（毫秒）
            <input
              type="number"
              min={0}
              max={60000}
              value={numeric(value.roundPauseMs)}
              onChange={(event) =>
                onChange({ ...value, roundPauseMs: event.target.valueAsNumber })
              }
            />
          </label>
        ) : (
          moduleBlocks.map(({ key, label, max }) => (
            <label key={key}>
              {label}
              <input
                type="number"
                min={1}
                max={max}
                value={numeric(value[key])}
                onChange={(event) =>
                  onChange({ ...value, [key]: event.target.valueAsNumber })
                }
              />
            </label>
          ))
        )}
      </div>
      <div className="table-scroll">
        <table className="connection-table">
          <thead>
            <tr>
              <th scope="col">區段／物件類型</th>
              <th scope="col">{bacnet ? '物件編號' : '協定位址（自 0 起）'}</th>
              <th scope="col">備註</th>
              <th scope="col">操作</th>
            </tr>
          </thead>
          <tbody>
            {value.addresses.map((item, index) => (
              <tr key={index}>
                <td>
                  <select
                    aria-label={`第 ${index + 1} 筆區段`}
                    value={item.area}
                    onChange={(event) =>
                      patch(index, { area: event.target.value as Area })
                    }
                  >
                    {areas.map(([area, name]) => (
                      <option key={area} value={area}>
                        {name}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    type="number"
                    min={0}
                    max={bacnet ? 4194302 : 65535}
                    aria-label={`第 ${index + 1} 筆位址`}
                    value={numeric(item.offset)}
                    onChange={(event) =>
                      patch(index, { offset: event.target.valueAsNumber })
                    }
                  />
                </td>
                <td>
                  <input
                    aria-label={`第 ${index + 1} 筆備註`}
                    value={item.note}
                    maxLength={200}
                    onChange={(event) =>
                      patch(index, { note: event.target.value })
                    }
                  />
                </td>
                <td>
                  <button
                    type="button"
                    className="danger"
                    aria-label={`刪除第 ${index + 1} 筆位址`}
                    onClick={() =>
                      onChange({
                        ...value,
                        addresses: value.addresses.filter(
                          (_, i) => i !== index,
                        ),
                      })
                    }
                  >
                    刪除
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        onClick={() =>
          onChange({
            ...value,
            addresses: [
              ...value.addresses,
              { area: bacnet ? 'analogInput' : 'coil', offset: 0, note: '' },
            ],
          })
        }
      >
        新增位址
      </button>
    </>
  );
}
