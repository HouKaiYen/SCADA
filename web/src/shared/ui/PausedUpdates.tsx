/** 載入較早的資料後暫停自動更新的說明；放在筆數那一列，不推動清單。 */
export function PausedUpdates({ onResume }: { onResume: () => void }) {
  return (
    <span>
      ，已暫停自動更新{' '}
      <button type="button" className="link-button" onClick={onResume}>
        回到最新
      </button>
    </span>
  );
}
