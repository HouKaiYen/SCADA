/** 按「新增連線」後選擇要新增的類型。 */
export function ConnectionChoice({
  onChoose,
  onCancel,
}: {
  onChoose: (value: 'tcp' | 'rtu' | 'bacnet') => void;
  onCancel: () => void;
}) {
  return (
    <div
      className="connection-choice"
      role="group"
      aria-label="選擇要新增的連線類型"
    >
      <span>要新增哪種？</span>
      {(
        [
          ['tcp', 'Modbus TCP', '閘道或 TCP 設備'],
          ['rtu', 'Modbus RTU', 'RS-485 匯流排'],
          ['bacnet', 'BACnet/IP', 'BACnet 設備'],
        ] as const
      ).map(([value, name, detail]) => (
        <button key={value} type="button" onClick={() => onChoose(value)}>
          <strong>{name}</strong>
          <small>{detail}</small>
        </button>
      ))}
      <button type="button" className="link-button" onClick={onCancel}>
        取消
      </button>
    </div>
  );
}
