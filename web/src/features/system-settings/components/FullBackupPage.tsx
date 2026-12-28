/** 完整備份：功能尚未提供，先說明內容與專案存檔的差別。 */
export function FullBackupPage() {
  return (
    <section className="panel" aria-labelledby="full-backup">
      <h2 id="full-backup">完整備份</h2>
      <p>
        <strong>此功能建置中。</strong>完成後可以在這裡：
      </p>
      <ul>
        <li>把設定連同帳號、權限與歷史紀錄一起備份</li>
        <li>主機故障時，在新的主機整份還原</li>
      </ul>
      <p>
        「專案存檔與還原」只包含工程設定，不含帳號、權限與歷史紀錄，不能代替完整備份。
      </p>
    </section>
  );
}
