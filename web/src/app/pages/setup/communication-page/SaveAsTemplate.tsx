import { useNavigate } from 'react-router';

/** 把模組或 BACnet 設備上已設定好的設備存成設備設定檔。 */
export function SaveAsTemplate({
  moduleId,
  assigned,
}: {
  moduleId: string;
  /** 已分配給設備的位址數 */
  assigned: number;
}) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className="primary"
      disabled={assigned === 0}
      title={
        assigned === 0
          ? '請先在 ③ 建立設備點位'
          : '把底下的設備與點位設定變成設備設定檔，可在其他模組使用'
      }
      onClick={() =>
        void navigate(
          `/engineering/device-files?module=${encodeURIComponent(moduleId)}`,
        )
      }
    >
      存成設定檔
    </button>
  );
}
