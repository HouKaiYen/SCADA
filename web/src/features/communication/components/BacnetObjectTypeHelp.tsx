import { objectTypes } from '../model/bacnet-objects';

/** BACnet 物件類型說明。 */
export function BacnetObjectTypeHelp() {
  return (
    <details className="bacnet-help">
      <summary>第一次設定 BACnet？物件類型說明</summary>
      <p className="hint">
        BACnet 設備把每個狀態或數值稱為「物件」，以類型加編號表示，例如
        AI-1。請向設備廠商索取 BACnet 點表（物件清單）與設備 IP，連接埠通常是
        47808（點表可能寫成 0xBAC0）。經由 BACnet 路由器連接的 MS/TP
        設備目前不支援。
      </p>
      <div className="table-scroll">
        <table className="connection-table">
          <thead>
            <tr>
              <th scope="col">類型</th>
              <th scope="col">名稱</th>
              <th scope="col">用途</th>
              <th scope="col">讀寫</th>
            </tr>
          </thead>
          <tbody>
            {objectTypes.map((item) => (
              <tr key={item.area}>
                <th scope="row">{item.code}</th>
                <td>{item.name}</td>
                <td>{item.usage}</td>
                <td>{item.writable ? '可控制' : '唯讀'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
