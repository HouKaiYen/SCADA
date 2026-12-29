import { useNavigate } from 'react-router';

/** 開啟通訊模組的設定檔草稿。 */
export function SaveAsTemplate({ moduleId }: { moduleId: string }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className="primary"
      onClick={() =>
        void navigate(
          `/engineering/device-files?kind=module&source=${encodeURIComponent(moduleId)}`,
        )
      }
    >
      存成通訊模組設定檔
    </button>
  );
}
