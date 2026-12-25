import { addressRef, type Address } from '../model/address';
import type { AddressUsage } from '../model/address-usage';
import { objectTypeOf } from '../model/bacnet-objects';
import type { CommunicationData } from '../model/communication-data';
import type { useModuleReadings } from './DiagnosticReadings';
import { RawValueCell } from './RawValueCell';

/** 位址或物件清單：備註、原始值、使用情形與刪除。 */
export function AddressTable({
  addresses,
  bacnet,
  data,
  usage,
  readings,
  onChange,
  onReject,
}: {
  addresses: Address[];
  bacnet: boolean;
  data: CommunicationData;
  usage: AddressUsage;
  readings: ReturnType<typeof useModuleReadings>['readings'];
  onChange: (next: CommunicationData, message: string) => void;
  onReject: (message: string) => void;
}) {
  const noun = bacnet ? '物件' : '位址';
  return (
    <div className="address-table-scroll">
      <table className="address-table">
        <thead>
          <tr>
            <th scope="col">{noun}</th>
            <th scope="col">備註</th>
            <th scope="col">原始值</th>
            <th scope="col">使用情形</th>
            <th scope="col">
              <span className="visually-hidden">操作</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {addresses.length === 0 && (
            <tr>
              <td colSpan={5}>尚未建立{noun}，請用上方任一方式新增。</td>
            </tr>
          )}
          {addresses.map((item) => {
            const users = usage.usersOf(item.id);
            return (
              <tr key={item.id}>
                <th scope="row">
                  {addressRef(item)}
                  {bacnet && (
                    <small className="point-sub">
                      {objectTypeOf(item.area)?.name}
                    </small>
                  )}
                </th>
                <td>
                  <input
                    aria-label={`${addressRef(item)} 備註`}
                    value={item.note}
                    onChange={(event) =>
                      onChange(
                        {
                          ...data,
                          addresses: data.addresses.map((a) =>
                            a.id === item.id
                              ? { ...a, note: event.target.value }
                              : a,
                          ),
                        },
                        '',
                      )
                    }
                  />
                </td>
                <td>
                  <RawValueCell
                    address={item}
                    addresses={addresses}
                    readings={readings}
                    used={usage.decodesOf(item.id)}
                  />
                </td>
                <td>
                  {users.length === 0 ? (
                    <span className="unassigned">未使用</span>
                  ) : (
                    users.join('、')
                  )}
                </td>
                <td>
                  <button
                    type="button"
                    onClick={() => {
                      if (users.length > 0) {
                        onReject(
                          `${addressRef(item)} 已被點位使用，請先在 ③ 移除點位。`,
                        );
                        return;
                      }
                      onChange(
                        {
                          ...data,
                          addresses: data.addresses.filter(
                            (a) => a.id !== item.id,
                          ),
                        },
                        `已刪除 ${addressRef(item)}。`,
                      );
                    }}
                  >
                    刪除
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
